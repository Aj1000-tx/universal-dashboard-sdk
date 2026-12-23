import { describe, expect, it } from 'vitest';
import {
  DASHBOARD_CONFIG_EXTENSION_MAX_DEPTH,
  DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES,
  migrateDashboardConfig,
  validateDashboardConfig,
  type DashboardConfigIssueCode,
} from './dashboard-config.validation';

function minimalConfig(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    title: 'Test Dashboard',
    widgets: [
      {
        id: 'w1',
        type: 'statistic-card',
        title: 'Total',
        binding: { value: 'summary.total' },
      },
    ],
    ...extra,
  };
}

function errorsOf(value: unknown): Array<{ path: string; code: DashboardConfigIssueCode; severity: string }> {
  return validateDashboardConfig(value).issues.filter((issue) => issue.severity === 'error');
}

function hasError(value: unknown, code: DashboardConfigIssueCode, path?: string): boolean {
  return errorsOf(value).some(
    (issue) => issue.code === code && (path === undefined || issue.path === path),
  );
}

function nestedContainer(depth: number): unknown {
  let node: unknown = 1;
  for (let level = depth; level >= 1; level -= 1) {
    node = { [`l${level}`]: node };
  }
  return node;
}

describe('validateDashboardConfig', () => {
  it('accepts implicit and explicit v1, and rejects unsupported versions', () => {
    expect(validateDashboardConfig(minimalConfig()).valid).toBe(true);
    expect(validateDashboardConfig(minimalConfig({ schemaVersion: 1 })).valid).toBe(true);
    for (const bad of [2, '1', 1.5, null, true]) {
      expect(hasError(minimalConfig({ schemaVersion: bad }), 'UNSUPPORTED_SCHEMA_VERSION', '/schemaVersion')).toBe(true);
    }
  });

  it('reports required, type, enum, unknown, and unsafe diagnostics with exact JSON Pointers', () => {
    expect(hasError({ widgets: [] }, 'REQUIRED', '/title')).toBe(true);
    expect(hasError({ title: '   ', widgets: [] }, 'INVALID_VALUE', '/title')).toBe(true);
    expect(hasError({ title: 'T', widgets: {}, schemaVersion: 1 }, 'INVALID_TYPE', '/widgets')).toBe(true);
    expect(hasError(minimalConfig({ schemaVersoin: 1 }), 'UNKNOWN_PROPERTY', '/schemaVersoin')).toBe(true);
    expect(
      hasError(
        minimalConfig({
          widgets: [
            {
              id: 'w1',
              type: 'bar-chart',
              title: 'Bar',
              barColour: '#000',
              binding: { labels: 'a.b', values: 'a.c' },
            },
          ],
        }),
        'UNKNOWN_PROPERTY',
        '/widgets/0/barColour',
      ),
    ).toBe(true);
    expect(
      hasError(
        minimalConfig({ widgets: [{ id: 'w1', type: 'gauge', title: 'G', binding: { value: 'v' } }] }),
        'INVALID_VALUE',
        '/widgets/0/type',
      ),
    ).toBe(true);
    expect(
      hasError(
        minimalConfig({
          widgets: [
            { id: 'w1', type: 'statistic-card', title: 'S', binding: { value: 'summary.__proto__.polluted' } },
          ],
        }),
        'UNSAFE_PATH',
        '/widgets/0/binding/value',
      ),
    ).toBe(true);
    expect(
      hasError(
        minimalConfig({ widgets: [{ id: 'w1', type: 'statistic-card', title: 'S', binding: { value: 'a..b' } }] }),
        'UNSAFE_PATH',
        '/widgets/0/binding/value',
      ),
    ).toBe(true);
    expect(
      hasError(
        minimalConfig({
          widgets: [
            {
              id: 'w1',
              type: 'statistic-card',
              title: 'S',
              binding: { value: 'a' },
              layout: { columnSpan: 0 },
            },
          ],
        }),
        'INVALID_VALUE',
        '/widgets/0/layout/columnSpan',
      ),
    ).toBe(true);
  });

  it('enforces cross-field rules with runtime-only diagnostics', () => {
    expect(
      hasError(
        minimalConfig({
          widgets: [
            { id: 'w1', type: 'statistic-card', title: 'A', binding: { value: 'a' } },
            { id: 'w1', type: 'statistic-card', title: 'B', binding: { value: 'b' } },
          ],
        }),
        'DUPLICATE_ID',
        '/widgets/1/id',
      ),
    ).toBe(true);
    expect(
      hasError(
        minimalConfig({
          dataSources: [
            { id: 's', request: { url: 'https://api.example.com', method: 'GET' } },
            { id: 's', request: { url: 'https://api.example.com', method: 'GET' } },
          ],
        }),
        'DUPLICATE_ID',
        '/dataSources/1/id',
      ),
    ).toBe(true);
    expect(
      hasError(minimalConfig({ dataMappings: [{ targetPath: 'a', sourceId: 'missing' }] }), 'UNKNOWN_REFERENCE', '/dataMappings/0/sourceId'),
    ).toBe(true);
    expect(
      hasError(
        minimalConfig({
          dataSources: [{ id: 's', request: { url: 'https://api.example.com', method: 'GET' } }],
          dataMappings: [
            { targetPath: 'items', sourceId: 's' },
            { targetPath: 'items.child', sourceId: 's' },
          ],
        }),
        'PATH_COLLISION',
        '/dataMappings/1/targetPath',
      ),
    ).toBe(true);
    expect(
      hasError(
        minimalConfig({
          filters: [{ key: 'district', label: 'District', type: 'dropdown', options: [] }],
          widgets: [
            {
              id: 'w1',
              type: 'bar-chart',
              title: 'Bar',
              selection: { filterKey: 'district', labelField: 'title' },
              binding: { labels: 'districts.name', values: 'districts.total' },
            },
          ],
        }),
        'INVALID_VALUE',
        '/widgets/0/selection/labelField',
      ),
    ).toBe(true);
  });

  it('accepts non-dotted extension keys and enforces depth 8 and 65536 UTF-8 bytes', () => {
    const depth8 = { notes: nestedContainer(DASHBOARD_CONFIG_EXTENSION_MAX_DEPTH - 1) };
    const depth9 = { notes: nestedContainer(DASHBOARD_CONFIG_EXTENSION_MAX_DEPTH) };
    expect(validateDashboardConfig(minimalConfig({ extensions: depth8 })).valid).toBe(true);
    expect(validateDashboardConfig(minimalConfig({ widgets: [{ id: 'w1', type: 'statistic-card', title: 'S', binding: { value: 'v' }, extensions: depth8 }] })).valid).toBe(true);
    expect(hasError(minimalConfig({ extensions: depth9 }), 'EXTENSION_DEPTH_EXCEEDED')).toBe(true);
    expect(
      hasError(
        minimalConfig({ widgets: [{ id: 'w1', type: 'statistic-card', title: 'S', binding: { value: 'v' }, extensions: depth9 }] }),
        'EXTENSION_DEPTH_EXCEEDED',
        '/widgets/0/extensions/notes/l1/l2/l3/l4/l5/l6/l7/l8',
      ),
    ).toBe(true);

    // {"a":""} overhead is 8 bytes.
    const exactLimit = { a: 'x'.repeat(DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES - 8) };
    const overLimit = { a: 'x'.repeat(DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES - 7) };
    expect(new TextEncoder().encode(JSON.stringify(exactLimit)).length).toBe(DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES);
    expect(new TextEncoder().encode(JSON.stringify(overLimit)).length).toBe(DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES + 1);
    expect(validateDashboardConfig(minimalConfig({ extensions: exactLimit })).valid).toBe(true);
    expect(hasError(minimalConfig({ extensions: overLimit }), 'EXTENSION_SIZE_EXCEEDED', '/extensions')).toBe(true);
    expect(hasError(minimalConfig({ widgets: [{ id: 'w1', type: 'statistic-card', title: 'S', binding: { value: 'v' }, extensions: overLimit }] }), 'EXTENSION_SIZE_EXCEEDED', '/widgets/0/extensions')).toBe(true);

    expect(hasError(minimalConfig({ extensions: { '': 1 } }), 'INVALID_VALUE', '/extensions/')).toBe(true);
    expect(hasError(minimalConfig({ extensions: { '  ': 1 } }), 'INVALID_VALUE', '/extensions/  ')).toBe(true);
    expect(hasError(minimalConfig({ extensions: JSON.parse('{"notes": {"__proto__": {"polluted": true}}}') }), 'UNSAFE_KEY', '/extensions/notes/__proto__')).toBe(true);
    expect(hasError(minimalConfig({ extensions: { notes: undefined } }), 'INVALID_TYPE', '/extensions/notes')).toBe(true);
    expect(hasError(minimalConfig({ extensions: { notes: NaN } }), 'INVALID_VALUE', '/extensions/notes')).toBe(true);
    const circular: Record<string, unknown> = {};
    circular['self'] = circular;
    expect(hasError(minimalConfig({ extensions: { notes: circular } }), 'INVALID_VALUE', '/extensions/notes/self')).toBe(true);
  });

  it('blocks prototype pollution without mutating frozen input', () => {
    const frozen = Object.freeze(
      JSON.parse('{"title": "Safe", "widgets": [], "extensions": {"__proto__": {"polluted": true}}}'),
    );
    expect(hasError(frozen, 'UNSAFE_KEY', '/extensions/__proto__')).toBe(true);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    expect(validateDashboardConfig(frozen).valid).toBe(false);
    expect(migrateDashboardConfig(frozen, { unknownProperties: 'strip' }).config).toBeNull();
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('emits warning-only credential diagnostics for request fields and never inspects extensions', () => {
    const config = minimalConfig({
      extensions: {
        notes: { authorization: 'Bearer opaque.value', apiKey: 'opaque.value', clientSecret: 'opaque' },
      },
      widgets: [
        {
          id: 'w1',
          type: 'statistic-card',
          title: 'S',
          binding: { value: 'v' },
          extensions: { authorization: 'Bearer opaque.value' },
        },
      ],
      dataSources: [
        {
          id: 's',
          request: {
            url: 'https://user:pass@api.example.com/licenses',
            method: 'POST',
            headers: { Authorization: 'Bearer opaque.value' },
            body: { clientSecret: 'opaque' },
          },
        },
      ],
    });
    const result = validateDashboardConfig(config);
    expect(result.valid).toBe(true);
    expect(result.issues.length).toBe(3);
    expect(result.issues.every((issue) => issue.severity === 'warning' && issue.code === 'CREDENTIAL_FIELD_FORBIDDEN')).toBe(true);
    expect(result.issues.map((issue) => issue.path).sort()).toEqual([
      '/dataSources/0/request/body/clientSecret',
      '/dataSources/0/request/headers/Authorization',
      '/dataSources/0/request/url',
    ]);
    expect(result.issues.some((issue) => issue.path.startsWith('/extensions'))).toBe(false);
    expect(result.issues.some((issue) => issue.path.startsWith('/widgets/0/extensions'))).toBe(false);
  });
});

describe('migrateDashboardConfig', () => {
  it('stamps implicit v1 exactly once and is idempotent', () => {
    const input = minimalConfig();
    const first = migrateDashboardConfig(input);
    expect(first.config).toEqual({ ...input, schemaVersion: 1 });
    expect(first.valid).toBe(true);
    expect(first.changedPaths).toEqual(['/schemaVersion']);
    expect(first.issues).toEqual([]);
    expect(input).not.toHaveProperty('schemaVersion');

    const second = migrateDashboardConfig(first.config);
    expect(second.config).toEqual(first.config);
    expect(second.changedPaths).toEqual([]);
    expect(second.issues).toEqual([]);
  });

  it('rejects unsupported versions and structural errors with config null', () => {
    const future = migrateDashboardConfig(minimalConfig({ schemaVersion: 2 }));
    expect(future.config).toBeNull();
    expect(future.valid).toBe(false);
    expect(future.changedPaths).toEqual([]);
    expect(future.issues.some((issue) => issue.code === 'UNSUPPORTED_SCHEMA_VERSION')).toBe(true);

    expect(migrateDashboardConfig({ title: 'Missing widgets' }).config).toBeNull();
    expect(migrateDashboardConfig(minimalConfig({ extensions: JSON.parse('{"__proto__": {}}') }), { unknownProperties: 'strip' }).config).toBeNull();
  });

  it('diagnoses unknown properties by default without mutating or stamping', () => {
    const input = minimalConfig({ legacyOwner: 'team', widgets: [
      { id: 'w1', type: 'statistic-card', title: 'S', binding: { value: 'v' }, legacyFlag: 7 },
    ] });
    const result = migrateDashboardConfig(input);
    expect(result.appliedPolicy).toBe('diagnose');
    expect(result.config).toBeNull();
    expect(result.valid).toBe(false);
    expect(result.changedPaths).toEqual([]);
    expect(result.issues.filter((issue) => issue.code === 'UNKNOWN_PROPERTY').map((issue) => issue.path).sort()).toEqual(
      ['/legacyOwner', '/widgets/0/legacyFlag'],
    );
    expect(input).not.toHaveProperty('schemaVersion');
    expect(input).toHaveProperty('legacyOwner', 'team');
  });

  it('moves unknown properties with both source and destination pointers in changedPaths and is idempotent', () => {
    const input = minimalConfig({
      legacyOwner: 'team',
      widgets: [
        { id: 'w1', type: 'statistic-card', title: 'S', binding: { value: 'v' }, legacyFlag: 7 },
      ],
    });
    const options = {
      unknownProperties: 'moveToExtensions' as const,
      unknownExtensionNamespace: 'com.example.legacy',
    };
    const first = migrateDashboardConfig(input, options);
    expect(first.valid).toBe(true);
    expect(first.config).not.toBeNull();
    expect(first.config?.extensions).toEqual({ 'com.example.legacy': { legacyOwner: 'team' } });
    expect(first.config?.widgets[0].extensions).toEqual({ 'com.example.legacy': { legacyFlag: 7 } });
    expect(first.config).not.toHaveProperty('legacyOwner');
    expect(first.config?.widgets[0]).not.toHaveProperty('legacyFlag');
    expect(first.changedPaths).toEqual([
      '/legacyOwner',
      '/extensions/com.example.legacy/legacyOwner',
      '/widgets/0/legacyFlag',
      '/widgets/0/extensions/com.example.legacy/legacyFlag',
      '/schemaVersion',
    ]);
    expect(first.issues.filter((issue) => issue.severity === 'info').map((issue) => issue.code)).toEqual([
      'UNKNOWN_PROPERTY_MOVED',
      'UNKNOWN_PROPERTY_MOVED',
    ]);
    expect(first.issues.every((issue) => issue.severity !== 'error')).toBe(true);
    expect(input).toHaveProperty('legacyOwner', 'team');
    expect(input).not.toHaveProperty('schemaVersion');

    const second = migrateDashboardConfig(first.config, options);
    expect(second.valid).toBe(true);
    expect(second.config).toEqual(first.config);
    expect(second.changedPaths).toEqual([]);
    expect(second.issues.filter((issue) => issue.severity === 'info')).toEqual([]);
  });

  it('requires a dotted namespace and detects collisions or extension-limit violations when moving', () => {
    const input = minimalConfig({ legacyOwner: 'team' });
    expect(migrateDashboardConfig(input, { unknownProperties: 'moveToExtensions' }).issues.some((issue) => issue.code === 'MISSING_OPTION')).toBe(true);
    expect(migrateDashboardConfig(input, { unknownProperties: 'moveToExtensions', unknownExtensionNamespace: 'notes' }).issues.some((issue) => issue.code === 'INVALID_OPTION')).toBe(true);
    expect(migrateDashboardConfig(input, { unknownProperties: 'moveToExtensions', unknownExtensionNamespace: '__proto__' }).config).toBeNull();

    const collision = minimalConfig({
      legacyOwner: 'team',
      extensions: { 'com.example.legacy': { legacyOwner: 'existing' } },
    });
    const collisionResult = migrateDashboardConfig(collision, {
      unknownProperties: 'moveToExtensions',
      unknownExtensionNamespace: 'com.example.legacy',
    });
    expect(collisionResult.config).toBeNull();
    expect(collisionResult.changedPaths).toEqual([]);
    expect(collisionResult.issues.some((issue) => issue.code === 'EXTENSION_KEY_COLLISION')).toBe(true);

    const tooDeep = minimalConfig({
      legacyOwner: nestedContainer(8),
      extensions: { notes: nestedContainer(1) },
    });
    // Moved value adds 2 levels (bag + namespace object): 8 + 1 = 9.
    const deepResult = migrateDashboardConfig(tooDeep, {
      unknownProperties: 'moveToExtensions',
      unknownExtensionNamespace: 'com.example.legacy',
    });
    expect(deepResult.config).toBeNull();
    expect(deepResult.changedPaths).toEqual([]);
    expect(deepResult.issues.some((issue) => issue.code === 'EXTENSION_DEPTH_EXCEEDED')).toBe(true);
  });

  it('preserves existing non-dotted extension keys during moveToExtensions', () => {
    const input = minimalConfig({ legacyOwner: 'team', extensions: { notes: 'keep me' } });
    const result = migrateDashboardConfig(input, {
      unknownProperties: 'moveToExtensions',
      unknownExtensionNamespace: 'com.example.legacy',
    });
    expect(result.valid).toBe(true);
    expect(result.config?.extensions).toEqual({
      notes: 'keep me',
      'com.example.legacy': { legacyOwner: 'team' },
    });
    expect(result.changedPaths).toEqual([
      '/legacyOwner',
      '/extensions/com.example.legacy/legacyOwner',
      '/schemaVersion',
    ]);
  });

  it('strips only unknown root/widget keys with auditable issues and changedPaths, and is idempotent', () => {
    const input = minimalConfig({
      legacyOwner: 'team',
      extensions: { notes: 'keep' },
      widgets: [
        { id: 'w1', type: 'statistic-card', title: 'S', binding: { value: 'v' }, legacyFlag: 7 },
      ],
    });
    const first = migrateDashboardConfig(input, { unknownProperties: 'strip' });
    expect(first.valid).toBe(true);
    expect(first.config).not.toBeNull();
    expect(first.config?.extensions).toEqual({ notes: 'keep' });
    expect(first.config).not.toHaveProperty('legacyOwner');
    expect(first.config?.widgets[0]).not.toHaveProperty('legacyFlag');
    expect(first.changedPaths).toEqual(['/legacyOwner', '/widgets/0/legacyFlag', '/schemaVersion']);
    expect(first.issues.filter((issue) => issue.code === 'UNKNOWN_PROPERTY_STRIPPED').map((issue) => issue.path)).toEqual([
      '/legacyOwner',
      '/widgets/0/legacyFlag',
    ]);
    expect(input).toHaveProperty('legacyOwner', 'team');

    const second = migrateDashboardConfig(first.config, { unknownProperties: 'strip' });
    expect(second.config).toEqual(first.config);
    expect(second.changedPaths).toEqual([]);
    expect(second.issues).toEqual([]);
  });

  it('propagates credential warnings without blocking successful migration', () => {
    const input = minimalConfig({
      dataSources: [
        { id: 's', request: { url: 'https://api.example.com', method: 'GET', headers: { Authorization: 'Bearer opaque.value' } } },
      ],
    });
    const result = migrateDashboardConfig(input);
    expect(result.valid).toBe(true);
    expect(result.config).not.toBeNull();
    expect(result.issues.filter((issue) => issue.code === 'CREDENTIAL_FIELD_FORBIDDEN').length).toBe(1);
  });
});
