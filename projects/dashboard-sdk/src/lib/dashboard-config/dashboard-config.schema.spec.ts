import { describe, expect, it } from 'vitest';
import Ajv2020 from 'ajv/dist/2020.js';
import type { AnySchemaObject, ErrorObject, ValidateFunction } from 'ajv/dist/2020.js';
import {
  DASHBOARD_CONFIG_EXTENSION_MAX_DEPTH,
  DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES,
  DASHBOARD_CONFIG_SCHEMA_VERSION,
  type DashboardConfig,
  type DashboardWidgetType,
} from './dashboard-config';
import schema from './dashboard-config.schema.json';
import fixtures from './dashboard-config.fixtures.json';

const ajv = new Ajv2020({ allErrors: true, strict: false });
const validate = ajv.compile(schema as AnySchemaObject);

const expectedWidgetTypes: DashboardWidgetType[] = [
  'statistic-card',
  'bar-chart',
  'horizontal-bar-chart',
  'area-chart',
  'line-chart',
  'pie-chart',
  'doughnut-chart',
  'scatter-plot',
  'radar-chart',
  'heatmap',
  'treemap',
  'data-table',
  'district-map',
];

function errorsOf(value: unknown): ErrorObject[] {
  const valid = validate(value);
  return valid ? [] : (validate.errors ?? []);
}

function hasKeyword(value: unknown, keyword: string): boolean {
  return errorsOf(value).some((error) => error.keyword === keyword);
}

function widgetOf(type: DashboardWidgetType, extra: Record<string, unknown> = {}) {
  const bindings: Record<DashboardWidgetType, Record<string, unknown>> = {
    'statistic-card': { value: 'summary.total' },
    'bar-chart': { labels: 'series.labels', values: 'series.values' },
    'horizontal-bar-chart': { labels: 'series.labels', values: 'series.values' },
    'area-chart': { labels: 'series.labels', values: 'series.values' },
    'line-chart': { labels: 'series.labels', values: 'series.values' },
    'pie-chart': { labels: 'series.labels', values: 'series.values' },
    'doughnut-chart': { labels: 'series.labels', values: 'series.values' },
    'scatter-plot': { datasets: 'scatter.datasets' },
    'radar-chart': { labels: 'radar.labels', datasets: 'radar.datasets' },
    heatmap: { rows: 'heat.rows', columns: 'heat.columns', values: 'heat.values' },
    treemap: { data: 'tree.items' },
    'data-table': { rows: 'table.rows' },
    'district-map': { geoJson: 'map.geoJson', values: 'map.values' },
  };

  const specific: Partial<Record<DashboardWidgetType, Record<string, unknown>>> = {
    treemap: { groups: ['category'], valueKey: 'count' },
    'data-table': { columns: [{ key: 'name', label: 'Name' }] },
  };

  return {
    id: `w-${type}`,
    type,
    ...(type === 'data-table' ? {} : { title: `Widget ${type}` }),
    ...specific[type],
    binding: bindings[type],
    ...extra,
  };
}

function configWithWidget(widget: Record<string, unknown>): DashboardConfig {
  return {
    schemaVersion: DASHBOARD_CONFIG_SCHEMA_VERSION,
    title: 'Widget validation',
    widgets: [widget as unknown as DashboardConfig['widgets'][number]],
  };
}

describe('DashboardConfig JSON Schema structure', () => {
  it('is a self-contained draft 2020-12 document', () => {
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(schema.$id).toBe('urn:universal-dashboard-sdk:dashboard-config:v1');

    const refs: string[] = [];
    const collectRefs = (node: unknown): void => {
      if (Array.isArray(node)) {
        node.forEach(collectRefs);
        return;
      }
      if (node && typeof node === 'object') {
        for (const [key, value] of Object.entries(node)) {
          if (key === '$ref' && typeof value === 'string') {
            refs.push(value);
          } else {
            collectRefs(value);
          }
        }
      }
    };
    collectRefs(schema);
    expect(refs.length).toBeGreaterThan(0);
    expect(refs.every((ref) => ref.startsWith('#/$defs/'))).toBe(true);
    expect(() => ajv.compile(schema as AnySchemaObject)).not.toThrow();
  });

  it('declares version 1, required root fields, strict unknown properties, and extensions', () => {
    expect(schema.required).toEqual(['title', 'widgets']);
    expect(schema.additionalProperties).toBe(false);
    expect(schema.properties.schemaVersion).toEqual({
      const: 1,
      description: expect.any(String),
    });
    expect(schema.properties.extensions?.$ref).toBe('#/$defs/extensionBag');
    const defs = schema.$defs as unknown as Record<string, Record<string, unknown>>;
    expect(defs['widgetBase']['properties']).toMatchObject({
      extensions: { $ref: '#/$defs/extensionBag' },
    });
  });

  it('covers all 13 widget types in $defs.widget.oneOf', () => {
    const defs = schema.$defs as unknown as Record<string, Record<string, unknown>>;
    const widgetOneOf = defs['widget']['oneOf'] as AnySchemaObject[];
    const types = widgetOneOf.map((branch) => {
      const allOf = branch['allOf'] as AnySchemaObject[];
      const specific = allOf[1] as { properties: { type: { const: string } } };
      return specific.properties.type.const;
    });

    expect(types.sort()).toEqual([...expectedWidgetTypes].sort());
  });

  it('documents the v1 extension limits in the shared schema', () => {
    const defs = schema.$defs as unknown as Record<string, Record<string, unknown>>;
    const extensionBagDescription = String(defs['extensionBag']['description']);
    const jsonValueDescription = String(defs['jsonValue']['description']);

    expect(extensionBagDescription).toContain(`${DASHBOARD_CONFIG_EXTENSION_MAX_DEPTH}`);
    expect(extensionBagDescription).toContain('64 KB');
    expect(extensionBagDescription).toContain(`${DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES}`);
    expect(jsonValueDescription).toContain(`${DASHBOARD_CONFIG_EXTENSION_MAX_DEPTH}`);
    expect(jsonValueDescription).toContain('64 KB');
  });
});

describe('DashboardConfig JSON Schema validation behavior', () => {
  const validFixtures = fixtures.valid as Array<{ name: string; config: unknown }>;
  const invalidFixtures = fixtures.invalid as Array<{
    name: string;
    config: unknown;
    expectedCodes: string[];
  }>;

  it('accepts every shared valid fixture, including legacy and all-widget configs', () => {
    for (const fixture of validFixtures) {
      expect(errorsOf(fixture.config), fixture.name).toEqual([]);
    }
    expect(validFixtures.map((f) => f.name)).toContain('legacy-unversioned-minimal');
    expect(validFixtures.map((f) => f.name)).toContain('all-thirteen-widget-types');
  });

  it('rejects every shared invalid fixture with the expected schema keyword', () => {
    for (const fixture of invalidFixtures) {
      const errors = errorsOf(fixture.config);
      expect(errors.length, fixture.name).toBeGreaterThan(0);
      const keywords = new Set(errors.map((error) => error.keyword));
      for (const expected of fixture.expectedCodes) {
        if (expected === 'if/then') {
          expect(keywords.has('if'), fixture.name).toBe(true);
        } else {
          expect(keywords.has(expected), `${fixture.name}: expected ${expected}`).toBe(true);
        }
      }
    }
  });

  it.each(expectedWidgetTypes)(
    'accepts inherited base properties and required widget-specific properties for %s',
    (type) => {
      const widget = widgetOf(type, {
        visible: true,
        title: 'Widget',
        layout: { column: 1, row: 1, columnSpan: 2, responsive: { small: { columnSpan: 1 } } },
        extensions: { 'com.example.studio': { pinned: true } },
      });
      expect(errorsOf(configWithWidget(widget))).toEqual([]);
    },
  );

  it.each(expectedWidgetTypes)('rejects unknown extra properties on %s', (type) => {
    const widget = widgetOf(type, { notAConfigField: true });
    expect(hasKeyword(configWithWidget(widget), 'unevaluatedProperties')).toBe(true);
  });

  it('requires widget-specific binding and option fields per type', () => {
    const cases: Array<{ type: DashboardWidgetType; remove: string }> = [
      { type: 'statistic-card', remove: 'binding' },
      { type: 'bar-chart', remove: 'binding' },
      { type: 'horizontal-bar-chart', remove: 'binding' },
      { type: 'area-chart', remove: 'binding' },
      { type: 'line-chart', remove: 'binding' },
      { type: 'pie-chart', remove: 'binding' },
      { type: 'doughnut-chart', remove: 'binding' },
      { type: 'scatter-plot', remove: 'binding' },
      { type: 'radar-chart', remove: 'binding' },
      { type: 'heatmap', remove: 'binding' },
      { type: 'treemap', remove: 'groups' },
      { type: 'treemap', remove: 'valueKey' },
      { type: 'data-table', remove: 'columns' },
      { type: 'district-map', remove: 'binding' },
    ];

    for (const { type, remove } of cases) {
      const widget = widgetOf(type) as Record<string, unknown>;
      delete widget[remove];
      expect(errorsOf(configWithWidget(widget)).length, `${type} missing ${remove}`).toBeGreaterThan(
        0,
      );
    }
  });

  it('rejects widget-specific options placed on the wrong widget type', () => {
    expect(hasKeyword(configWithWidget(widgetOf('bar-chart', { lineColor: '#000' })), 'unevaluatedProperties')).toBe(true);
    expect(hasKeyword(configWithWidget(widgetOf('data-table', { barColors: ['#000'] })), 'unevaluatedProperties')).toBe(true);
    expect(hasKeyword(configWithWidget(widgetOf('district-map', { subtitle: 'x' })), 'unevaluatedProperties')).toBe(true);
  });

  it('accepts opaque namespaced extensions and rejects unsafe keys or non-JSON values', () => {
    const valid: DashboardConfig = {
      title: 'Extensions',
      widgets: [],
      extensions: {
        'com.example.studio': {
          flag: true,
          count: 3,
          empty: null,
          items: ['a', { nested: 1 }],
        },
      },
    };
    expect(validate(valid)).toBe(true);

    expect(
      hasKeyword(
        { ...valid, extensions: JSON.parse('{"__proto__": {}}') },
        'propertyNames',
      ),
    ).toBe(true);
    expect(hasKeyword({ ...valid, extensions: { '': 1 } }, 'propertyNames')).toBe(true);
    expect(
      hasKeyword(
        { ...valid, widgets: [widgetOf('statistic-card', { extensions: { bad: undefined } })] },
        'type',
      ),
    ).toBe(true);
  });

  it('enforces safe path, version, and root strictness semantics', () => {
    expect(validate({ title: 'V1', schemaVersion: 1, widgets: [] })).toBe(true);
    expect(validate({ title: 'V2', schemaVersion: 2, widgets: [] })).toBe(false);
    expect(hasKeyword({ title: 'Bad', schemaVersoin: 1, widgets: [] }, 'additionalProperties')).toBe(
      true,
    );
    expect(
      hasKeyword(
        configWithWidget(widgetOf('statistic-card', { binding: { value: 'a..b' } })),
        'pattern',
      ),
    ).toBe(true);
    expect(
      hasKeyword(configWithWidget(widgetOf('statistic-card', { binding: { value: 'constructor.x' } })), 'not'),
    ).toBe(true);
  });

  it('exposes compiled validator typed for reuse in test parity assertions', () => {
    const typed: ValidateFunction = validate;
    expect(typed({ title: 'OK', widgets: [] })).toBe(true);
  });
});
