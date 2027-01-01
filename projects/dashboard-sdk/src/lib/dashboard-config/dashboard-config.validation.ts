import {
  DASHBOARD_SIZE_LIMITS, WIDGET_SIZE_LIMITS, WIDGET_COLOR_KEYS, WIDGET_SHADOWS,
  isPixelSize, isWidgetColor,
  DASHBOARD_CONFIG_EXTENSION_MAX_DEPTH,
  DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES,
  DASHBOARD_CONFIG_SCHEMA_VERSION,
  type DashboardConfig, type DashboardWidget,
} from './dashboard-config';

export { DASHBOARD_CONFIG_EXTENSION_MAX_DEPTH, DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES };

/** Explicit policy for handling unknown root/widget properties during migration. */
export type DashboardConfigUnknownPropertyPolicy = 'diagnose' | 'moveToExtensions' | 'strip';

export type DashboardConfigIssueSeverity = 'error' | 'warning' | 'info';

export type DashboardConfigIssueCode =
  | 'REQUIRED'
  | 'INVALID_TYPE'
  | 'INVALID_VALUE'
  | 'UNKNOWN_PROPERTY'
  | 'UNKNOWN_PROPERTY_MOVED'
  | 'UNKNOWN_PROPERTY_STRIPPED'
  | 'UNSUPPORTED_SCHEMA_VERSION'
  | 'UNSAFE_KEY'
  | 'UNSAFE_PATH'
  | 'DUPLICATE_ID'
  | 'DUPLICATE_KEY'
  | 'UNKNOWN_REFERENCE'
  | 'PATH_COLLISION'
  | 'EXTENSION_DEPTH_EXCEEDED'
  | 'EXTENSION_SIZE_EXCEEDED'
  | 'EXTENSION_KEY_COLLISION'
  | 'CREDENTIAL_FIELD_FORBIDDEN'
  | 'MISSING_OPTION'
  | 'INVALID_OPTION';

export interface DashboardConfigValidationIssue {
  /** RFC 6901 JSON Pointer: "" (root), "/title", "/widgets/0/binding/value". */
  readonly path: string;
  readonly code: DashboardConfigIssueCode;
  readonly message: string;
  readonly severity: DashboardConfigIssueSeverity;
}

export interface DashboardConfigValidationResult {
  /** True only when there are no 'error' issues; warnings and info never make valid false. */
  readonly valid: boolean;
  readonly issues: readonly DashboardConfigValidationIssue[];
}

export interface DashboardConfigMigrationOptions {
  /** Default 'diagnose'. Never silently moves or strips unknown properties. */
  readonly unknownProperties?: DashboardConfigUnknownPropertyPolicy;
  /** Required and dotted/vendor-namespaced when unknownProperties === 'moveToExtensions'. */
  readonly unknownExtensionNamespace?: string;
}

export interface DashboardConfigMigrationResult {
  /** Non-null only when migration succeeded with no error issues; never mutates input. */
  readonly config: DashboardConfig | null;
  readonly issues: readonly DashboardConfigValidationIssue[];
  readonly changedPaths: readonly string[];
  readonly appliedPolicy: DashboardConfigUnknownPropertyPolicy;
  /** Mirrors validateDashboardConfig on `config` when non-null; false when config is null. */
  readonly valid: boolean;
}

const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const NON_EMPTY_TRIMMED = /^\S(.*\S)?$/;
const SAFE_DOTTED_PATH = /^[^.]+(?:\.[^.]+)*$/;
const CREDENTIAL_HEADER_NAMES = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'api-key',
  'apikey',
  'x-auth-token',
  'x-access-token',
  'x-csrf-token',
]);
const CREDENTIAL_KEY_PATTERN = /(?:^|[._-]?)(?:authorization|api[_-]?key|client[_-]?secret|access[_-]?token|refresh[_-]?token|auth[_-]?token|password|passwd|secret)(?:$|[._-]?)/i;

const ROOT_KEYS = new Set([
  'schemaVersion',
  'title',
  'description',
  'collection',
  'theme',
  'layout',
  'filters',
  'widgets',
  'dataSources',
  'dataMappings',
  'extensions',
]);

const WIDGET_BASE_KEYS = new Set(['id', 'type', 'title', 'visible', 'layout', 'style', 'limit', 'sortDirection', 'filterMappings', 'extensions']);

const WIDGET_SPECIFIC_KEYS: Record<string, Set<string>> = {
  'statistic-card': new Set(['title', 'subtitle', 'binding']),
  'bar-chart': new Set(['title', 'barColors', 'selection', 'binding']),
  'horizontal-bar-chart': new Set(['title', 'barColors', 'selection', 'binding']),
  'area-chart': new Set(['title', 'seriesColors', 'lineColor', 'fillColor', 'binding']),
  'line-chart': new Set(['title', 'seriesColors', 'lineColor', 'binding']),
  'pie-chart': new Set(['title', 'sliceColors', 'binding']),
  'doughnut-chart': new Set(['title', 'sliceColors', 'binding']),
  'scatter-plot': new Set(['title', 'binding']),
  'radar-chart': new Set(['title', 'binding']),
  heatmap: new Set(['title', 'colors', 'binding']),
  treemap: new Set(['title', 'groups', 'valueKey', 'colors', 'binding']),
  'data-table': new Set(['binding', 'columns', 'pageSize', 'rowSelectionKey', 'selection']),
  'district-map': new Set([
    'title',
    'districtIdProperty',
    'districtNameProperty',
    'colors',
    'noDataColor',
    'selection',
    'binding',
  ]),
};

const CATEGORY_VALUE_BINDING_TYPES = new Set([
  'bar-chart',
  'horizontal-bar-chart',
  'area-chart',
  'line-chart',
  'pie-chart',
  'doughnut-chart',
]);

const BINDING_KEYS: Record<string, Set<string>> = {
  'statistic-card': new Set(['value']),
  'bar-chart': new Set(['labels', 'values']),
  'horizontal-bar-chart': new Set(['labels', 'values']),
  'area-chart': new Set(['labels', 'values']),
  'line-chart': new Set(['labels', 'values']),
  'pie-chart': new Set(['labels', 'values']),
  'doughnut-chart': new Set(['labels', 'values']),
  'scatter-plot': new Set(['datasets']),
  'radar-chart': new Set(['labels', 'datasets']),
  heatmap: new Set(['rows', 'columns', 'values']),
  treemap: new Set(['data']),
  'data-table': new Set(['rows']),
  'district-map': new Set(['geoJson', 'values']),
};

const BINDING_REQUIRED_KEYS: Record<string, string[]> = {
  'statistic-card': ['value'],
  'bar-chart': ['labels', 'values'],
  'horizontal-bar-chart': ['labels', 'values'],
  'area-chart': ['labels', 'values'],
  'line-chart': ['labels', 'values'],
  'pie-chart': ['labels', 'values'],
  'doughnut-chart': ['labels', 'values'],
  'scatter-plot': ['datasets'],
  'radar-chart': ['labels', 'datasets'],
  heatmap: ['rows', 'columns', 'values'],
  treemap: ['data'],
  'data-table': ['rows'],
  'district-map': ['geoJson', 'values'],
};

const THEME_COLOR_KEYS = new Set([
  'background',
  'surface',
  'text',
  'mutedText',
  'border',
  'primary',
  'error',
]);
const THEME_KEYS = new Set(['mode', 'colors']);
const LAYOUT_KEYS = new Set(['columns', 'gap', 'breakpoints', ...Object.keys(DASHBOARD_SIZE_LIMITS)]);
const BREAKPOINT_LAYOUT_KEYS = new Set(['minWidth', 'columns']);
const BREAKPOINT_NAMES = new Set(['small', 'medium', 'large']);
const WIDGET_LAYOUT_KEYS = new Set(['column', 'row', 'columnSpan', 'rowSpan', 'responsive']);
const GRID_PLACEMENT_KEYS = new Set(['column', 'row', 'columnSpan', 'rowSpan']);
const SELECTION_KEYS = new Set(['filterKey', 'valueField', 'labelField']);
const DATA_TABLE_COLUMN_KEYS = new Set(['key', 'label', 'sortable']);
const DROPDOWN_OPTION_KEYS = new Set(['label', 'value']);
const SCALAR_FILTER_KEYS = new Set(['key', 'label', 'type', 'required', 'defaultValue']);
const DROPDOWN_FILTER_KEYS = new Set([...SCALAR_FILTER_KEYS, 'options', 'placeholder', 'optionSource']);
const DATE_RANGE_FILTER_KEYS = new Set(['key', 'label', 'type', 'required', 'defaultStart', 'defaultEnd']);
const API_REQUEST_KEYS = new Set(['url', 'method', 'headers', 'body', 'responsePath']);
const FILTER_BINDING_KEYS = new Set(['filterKey', 'filterField', 'target', 'paramName']);
const DATA_SOURCE_KEYS = new Set(['id', 'request', 'filterBindings']);
const DATA_MAPPING_KEYS = new Set(['targetPath', 'sourceId', 'sourcePath']);

interface UnknownProperty {
  readonly key: string;
  readonly value: unknown;
  readonly path: string;
}

interface JsonStackEntry {
  readonly value: unknown;
  readonly path: string;
  readonly depth: number;
}

function escapePointerSegment(segment: string | number): string {
  return String(segment).replace(/~/g, '~0').replace(/\//g, '~1');
}

function pointer(base: string, ...segments: Array<string | number>): string {
  return segments.length === 0 ? base : `${base}/${segments.map(escapePointerSegment).join('/')}`;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function addIssue(
  issues: DashboardConfigValidationIssue[],
  path: string,
  code: DashboardConfigIssueCode,
  message: string,
  severity: DashboardConfigIssueSeverity = 'error',
): void {
  issues.push({ path, code, message, severity });
}

function hasOwn(obj: object, key: string): boolean {
  return Object.hasOwn(obj, key);
}

function checkSafeKey(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
  code: DashboardConfigIssueCode = 'INVALID_VALUE',
): boolean {
  if (typeof value !== 'string') {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected a string key.');
    return false;
  }
  if (UNSAFE_KEYS.has(value)) {
    addIssue(issues, path, 'UNSAFE_KEY', `Unsafe prototype key "${value}" is not allowed.`);
    return false;
  }
  if (!NON_EMPTY_TRIMMED.test(value)) {
    addIssue(issues, path, code, 'Key must be a non-empty, trimmed string.');
    return false;
  }
  return true;
}

function checkSafeDottedPath(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): boolean {
  if (typeof value !== 'string') {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected a dotted path string.');
    return false;
  }
  if (!SAFE_DOTTED_PATH.test(value)) {
    addIssue(issues, path, 'UNSAFE_PATH', 'Path must have non-empty dot-separated segments.');
    return false;
  }
  if (value.split('.').some((segment) => UNSAFE_KEYS.has(segment))) {
    addIssue(issues, path, 'UNSAFE_PATH', 'Path contains an unsafe prototype segment.');
    return false;
  }
  return true;
}

function checkNonEmptyString(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): boolean {
  if (typeof value !== 'string') {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected a string.');
    return false;
  }
  if (!NON_EMPTY_TRIMMED.test(value)) {
    addIssue(issues, path, 'INVALID_VALUE', 'String must be non-empty and trimmed.');
    return false;
  }
  return true;
}

function checkPositiveInteger(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): boolean {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    addIssue(issues, path, 'INVALID_VALUE', 'Expected a positive integer.');
    return false;
  }
  return true;
}

function checkBoolean(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): boolean {
  if (typeof value !== 'boolean') {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected a boolean.');
    return false;
  }
  return true;
}

function requireField(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  issues: DashboardConfigValidationIssue[],
): boolean {
  if (!hasOwn(obj, key)) {
    addIssue(issues, pointer(path, key), 'REQUIRED', `Missing required property "${key}".`);
    return false;
  }
  return true;
}

function checkKnownKeys(
  obj: Record<string, unknown>,
  allowed: Set<string>,
  path: string,
  issues: DashboardConfigValidationIssue[],
  unknownTarget?: UnknownProperty[],
): void {
  for (const key of Object.getOwnPropertyNames(obj)) {
    if (allowed.has(key)) {
      continue;
    }
    const keyPath = pointer(path, key);
    addIssue(issues, keyPath, 'UNKNOWN_PROPERTY', `Unknown property "${key}".`);
    if (unknownTarget) {
      unknownTarget.push({ key, value: obj[key], path: keyPath });
      inspectJsonValue(obj[key], keyPath, issues);
    }
  }
}

/** Iterative JSON-compatible value check; cycle-safe and prototype-safe. */
function inspectJsonValue(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): void {
  const stack: JsonStackEntry[] = [{ value, path, depth: 0 }];
  const seen = new Set<object>();

  while (stack.length > 0) {
    const entry = stack.pop()!;
    const current = entry.value;
    if (current === null || typeof current === 'string' || typeof current === 'boolean') {
      continue;
    }
    if (typeof current === 'number') {
      if (!Number.isFinite(current)) {
        addIssue(issues, entry.path, 'INVALID_VALUE', 'Numbers must be finite.');
      }
      continue;
    }
    if (typeof current !== 'object') {
      addIssue(issues, entry.path, 'INVALID_TYPE', 'Value must be a JSON-compatible value.');
      continue;
    }
    if (seen.has(current)) {
      addIssue(issues, entry.path, 'INVALID_VALUE', 'Cyclic references are not allowed.');
      continue;
    }
    seen.add(current);

    if (Array.isArray(current)) {
      for (let index = 0; index < current.length; index += 1) {
        stack.push({ value: current[index], path: pointer(entry.path, index), depth: entry.depth + 1 });
      }
      continue;
    }
    if (!isPlainRecord(current)) {
      addIssue(issues, entry.path, 'INVALID_TYPE', 'Expected a plain JSON object.');
      continue;
    }
    for (const key of Object.getOwnPropertyNames(current)) {
      const childPath = pointer(entry.path, key);
      if (UNSAFE_KEYS.has(key)) {
        addIssue(issues, childPath, 'UNSAFE_KEY', `Unsafe prototype key "${key}" is not allowed.`);
        continue;
      }
      stack.push({ value: current[key], path: childPath, depth: entry.depth + 1 });
    }
  }
}

/**
 * Validates one root or widget extension bag.
 * Depth 0 is the bag itself; every nested object or array adds one level (max 8).
 * Size is the UTF-8 byte length of JSON.stringify(bag) (max 65536).
 * Bag keys must be non-empty, trimmed, and safe; dotted names are NOT required.
 */
function checkExtensionBag(
  bag: unknown,
  bagPath: string,
  issues: DashboardConfigValidationIssue[],
): void {
  if (!isPlainRecord(bag)) {
    addIssue(issues, bagPath, 'INVALID_TYPE', 'Extensions must be a plain object.');
    return;
  }

  const stack: JsonStackEntry[] = [];
  const seen = new Set<object>();

  for (const key of Object.getOwnPropertyNames(bag)) {
    const keyPath = pointer(bagPath, key);
    if (UNSAFE_KEYS.has(key)) {
      addIssue(issues, keyPath, 'UNSAFE_KEY', `Unsafe prototype key "${key}" is not allowed.`);
      continue;
    }
    if (!NON_EMPTY_TRIMMED.test(key)) {
      addIssue(issues, keyPath, 'INVALID_VALUE', 'Extension key must be non-empty and trimmed.');
      continue;
    }
    stack.push({ value: bag[key], path: keyPath, depth: 1 });
  }

  while (stack.length > 0) {
    const entry = stack.pop()!;
    const current = entry.value;
    if (entry.depth > DASHBOARD_CONFIG_EXTENSION_MAX_DEPTH) {
      addIssue(
        issues,
        entry.path,
        'EXTENSION_DEPTH_EXCEEDED',
        `Extension nesting exceeds depth ${DASHBOARD_CONFIG_EXTENSION_MAX_DEPTH}.`,
      );
      continue;
    }
    if (current === null || typeof current === 'string' || typeof current === 'boolean') {
      continue;
    }
    if (typeof current === 'number') {
      if (!Number.isFinite(current)) {
        addIssue(issues, entry.path, 'INVALID_VALUE', 'Numbers must be finite.');
      }
      continue;
    }
    if (typeof current !== 'object') {
      addIssue(issues, entry.path, 'INVALID_TYPE', 'Value must be a JSON-compatible value.');
      continue;
    }
    if (seen.has(current)) {
      addIssue(issues, entry.path, 'INVALID_VALUE', 'Cyclic references are not allowed.');
      continue;
    }
    seen.add(current);
    if (Array.isArray(current)) {
      for (let index = 0; index < current.length; index += 1) {
        stack.push({ value: current[index], path: pointer(entry.path, index), depth: entry.depth + 1 });
      }
      continue;
    }
    if (!isPlainRecord(current)) {
      addIssue(issues, entry.path, 'INVALID_TYPE', 'Expected a plain JSON object.');
      continue;
    }
    for (const key of Object.getOwnPropertyNames(current)) {
      const childPath = pointer(entry.path, key);
      if (UNSAFE_KEYS.has(key)) {
        addIssue(issues, childPath, 'UNSAFE_KEY', `Unsafe prototype key "${key}" is not allowed.`);
        continue;
      }
      stack.push({ value: current[key], path: childPath, depth: entry.depth + 1 });
    }
  }

  try {
    const encoded = new TextEncoder().encode(JSON.stringify(bag));
    if (encoded.length > DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES) {
      addIssue(
        issues,
        bagPath,
        'EXTENSION_SIZE_EXCEEDED',
        `Extension bag exceeds ${DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES} UTF-8 bytes (${encoded.length} bytes).`,
      );
    }
  } catch {
    addIssue(issues, bagPath, 'INVALID_VALUE', 'Extension bag cannot be serialized as JSON.');
  }
}

function validateGridPlacement(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): void {
  if (!isPlainRecord(value)) {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected a grid placement object.');
    return;
  }
  checkKnownKeys(value, GRID_PLACEMENT_KEYS, path, issues);
  for (const key of ['column', 'row', 'columnSpan', 'rowSpan']) {
    if (hasOwn(value, key)) {
      checkPositiveInteger(value[key], pointer(path, key), issues);
    }
  }
}

function validateWidgetLayout(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): void {
  if (!isPlainRecord(value)) {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected a layout object.');
    return;
  }
  checkKnownKeys(value, WIDGET_LAYOUT_KEYS, path, issues);
  for (const key of ['column', 'row', 'columnSpan', 'rowSpan']) {
    if (hasOwn(value, key)) {
      checkPositiveInteger(value[key], pointer(path, key), issues);
    }
  }
  if (hasOwn(value, 'responsive')) {
    const responsive = value['responsive'];
    const respPath = pointer(path, 'responsive');
    if (!isPlainRecord(responsive)) {
      addIssue(issues, respPath, 'INVALID_TYPE', 'Expected a responsive layout object.');
    } else {
      for (const key of Object.getOwnPropertyNames(responsive)) {
        const respItemPath = pointer(respPath, key);
        if (!BREAKPOINT_NAMES.has(key)) {
          addIssue(issues, respItemPath, 'UNKNOWN_PROPERTY', `Unknown breakpoint "${key}".`);
          continue;
        }
        validateGridPlacement(responsive[key], respItemPath, issues);
      }
    }
  }
}

function validateTheme(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): void {
  if (!isPlainRecord(value)) {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected a theme object.');
    return;
  }
  checkKnownKeys(value, THEME_KEYS, path, issues);
  if (hasOwn(value, 'mode') && value['mode'] !== 'light' && value['mode'] !== 'dark') {
    addIssue(issues, pointer(path, 'mode'), 'INVALID_VALUE', 'Theme mode must be "light" or "dark".');
  }
  if (hasOwn(value, 'colors')) {
    const colors = value['colors'];
    const colorsPath = pointer(path, 'colors');
    if (!isPlainRecord(colors)) {
      addIssue(issues, colorsPath, 'INVALID_TYPE', 'Expected a theme colors object.');
    } else {
      checkKnownKeys(colors, THEME_COLOR_KEYS, colorsPath, issues);
      for (const key of Object.getOwnPropertyNames(colors)) {
        if (THEME_COLOR_KEYS.has(key)) {
          checkNonEmptyString(colors[key], pointer(colorsPath, key), issues);
        }
      }
    }
  }
}

function validateSizes(
  value: Record<string, unknown>,
  limits: Record<string, readonly [number, number]>,
  path: string,
  issues: DashboardConfigValidationIssue[],
): void {
  for (const [key, range] of Object.entries(limits)) {
    if (hasOwn(value, key) && !isPixelSize(value[key], range)) {
      addIssue(issues, pointer(path, key), 'INVALID_VALUE', `Expected whole pixels from ${range[0]} to ${range[1]}.`);
    }
  }
}

function validateWidgetStyle(value: unknown, path: string, issues: DashboardConfigValidationIssue[]): void {
  if (!isPlainRecord(value)) {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected a widget style object.');
    return;
  }
  checkKnownKeys(value, new Set([...WIDGET_COLOR_KEYS, ...Object.keys(WIDGET_SIZE_LIMITS), 'shadow']), path, issues);
  validateSizes(value, WIDGET_SIZE_LIMITS, path, issues);
  for (const key of WIDGET_COLOR_KEYS) {
    if (hasOwn(value, key) && !isWidgetColor(value[key])) {
      addIssue(issues, pointer(path, key), 'INVALID_VALUE', 'Expected a hex or supported named color.');
    }
  }
  if (hasOwn(value, 'shadow') && !WIDGET_SHADOWS.some(name => name === value['shadow'])) {
    addIssue(issues, pointer(path, 'shadow'), 'INVALID_VALUE', 'Unknown shadow preset.');
  }
}

function validateLayout(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): void {
  if (!isPlainRecord(value)) {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected a layout object.');
    return;
  }
  checkKnownKeys(value, LAYOUT_KEYS, path, issues);
  if (hasOwn(value, 'columns')) {
    checkPositiveInteger(value['columns'], pointer(path, 'columns'), issues);
  }
  validateSizes(value, DASHBOARD_SIZE_LIMITS, path, issues);
  if (hasOwn(value, 'gap') && typeof value['gap'] !== 'string') {
    addIssue(issues, pointer(path, 'gap'), 'INVALID_TYPE', 'Expected a gap string.');
  }
  if (hasOwn(value, 'breakpoints')) {
    const breakpoints = value['breakpoints'];
    const bpPath = pointer(path, 'breakpoints');
    if (!isPlainRecord(breakpoints)) {
      addIssue(issues, bpPath, 'INVALID_TYPE', 'Expected a breakpoints object.');
    } else {
      for (const key of Object.getOwnPropertyNames(breakpoints)) {
        const bpItemPath = pointer(bpPath, key);
        if (!BREAKPOINT_NAMES.has(key)) {
          addIssue(issues, bpItemPath, 'UNKNOWN_PROPERTY', `Unknown breakpoint "${key}".`);
          continue;
        }
        const bp = breakpoints[key];
        if (!isPlainRecord(bp)) {
          addIssue(issues, bpItemPath, 'INVALID_TYPE', 'Expected a breakpoint layout object.');
          continue;
        }
        checkKnownKeys(bp, BREAKPOINT_LAYOUT_KEYS, bpItemPath, issues);
        if (!hasOwn(bp, 'minWidth') || !hasOwn(bp, 'columns')) {
          addIssue(issues, bpItemPath, 'REQUIRED', 'Breakpoint requires minWidth and columns.');
        }
        if (hasOwn(bp, 'minWidth') && (typeof bp['minWidth'] !== 'number' || !Number.isFinite(bp['minWidth']) || bp['minWidth'] < 0)) {
          addIssue(issues, pointer(bpItemPath, 'minWidth'), 'INVALID_VALUE', 'minWidth must be a non-negative number.');
        }
        if (hasOwn(bp, 'columns')) {
          checkPositiveInteger(bp['columns'], pointer(bpItemPath, 'columns'), issues);
        }
      }
    }
  }
}

function validateSelection(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): void {
  if (!isPlainRecord(value)) {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected a selection object.');
    return;
  }
  checkKnownKeys(value, SELECTION_KEYS, path, issues);
  if (!hasOwn(value, 'filterKey')) {
    addIssue(issues, pointer(path, 'filterKey'), 'REQUIRED', 'Missing required property "filterKey".');
  } else {
    checkSafeKey(value['filterKey'], pointer(path, 'filterKey'), issues);
  }
  for (const key of ['valueField', 'labelField']) {
    if (hasOwn(value, key)) {
      checkNonEmptyString(value[key], pointer(path, key), issues);
    }
  }
}

function validateColorArray(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): void {
  if (!Array.isArray(value)) {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected an array of colors.');
    return;
  }
  value.forEach((item, index) => checkNonEmptyString(item, pointer(path, index), issues));
}

function validateWidgetBinding(
  type: string,
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): void {
  if (!isPlainRecord(value)) {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected a binding object.');
    return;
  }
  const allowed = BINDING_KEYS[type];
  if (!allowed) {
    return;
  }
  checkKnownKeys(value, new Set([...allowed, 'sqlQuery']), path, issues);
  if (hasOwn(value, 'sqlQuery') && (typeof value['sqlQuery'] !== 'string' || !value['sqlQuery'].trim() || value['sqlQuery'].length > 4000)) {
    addIssue(issues, pointer(path, 'sqlQuery'), 'INVALID_VALUE', 'Expected SQL text up to 4000 characters.');
  }
  for (const key of BINDING_REQUIRED_KEYS[type]) {
    if (!hasOwn(value, key)) {
      addIssue(issues, pointer(path, key), 'REQUIRED', `Missing required binding property "${key}".`);
    } else {
      checkSafeDottedPath(value[key], pointer(path, key), issues);
    }
  }
}

function validateFilter(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): void {
  if (!isPlainRecord(value)) {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected a filter object.');
    return;
  }
  if (!hasOwn(value, 'type')) {
    addIssue(issues, pointer(path, 'type'), 'REQUIRED', 'Missing required property "type".');
  }
  const type = value['type'];
  if (type !== 'dropdown' && type !== 'date-range' && type !== 'text' && type !== 'number') {
    addIssue(issues, pointer(path, 'type'), 'INVALID_VALUE', 'Unknown filter type.');
    return;
  }
  const keys = type === 'dropdown' ? DROPDOWN_FILTER_KEYS : type === 'date-range' ? DATE_RANGE_FILTER_KEYS : SCALAR_FILTER_KEYS;
  checkKnownKeys(value, keys, path, issues);
  if (hasOwn(value, 'required') && typeof value['required'] !== 'boolean') {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected boolean required flag.');
  }
  for (const key of ['defaultValue', 'defaultStart', 'defaultEnd']) {
    if (hasOwn(value, key) && typeof value[key] !== 'string') addIssue(issues, pointer(path, key), 'INVALID_TYPE', 'Expected a string.');
  }
  if (type === 'dropdown' && hasOwn(value, 'optionSource')) {
    const src = value['optionSource'];
    const at = pointer(path, 'optionSource');
    if (!isPlainRecord(src)) addIssue(issues, at, 'INVALID_TYPE', 'Expected an option source.');
    else {
      checkKnownKeys(src, new Set(['kind', 'id', 'field', 'schema_name', 'table', 'path']), at, issues);
      if (!['database', 'rest', 'question'].some(k => k === src['kind']) ||
          typeof src['id'] !== 'string' || !/^[a-f0-9]{32}$/.test(src['id'])) {
        addIssue(issues, at, 'INVALID_VALUE', 'Invalid option source kind or ID.');
      }
      checkNonEmptyString(src['field'], pointer(at, 'field'), issues);
      for (const key of ['schema_name', 'table', 'path']) {
        if (hasOwn(src, key) && typeof src[key] !== 'string') addIssue(issues, pointer(at, key), 'INVALID_TYPE', 'Expected a string.');
      }
    }
  }
  for (const key of ['key', 'label']) {
    if (!hasOwn(value, key)) {
      addIssue(issues, pointer(path, key), 'REQUIRED', `Missing required property "${key}".`);
    }
  }
  if (hasOwn(value, 'key')) {
    checkSafeKey(value['key'], pointer(path, 'key'), issues);
  }
  if (hasOwn(value, 'label')) {
    checkNonEmptyString(value['label'], pointer(path, 'label'), issues);
  }
  if (type === 'dropdown') {
    if (!hasOwn(value, 'options')) {
      addIssue(issues, pointer(path, 'options'), 'REQUIRED', 'Missing required property "options".');
    } else {
      const options = value['options'];
      const optionsPath = pointer(path, 'options');
      if (!Array.isArray(options)) {
        addIssue(issues, optionsPath, 'INVALID_TYPE', 'Expected an array of options.');
      } else {
        options.forEach((option, index) => {
          const optionPath = pointer(optionsPath, index);
          if (!isPlainRecord(option)) {
            addIssue(issues, optionPath, 'INVALID_TYPE', 'Expected an option object.');
            return;
          }
          checkKnownKeys(option, DROPDOWN_OPTION_KEYS, optionPath, issues);
          for (const key of ['label', 'value']) {
            if (!hasOwn(option, key)) {
              addIssue(issues, pointer(optionPath, key), 'REQUIRED', `Missing required property "${key}".`);
            } else if (typeof option[key] !== 'string') {
              addIssue(issues, pointer(optionPath, key), 'INVALID_TYPE', 'Expected a string.');
            }
          }
        });
      }
    }
    if (hasOwn(value, 'placeholder') && typeof value['placeholder'] !== 'string') {
      addIssue(issues, pointer(path, 'placeholder'), 'INVALID_TYPE', 'Expected a string.');
    }
  }
}

/** Request-only credential heuristic: never inspects extension bags. */
function checkRequestCredentials(
  request: Record<string, unknown>,
  path: string,
  issues: DashboardConfigValidationIssue[],
): void {
  if (hasOwn(request, 'url') && typeof request['url'] === 'string') {
    const userinfo = /^[a-z][a-z\d+.-]*:\/\/([^/\s?#]+)@/i.exec(request['url']);
    if (userinfo) {
      addIssue(
        issues,
        pointer(path, 'url'),
        'CREDENTIAL_FIELD_FORBIDDEN',
        'Request URL contains userinfo credentials; attach authentication at runtime.',
        'warning',
      );
    }
  }

  if (hasOwn(request, 'headers') && isPlainRecord(request['headers'])) {
    const headers = request['headers'];
    const headersPath = pointer(path, 'headers');
    for (const key of Object.getOwnPropertyNames(headers)) {
      const headerPath = pointer(headersPath, key);
      const lower = key.toLowerCase();
      const headerValue = headers[key];
      const sensitiveName = CREDENTIAL_HEADER_NAMES.has(lower) || CREDENTIAL_KEY_PATTERN.test(lower);
      const sensitiveValue = typeof headerValue === 'string' && /(?:^|\s)bearer\s+\S+/i.test(headerValue);
      if (sensitiveName || sensitiveValue) {
        addIssue(
          issues,
          headerPath,
          'CREDENTIAL_FIELD_FORBIDDEN',
          'Credential-like request header; authentication must be attached at runtime.',
          'warning',
        );
      }
    }
  }

  if (hasOwn(request, 'body')) {
    checkBodyCredentials(request['body'], pointer(path, 'body'), issues);
  }
}

function checkBodyCredentials(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): void {
  const stack: Array<{ value: unknown; path: string }> = [{ value, path }];
  const seen = new Set<object>();
  while (stack.length > 0) {
    const entry = stack.pop()!;
    const current = entry.value;
    if (typeof current === 'string') {
      if (/(?:^|\s)bearer\s+\S+/i.test(current)) {
        addIssue(
          issues,
          entry.path,
          'CREDENTIAL_FIELD_FORBIDDEN',
          'Credential-like value in request body.',
          'warning',
        );
      }
      continue;
    }
    if (typeof current !== 'object' || current === null || seen.has(current)) {
      continue;
    }
    seen.add(current);
    if (Array.isArray(current)) {
      current.forEach((item, index) => stack.push({ value: item, path: pointer(entry.path, index) }));
    } else if (isPlainRecord(current)) {
      for (const key of Object.getOwnPropertyNames(current)) {
        const childPath = pointer(entry.path, key);
        if (CREDENTIAL_KEY_PATTERN.test(key)) {
          addIssue(
            issues,
            childPath,
            'CREDENTIAL_FIELD_FORBIDDEN',
            'Credential-like key in request body.',
            'warning',
          );
        }
        stack.push({ value: current[key], path: childPath });
      }
    }
  }
}

function validateApiRequest(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): void {
  if (!isPlainRecord(value)) {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected a request object.');
    return;
  }
  checkKnownKeys(value, API_REQUEST_KEYS, path, issues);
  if (!hasOwn(value, 'url')) {
    addIssue(issues, pointer(path, 'url'), 'REQUIRED', 'Missing required property "url".');
  } else {
    checkNonEmptyString(value['url'], pointer(path, 'url'), issues);
  }
  if (!hasOwn(value, 'method')) {
    addIssue(issues, pointer(path, 'method'), 'REQUIRED', 'Missing required property "method".');
  } else if (value['method'] !== 'GET' && value['method'] !== 'POST') {
    addIssue(issues, pointer(path, 'method'), 'INVALID_VALUE', 'Method must be "GET" or "POST".');
  }
  if (hasOwn(value, 'headers')) {
    const headers = value['headers'];
    const headersPath = pointer(path, 'headers');
    if (!isPlainRecord(headers)) {
      addIssue(issues, headersPath, 'INVALID_TYPE', 'Expected a headers object.');
    } else {
      for (const key of Object.getOwnPropertyNames(headers)) {
        if (UNSAFE_KEYS.has(key)) {
          addIssue(issues, pointer(headersPath, key), 'UNSAFE_KEY', `Unsafe prototype key "${key}" is not allowed.`);
        } else if (typeof headers[key] !== 'string') {
          addIssue(issues, pointer(headersPath, key), 'INVALID_TYPE', 'Header values must be strings.');
        }
      }
    }
  }
  if (hasOwn(value, 'body')) {
    if (value['method'] === 'GET') {
      addIssue(issues, pointer(path, 'body'), 'INVALID_VALUE', 'GET requests cannot have a body.');
    } else {
      inspectJsonValue(value['body'], pointer(path, 'body'), issues);
    }
  }
  if (hasOwn(value, 'responsePath')) {
    checkSafeDottedPath(value['responsePath'], pointer(path, 'responsePath'), issues);
  }
  checkRequestCredentials(value, path, issues);
}

function validateDataSource(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): void {
  if (!isPlainRecord(value)) {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected a data source object.');
    return;
  }
  checkKnownKeys(value, DATA_SOURCE_KEYS, path, issues);
  if (!hasOwn(value, 'id')) {
    addIssue(issues, pointer(path, 'id'), 'REQUIRED', 'Missing required property "id".');
  } else {
    const id = value['id'];
    if (typeof id === 'string' && UNSAFE_KEYS.has(id)) {
      addIssue(issues, pointer(path, 'id'), 'UNSAFE_KEY', `Unsafe prototype key "${id}" is not allowed.`);
    } else if (typeof id !== 'string' || !/^[^\s.]+$/.test(id)) {
      addIssue(issues, pointer(path, 'id'), 'INVALID_VALUE', 'Source id must be a non-empty, dot-free string.');
    }
  }
  if (!hasOwn(value, 'request')) {
    addIssue(issues, pointer(path, 'request'), 'REQUIRED', 'Missing required property "request".');
  } else {
    validateApiRequest(value['request'], pointer(path, 'request'), issues);
  }
  if (hasOwn(value, 'filterBindings')) {
    const bindings = value['filterBindings'];
    const bindingsPath = pointer(path, 'filterBindings');
    if (!Array.isArray(bindings)) {
      addIssue(issues, bindingsPath, 'INVALID_TYPE', 'Expected an array of filter bindings.');
    } else {
      bindings.forEach((binding, index) => {
        const bindingPath = pointer(bindingsPath, index);
        if (!isPlainRecord(binding)) {
          addIssue(issues, bindingPath, 'INVALID_TYPE', 'Expected a filter binding object.');
          return;
        }
        checkKnownKeys(binding, FILTER_BINDING_KEYS, bindingPath, issues);
        for (const key of ['filterKey', 'target', 'paramName']) {
          if (!hasOwn(binding, key)) {
            addIssue(issues, pointer(bindingPath, key), 'REQUIRED', `Missing required property "${key}".`);
          }
        }
        if (hasOwn(binding, 'filterKey')) {
          checkSafeKey(binding['filterKey'], pointer(bindingPath, 'filterKey'), issues);
        }
        if (hasOwn(binding, 'filterField') && binding['filterField'] !== 'startDate' && binding['filterField'] !== 'endDate') {
          addIssue(issues, pointer(bindingPath, 'filterField'), 'INVALID_VALUE', 'filterField must be "startDate" or "endDate".');
        }
        if (hasOwn(binding, 'target') && binding['target'] !== 'query' && binding['target'] !== 'body') {
          addIssue(issues, pointer(bindingPath, 'target'), 'INVALID_VALUE', 'target must be "query" or "body".');
        }
        if (hasOwn(binding, 'paramName')) {
          const paramPath = pointer(bindingPath, 'paramName');
          if (binding['target'] === 'body') {
            checkSafeDottedPath(binding['paramName'], paramPath, issues);
          } else {
            checkNonEmptyString(binding['paramName'], paramPath, issues);
          }
        }
      });
    }
  }
}

function validateDataMapping(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
): void {
  if (!isPlainRecord(value)) {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected a data mapping object.');
    return;
  }
  checkKnownKeys(value, DATA_MAPPING_KEYS, path, issues);
  for (const key of ['targetPath', 'sourceId']) {
    if (!hasOwn(value, key)) {
      addIssue(issues, pointer(path, key), 'REQUIRED', `Missing required property "${key}".`);
    }
  }
  if (hasOwn(value, 'targetPath')) {
    checkSafeDottedPath(value['targetPath'], pointer(path, 'targetPath'), issues);
  }
  if (hasOwn(value, 'sourceId')) {
    checkSafeKey(value['sourceId'], pointer(path, 'sourceId'), issues);
  }
  if (hasOwn(value, 'sourcePath')) {
    checkSafeDottedPath(value['sourcePath'], pointer(path, 'sourcePath'), issues);
  }
}

function validateWidget(
  value: unknown,
  path: string,
  issues: DashboardConfigValidationIssue[],
  unknownTarget?: UnknownProperty[],
): void {
  if (!isPlainRecord(value)) {
    addIssue(issues, path, 'INVALID_TYPE', 'Expected a widget object.');
    return;
  }
  if (!hasOwn(value, 'type')) {
    addIssue(issues, pointer(path, 'type'), 'REQUIRED', 'Missing required property "type".');
  }
  const type = value['type'];
  const knownType = typeof type === 'string' && hasOwn(WIDGET_SPECIFIC_KEYS, type);
  if (!knownType) {
    addIssue(issues, pointer(path, 'type'), 'INVALID_VALUE', 'Unsupported widget type.');
  }
  const allowed = new Set(WIDGET_BASE_KEYS);
  if (knownType) {
    for (const key of WIDGET_SPECIFIC_KEYS[String(type)]) {
      allowed.add(key);
    }
  }
  checkKnownKeys(value, allowed, path, issues, unknownTarget);

  if (!hasOwn(value, 'id')) {
    addIssue(issues, pointer(path, 'id'), 'REQUIRED', 'Missing required property "id".');
  } else {
    checkSafeKey(value['id'], pointer(path, 'id'), issues);
  }
  if (hasOwn(value, 'title') && typeof value['title'] !== 'string') {
    addIssue(issues, pointer(path, 'title'), 'INVALID_TYPE', 'Expected a title string.');
  }
  if (knownType && type !== 'data-table' && !hasOwn(value, 'title')) {
    addIssue(issues, pointer(path, 'title'), 'REQUIRED', 'Missing required property "title".');
  }
  if (hasOwn(value, 'visible')) {
    checkBoolean(value['visible'], pointer(path, 'visible'), issues);
  }
  if (hasOwn(value, 'layout')) {
    validateWidgetLayout(value['layout'], pointer(path, 'layout'), issues);
  }
  if (hasOwn(value, 'style')) {
    validateWidgetStyle(value['style'], pointer(path, 'style'), issues);
  }
  if (hasOwn(value, 'extensions')) {
    checkExtensionBag(value['extensions'], pointer(path, 'extensions'), issues);
  }
  if (!knownType) {
    return;
  }

  const specificRequired: Record<string, string[]> = {
    'statistic-card': ['title', 'binding'],
    'bar-chart': ['title', 'binding'],
    'horizontal-bar-chart': ['title', 'binding'],
    'area-chart': ['title', 'binding'],
    'line-chart': ['title', 'binding'],
    'pie-chart': ['title', 'binding'],
    'doughnut-chart': ['title', 'binding'],
    'scatter-plot': ['title', 'binding'],
    'radar-chart': ['title', 'binding'],
    heatmap: ['title', 'binding'],
    treemap: ['title', 'binding', 'groups', 'valueKey'],
    'data-table': ['binding', 'columns'],
    'district-map': ['title', 'binding'],
  };
  for (const key of specificRequired[String(type)]) {
    if (!hasOwn(value, key)) {
      addIssue(issues, pointer(path, key), 'REQUIRED', `Missing required property "${key}".`);
    }
  }
  if (knownType && type !== 'data-table' && hasOwn(value, 'title')) {
    checkNonEmptyString(value['title'], pointer(path, 'title'), issues);
  }

  if (hasOwn(value, 'subtitle') && typeof value['subtitle'] !== 'string') {
    addIssue(issues, pointer(path, 'subtitle'), 'INVALID_TYPE', 'Expected a subtitle string.');
  }
  for (const key of ['barColors', 'seriesColors', 'sliceColors', 'colors', 'noDataColor', 'lineColor', 'fillColor']) {
    if (!hasOwn(value, key)) {
      continue;
    }
    const keyPath = pointer(path, key);
    if (key === 'barColors' && (type === 'bar-chart' || type === 'horizontal-bar-chart')) {
      if (typeof value[key] === 'string') {
        checkNonEmptyString(value[key], keyPath, issues);
      } else {
        validateColorArray(value[key], keyPath, issues);
      }
    } else if (key === 'sliceColors' || key === 'seriesColors' || key === 'colors') {
      validateColorArray(value[key], keyPath, issues);
      if (key === 'colors' && type === 'district-map' && Array.isArray(value[key]) && value[key].length === 0) {
        addIssue(issues, keyPath, 'INVALID_VALUE', 'District map colors must not be empty.');
      }
    } else {
      checkNonEmptyString(value[key], keyPath, issues);
    }
  }
  if (hasOwn(value, 'barColors') && type !== 'bar-chart' && type !== 'horizontal-bar-chart') {
    validateColorArray(value['barColors'], pointer(path, 'barColors'), issues);
  }
  if (hasOwn(value, 'noDataColor')) {
    checkNonEmptyString(value['noDataColor'], pointer(path, 'noDataColor'), issues);
  }
  if (hasOwn(value, 'selection')) {
    validateSelection(value['selection'], pointer(path, 'selection'), issues);
  }
  if (hasOwn(value, 'binding')) {
    validateWidgetBinding(String(type), value['binding'], pointer(path, 'binding'), issues);
  }
  if (type === 'treemap') {
    if (hasOwn(value, 'groups')) {
      const groups = value['groups'];
      const groupsPath = pointer(path, 'groups');
      if (!Array.isArray(groups) || groups.length === 0) {
        addIssue(issues, groupsPath, 'INVALID_VALUE', 'Treemap groups must be a non-empty array.');
      } else {
        const seen = new Set<string>();
        groups.forEach((group, index) => {
          const groupPath = pointer(groupsPath, index);
          if (checkNonEmptyString(group, groupPath, issues)) {
            if (seen.has(group as string)) {
              addIssue(issues, groupPath, 'DUPLICATE_KEY', `Duplicate treemap group "${group}".`);
            }
            seen.add(group as string);
          }
        });
        if (hasOwn(value, 'valueKey') && typeof value['valueKey'] === 'string' && seen.has(value['valueKey'])) {
          addIssue(issues, pointer(path, 'valueKey'), 'PATH_COLLISION', 'Treemap valueKey must not appear in groups.');
        }
      }
    }
  }
  if (type === 'data-table') {
    if (hasOwn(value, 'columns')) {
      const columns = value['columns'];
      const columnsPath = pointer(path, 'columns');
      if (!Array.isArray(columns)) {
        addIssue(issues, columnsPath, 'INVALID_TYPE', 'Expected an array of columns.');
      } else {
        columns.forEach((column, index) => {
          const columnPath = pointer(columnsPath, index);
          if (!isPlainRecord(column)) {
            addIssue(issues, columnPath, 'INVALID_TYPE', 'Expected a column object.');
            return;
          }
          checkKnownKeys(column, DATA_TABLE_COLUMN_KEYS, columnPath, issues);
          for (const key of ['key', 'label']) {
            if (!hasOwn(column, key)) {
              addIssue(issues, pointer(columnPath, key), 'REQUIRED', `Missing required property "${key}".`);
            } else {
              checkNonEmptyString(column[key], pointer(columnPath, key), issues);
            }
          }
          if (hasOwn(column, 'sortable')) {
            checkBoolean(column['sortable'], pointer(columnPath, 'sortable'), issues);
          }
        });
      }
    }
    if (hasOwn(value, 'pageSize')) {
      checkPositiveInteger(value['pageSize'], pointer(path, 'pageSize'), issues);
    }
    if (hasOwn(value, 'rowSelectionKey') && value['rowSelectionKey'] !== null && typeof value['rowSelectionKey'] !== 'string') {
      addIssue(issues, pointer(path, 'rowSelectionKey'), 'INVALID_TYPE', 'rowSelectionKey must be a string or null.');
    }
  }
  if (type === 'district-map') {
    for (const key of ['districtIdProperty', 'districtNameProperty']) {
      if (hasOwn(value, key)) {
        checkNonEmptyString(value[key], pointer(path, key), issues);
      }
    }
  }
}

function segmentsOf(path: string): string[] {
  return path.split('.');
}

function pathsConflict(a: string, b: string): boolean {
  const left = segmentsOf(a);
  const right = segmentsOf(b);
  const shared = Math.min(left.length, right.length);
  for (let index = 0; index < shared; index += 1) {
    if (left[index] !== right[index]) {
      return false;
    }
  }
  return true;
}

function checkCrossFieldRules(
  root: Record<string, unknown>,
  issues: DashboardConfigValidationIssue[],
): void {
  const filterTypes = new Map<string, string>();
  if (Array.isArray(root['filters'])) {
    root['filters'].forEach((filter, index) => {
      if (!isPlainRecord(filter) || typeof filter['key'] !== 'string') {
        return;
      }
      const key = filter['key'];
      const filterPath = pointer('/filters', index, 'key');
      if (filterTypes.has(key)) {
        addIssue(issues, filterPath, 'DUPLICATE_KEY', `Duplicate filter key "${key}".`);
      } else {
        filterTypes.set(key, typeof filter['type'] === 'string' ? filter['type'] : '');
      }
    });
  }

  const widgetIds = new Set<string>();
  if (Array.isArray(root['widgets'])) {
    root['widgets'].forEach((widget, index) => {
      if (!isPlainRecord(widget)) {
        return;
      }
      const widgetPath = pointer('/widgets', index);
      if (typeof widget['id'] === 'string') {
        if (widgetIds.has(widget['id'])) {
          addIssue(issues, pointer(widgetPath, 'id'), 'DUPLICATE_ID', `Duplicate widget id "${widget['id']}".`);
        } else {
          widgetIds.add(widget['id']);
        }
      }

      const limit = widget['limit'];
      if (hasOwn(widget,'limit') && !(typeof limit==='number' && Number.isInteger(limit) &&
          ((limit>=1 && limit<=200) || limit===1000))) {
        addIssue(issues, pointer(widgetPath,'limit'), 'INVALID_VALUE','Choose 1 to 200 rows or All (1000).');
      }
      if (hasOwn(widget,'sortDirection') && widget['sortDirection']!=='asc' && widget['sortDirection']!=='desc') {
        addIssue(issues, pointer(widgetPath,'sortDirection'), 'INVALID_VALUE','Choose asc or desc.');
      }
      if (hasOwn(widget, 'filterMappings')) {
        const mappings = widget['filterMappings'];
        const at = pointer(widgetPath, 'filterMappings');
        if (!Array.isArray(mappings) || mappings.length > 20) {
          addIssue(issues, at, 'INVALID_VALUE', 'Expected at most 20 mappings.');
        } else mappings.forEach((m, index) => {
          const path = pointer(at, index);
          if (!isPlainRecord(m)) {
            addIssue(issues, path, 'INVALID_TYPE', 'Expected a filter mapping.');
            return;
          }
          checkKnownKeys(m, new Set(['filterKey', 'field', 'op', 'target', 'filterField']), path, issues);
          checkNonEmptyString(m['field'], pointer(path, 'field'), issues);
          const key = m['filterKey'];
          if (typeof key !== 'string' || !filterTypes.has(key)) {
            addIssue(issues, path, 'UNKNOWN_REFERENCE', 'Choose an existing filter.');
          } else if (filterTypes.get(key) === 'date-range'
            ? m['filterField'] !== 'startDate' && m['filterField'] !== 'endDate'
            : hasOwn(m, 'filterField')) {
            addIssue(issues, path, 'INVALID_VALUE', 'Only date ranges require a bound.');
          }
          if (!['field', 'query'].some(t => t === m['target']) ||
              !['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'contains'].some(op => op === m['op']) ||
              (m['target'] === 'query' && m['op'] !== 'eq')) {
            addIssue(issues, path, 'INVALID_VALUE', 'Invalid filter target or operator.');
          }
        });
      }
      const selection = widget['selection'];
      if (isPlainRecord(selection) && typeof selection['filterKey'] === 'string') {
        const filterKey = selection['filterKey'];
        if (!filterTypes.has(filterKey)) {
          addIssue(
            issues,
            pointer(widgetPath, 'selection', 'filterKey'),
            'UNKNOWN_REFERENCE',
            `Selection refers to undeclared filter "${filterKey}".`,
          );
        }
        if (
          typeof selection['labelField'] === 'string' &&
          typeof widget['type'] === 'string' &&
          CATEGORY_VALUE_BINDING_TYPES.has(widget['type']) &&
          isPlainRecord(widget['binding']) &&
          typeof widget['binding']['labels'] === 'string'
        ) {
          const expectedLabel = widget['binding']['labels'].split('.').pop();
          if (expectedLabel !== selection['labelField']) {
            addIssue(
              issues,
              pointer(widgetPath, 'selection', 'labelField'),
              'INVALID_VALUE',
              'selection.labelField must match the final segment of binding.labels.',
            );
          }
        }
      }
    });
  }

  const sourceIds = new Set<string>();
  if (Array.isArray(root['dataSources'])) {
    root['dataSources'].forEach((source, index) => {
      if (!isPlainRecord(source)) {
        return;
      }
      const sourcePath = pointer('/dataSources', index);
      if (typeof source['id'] === 'string') {
        if (sourceIds.has(source['id'])) {
          addIssue(issues, pointer(sourcePath, 'id'), 'DUPLICATE_ID', `Duplicate source id "${source['id']}".`);
        } else {
          sourceIds.add(source['id']);
        }
      }

      const request = isPlainRecord(source['request']) ? source['request'] : null;
      const method = request && typeof request['method'] === 'string' ? request['method'] : '';
      const bodyIsObject = request !== null && isPlainRecord(request['body']);

      if (Array.isArray(source['filterBindings'])) {
        const queryParams = new Set<string>();
        const bodyPaths: Array<{ path: string; segments: string[] }> = [];
        source['filterBindings'].forEach((binding, bindingIndex) => {
          if (!isPlainRecord(binding)) {
            return;
          }
          const bindingPath = pointer(sourcePath, 'filterBindings', bindingIndex);
          if (typeof binding['filterKey'] === 'string' && !filterTypes.has(binding['filterKey'])) {
            addIssue(
              issues,
              pointer(bindingPath, 'filterKey'),
              'UNKNOWN_REFERENCE',
              `Filter binding refers to undeclared filter "${binding['filterKey']}".`,
            );
          }
          if (hasOwn(binding, 'filterField') && filterTypes.get(String(binding['filterKey'])) !== 'date-range') {
            addIssue(
              issues,
              pointer(bindingPath, 'filterField'),
              'INVALID_VALUE',
              'filterField is only valid for date-range filters.',
            );
          }
          if (binding['target'] === 'body') {
            if (method !== 'POST' || !bodyIsObject) {
              addIssue(
                issues,
                pointer(bindingPath, 'target'),
                'INVALID_VALUE',
                'target "body" requires a POST source with an object body.',
              );
            }
            if (typeof binding['paramName'] === 'string') {
              const segments = segmentsOf(binding['paramName']);
              for (const existing of bodyPaths) {
                if (pathsConflict(existing.path, binding['paramName'])) {
                  addIssue(
                    issues,
                    pointer(bindingPath, 'paramName'),
                    'PATH_COLLISION',
                    `Body binding path "${binding['paramName']}" conflicts with "${existing.path}".`,
                  );
                  break;
                }
              }
              bodyPaths.push({ path: binding['paramName'], segments });
            }
          } else if (typeof binding['paramName'] === 'string') {
            if (queryParams.has(binding['paramName'])) {
              addIssue(
                issues,
                pointer(bindingPath, 'paramName'),
                'DUPLICATE_KEY',
                `Duplicate query parameter "${binding['paramName']}".`,
              );
            }
            queryParams.add(binding['paramName']);
          }
        });
      }
    });
  }

  if (Array.isArray(root['dataMappings'])) {
    const targetPaths: Array<{ path: string; segments: string[] }> = [];
    root['dataMappings'].forEach((mapping, index) => {
      if (!isPlainRecord(mapping)) {
        return;
      }
      const mappingPath = pointer('/dataMappings', index);
      if (typeof mapping['sourceId'] === 'string' && !sourceIds.has(mapping['sourceId'])) {
        addIssue(
          issues,
          pointer(mappingPath, 'sourceId'),
          'UNKNOWN_REFERENCE',
          `Data mapping refers to undeclared source "${mapping['sourceId']}".`,
        );
      }
      if (typeof mapping['targetPath'] === 'string') {
        for (const existing of targetPaths) {
          if (pathsConflict(existing.path, mapping['targetPath'])) {
            addIssue(
              issues,
              pointer(mappingPath, 'targetPath'),
              'PATH_COLLISION',
              `Mapping targetPath "${mapping['targetPath']}" conflicts with "${existing.path}".`,
            );
            break;
          }
        }
        targetPaths.push({ path: mapping['targetPath'], segments: segmentsOf(mapping['targetPath']) });
      }
    });
  }
}

function validateConfig(
  value: unknown,
  issues: DashboardConfigValidationIssue[],
  unknownRoot?: UnknownProperty[],
  unknownWidgets?: Map<number, UnknownProperty[]>,
): void {
  if (!isPlainRecord(value)) {
    addIssue(issues, '', 'INVALID_TYPE', 'DashboardConfig must be a plain object.');
    return;
  }

  if (hasOwn(value, 'schemaVersion') && value['schemaVersion'] !== DASHBOARD_CONFIG_SCHEMA_VERSION) {
    addIssue(
      issues,
      '/schemaVersion',
      'UNSUPPORTED_SCHEMA_VERSION',
      `Unsupported schemaVersion; only version ${DASHBOARD_CONFIG_SCHEMA_VERSION} (or omission) is supported.`,
    );
  }
  checkKnownKeys(value, ROOT_KEYS, '', issues, unknownRoot);

  if (!hasOwn(value, 'title')) {
    addIssue(issues, '/title', 'REQUIRED', 'Missing required property "title".');
  } else {
    checkNonEmptyString(value['title'], '/title', issues);
  }
  if (hasOwn(value, 'collection') && (typeof value['collection'] !== 'string' || value['collection'].length > 120)) {
    addIssue(issues, '/collection', 'INVALID_VALUE', 'Expected a collection name up to 120 characters.');
  }
  if (hasOwn(value, 'description') && typeof value['description'] !== 'string') {
    addIssue(issues, '/description', 'INVALID_TYPE', 'Expected a description string.');
  }
  if (hasOwn(value, 'theme')) {
    validateTheme(value['theme'], '/theme', issues);
  }
  if (hasOwn(value, 'layout')) {
    validateLayout(value['layout'], '/layout', issues);
  }
  if (hasOwn(value, 'filters')) {
    const filters = value['filters'];
    if (!Array.isArray(filters)) {
      addIssue(issues, '/filters', 'INVALID_TYPE', 'Expected an array of filters.');
    } else {
      filters.forEach((filter, index) => validateFilter(filter, pointer('/filters', index), issues));
    }
  }
  if (!hasOwn(value, 'widgets')) {
    addIssue(issues, '/widgets', 'REQUIRED', 'Missing required property "widgets".');
  } else if (!Array.isArray(value['widgets'])) {
    addIssue(issues, '/widgets', 'INVALID_TYPE', 'Expected an array of widgets.');
  } else {
    value['widgets'].forEach((widget, index) => {
      const widgetPath = pointer('/widgets', index);
      let unknownForWidget: UnknownProperty[] | undefined;
      if (unknownWidgets) {
        unknownForWidget = unknownWidgets.get(index);
        if (!unknownForWidget) {
          unknownForWidget = [];
          unknownWidgets.set(index, unknownForWidget);
        }
      }
      validateWidget(widget, widgetPath, issues, unknownForWidget);
    });
  }
  if (hasOwn(value, 'dataSources')) {
    const sources = value['dataSources'];
    if (!Array.isArray(sources)) {
      addIssue(issues, '/dataSources', 'INVALID_TYPE', 'Expected an array of data sources.');
    } else {
      sources.forEach((source, index) => validateDataSource(source, pointer('/dataSources', index), issues));
    }
  }
  if (hasOwn(value, 'dataMappings')) {
    const mappings = value['dataMappings'];
    if (!Array.isArray(mappings)) {
      addIssue(issues, '/dataMappings', 'INVALID_TYPE', 'Expected an array of data mappings.');
    } else {
      mappings.forEach((mapping, index) => validateDataMapping(mapping, pointer('/dataMappings', index), issues));
    }
  }
  if (hasOwn(value, 'extensions')) {
    checkExtensionBag(value['extensions'], '/extensions', issues);
  }

  checkCrossFieldRules(value, issues);
}

function resultOf(issues: readonly DashboardConfigValidationIssue[]): DashboardConfigValidationResult {
  return { valid: issues.every((issue) => issue.severity !== 'error'), issues };
}

// Legacy lists use commas between colors, but rgb()/hsl() also contain commas.
function readPalette(widget: unknown, changed?: (key: string) => void): unknown {
  if (!isPlainRecord(widget)) return widget;
  let key: string;
  switch (widget['type']) {
    case 'bar-chart': case 'horizontal-bar-chart': key = 'barColors'; break;
    case 'line-chart': case 'area-chart': key = 'seriesColors'; break;
    case 'pie-chart': case 'doughnut-chart': key = 'sliceColors'; break;
    default: return widget;
  }
  const raw = widget[key];
  if (typeof raw !== 'string') return widget;
  const values: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i <= raw.length; i++) {
    if (raw[i] === '(') depth++;
    if (raw[i] === ')') depth--;
    if (i === raw.length || (raw[i] === ',' && !depth)) {
      const value = raw.slice(start, i).trim();
      if (value) values.push(value);
      start = i + 1;
    }
  }
  if (!values.length && !raw.includes(',')) return widget;
  if (key === 'barColors' && values.length === 1 && values[0] === raw.trim()) return widget;
  changed?.(key);
  return { ...widget, [key]: values };
}

export function normalizeChartPalette(widget: DashboardWidget): DashboardWidget {
  return readPalette(widget) as DashboardWidget;
}

/** Read-only validation of an untrusted DashboardConfig against the v1 contract. */
export function validateDashboardConfig(input: unknown): DashboardConfigValidationResult {
  const issues: DashboardConfigValidationIssue[] = [];
  validateConfig(input, issues);
  return resultOf(issues);
}

function cloneJsonValue(value: unknown): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number') {
    return value;
  }
  if (Array.isArray(value)) {
    const copy: unknown[] = [];
    value.forEach((item, index) => {
      Object.defineProperty(copy, index, {
        value: cloneJsonValue(item),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    });
    return copy;
  }
  const copy: Record<string, unknown> = {};
  for (const key of Object.getOwnPropertyNames(value as object)) {
    Object.defineProperty(copy, key, {
      value: cloneJsonValue((value as Record<string, unknown>)[key]),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return copy;
}

function defineProperty(obj: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(obj, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function isDottedNamespace(namespace: string): boolean {
  return (
    NON_EMPTY_TRIMMED.test(namespace) &&
    !UNSAFE_KEYS.has(namespace) &&
    namespace.split('.').every((segment) => /^[^\s.]+$/.test(segment) && !UNSAFE_KEYS.has(segment)) &&
    namespace.includes('.')
  );
}

function setBagEntry(
  root: Record<string, unknown>,
  namespace: string,
  key: string,
  value: unknown,
): { collisionPath: string | null } {
  const extensionsPath = '/extensions';
  let bag: Record<string, unknown>;
  if (!hasOwn(root, 'extensions')) {
    bag = {};
    defineProperty(root, 'extensions', bag);
  } else {
    bag = root['extensions'] as Record<string, unknown>;
  }

  let namespaceBag: Record<string, unknown>;
  if (!hasOwn(bag, namespace)) {
    namespaceBag = {};
    defineProperty(bag, namespace, namespaceBag);
  } else {
    const existing = bag[namespace];
    if (!isPlainRecord(existing)) {
      return { collisionPath: pointer(extensionsPath, namespace) };
    }
    namespaceBag = existing;
  }

  if (hasOwn(namespaceBag, key)) {
    return { collisionPath: pointer(extensionsPath, namespace, key) };
  }
  defineProperty(namespaceBag, key, cloneJsonValue(value));
  return { collisionPath: null };
}

export function migrateDashboardConfig(
  input: unknown,
  options?: DashboardConfigMigrationOptions,
): DashboardConfigMigrationResult {
  const appliedPolicy: DashboardConfigUnknownPropertyPolicy = options?.unknownProperties ?? 'diagnose';
  const changedPaths: string[] = [];
  if (isPlainRecord(input) && Array.isArray(input['widgets'])) {
    const widgets = input['widgets'].map((widget, index) =>
      readPalette(widget, key => changedPaths.push('/widgets/' + index + '/' + key)));
    if (changedPaths.length) input = { ...input, widgets };
  }
  const initialIssues: DashboardConfigValidationIssue[] = [];
  const unknownRoot: UnknownProperty[] = [];
  const unknownWidgets = new Map<number, UnknownProperty[]>();
  validateConfig(input, initialIssues, unknownRoot, unknownWidgets);

  const unknownEntries: UnknownProperty[] = [...unknownRoot];
  for (const widgetUnknowns of unknownWidgets.values()) {
    unknownEntries.push(...widgetUnknowns);
  }

  const nonUnknownErrors = initialIssues.filter(
    (issue) => issue.severity === 'error' && issue.code !== 'UNKNOWN_PROPERTY',
  );
  const nestedUnknownErrors = initialIssues.filter(
    (issue) =>
      issue.severity === 'error' &&
      issue.code === 'UNKNOWN_PROPERTY' &&
      !unknownEntries.some((entry) => entry.path === issue.path),
  );
  if (nonUnknownErrors.length > 0 || nestedUnknownErrors.length > 0) {
    return {
      config: null,
      issues: initialIssues,
      changedPaths: [],
      appliedPolicy,
      valid: false,
    };
  }

  const candidate = cloneJsonValue(input) as Record<string, unknown>;
  const policyIssues: DashboardConfigValidationIssue[] = [];
  let needsStamp = false;

  if (!hasOwn(candidate, 'schemaVersion')) {
    defineProperty(candidate, 'schemaVersion', DASHBOARD_CONFIG_SCHEMA_VERSION);
    needsStamp = true;
  }

  if (unknownEntries.length === 0) {
    const issues = validateDashboardConfig(candidate).issues;
    const valid = resultOf(issues).valid;
    if (valid && needsStamp) {
      changedPaths.push('/schemaVersion');
    }
    return {
      config: valid ? (candidate as unknown as DashboardConfig) : null,
      issues,
      changedPaths: valid ? changedPaths : [],
      appliedPolicy,
      valid,
    };
  }

  if (appliedPolicy === 'diagnose') {
    return {
      config: null,
      issues: initialIssues,
      changedPaths: [],
      appliedPolicy,
      valid: false,
    };
  }

  if (appliedPolicy === 'moveToExtensions') {
    const namespace = options?.unknownExtensionNamespace;
    if (namespace === undefined) {
      addIssue(
        policyIssues,
        '',
        'MISSING_OPTION',
        'unknownExtensionNamespace is required when unknownProperties is "moveToExtensions".',
      );
    } else if (typeof namespace !== 'string' || !isDottedNamespace(namespace)) {
      addIssue(
        policyIssues,
        '',
        'INVALID_OPTION',
        'unknownExtensionNamespace must be a non-empty, trimmed, dotted vendor namespace (e.g. "com.example.studio").',
      );
    }
    if (policyIssues.length > 0) {
      return {
        config: null,
        issues: [...initialIssues, ...policyIssues],
        changedPaths: [],
        appliedPolicy,
        valid: false,
      };
    }

    const targetNamespace = options!.unknownExtensionNamespace!;
    for (const entry of unknownEntries) {
      const widgetIndexMatch = /^\/widgets\/(\d+)\/([^/]+)$/.exec(entry.path);
      let owner: Record<string, unknown> = candidate;
      let extensionsPath = '/extensions';
      let collision: { collisionPath: string | null };

      if (widgetIndexMatch) {
        const widgets = candidate['widgets'] as unknown[];
        const widget = widgets[Number(widgetIndexMatch[1])] as Record<string, unknown>;
        owner = widget;
        extensionsPath = pointer('/widgets', Number(widgetIndexMatch[1]), 'extensions');
        collision = setBagEntry(owner, targetNamespace, entry.key, entry.value);
        if (collision.collisionPath) {
          collision = { collisionPath: collision.collisionPath.replace('/extensions', extensionsPath) };
        }
      } else {
        collision = setBagEntry(owner, targetNamespace, entry.key, entry.value);
      }

      if (collision.collisionPath) {
        const collisionPath = collision.collisionPath;
        addIssue(
          policyIssues,
          collisionPath,
          'EXTENSION_KEY_COLLISION',
          `Cannot move unknown property "${entry.key}"; destination "${collisionPath}" already exists or is not an object.`,
        );
      } else {
        const destination = pointer(extensionsPath, targetNamespace, entry.key);
        delete owner[entry.key];
        changedPaths.push(entry.path, destination);
        addIssue(
          policyIssues,
          entry.path,
          'UNKNOWN_PROPERTY_MOVED',
          `Moved unknown property to "${destination}" by explicit moveToExtensions policy.`,
          'info',
        );
      }
    }

    if (policyIssues.some((issue) => issue.severity === 'error')) {
      return {
        config: null,
        issues: [...initialIssues, ...policyIssues],
        changedPaths: [],
        appliedPolicy,
        valid: false,
      };
    }

    const finalIssues = validateDashboardConfig(candidate).issues;
    const errors = finalIssues.filter((issue) => issue.severity === 'error');
    if (errors.length > 0) {
      return {
        config: null,
        issues: [...finalIssues, ...policyIssues],
        changedPaths: [],
        appliedPolicy,
        valid: false,
      };
    }
    if (needsStamp) {
      changedPaths.push('/schemaVersion');
    }
    return {
      config: candidate as unknown as DashboardConfig,
      issues: [...finalIssues, ...policyIssues],
      changedPaths,
      appliedPolicy,
      valid: true,
    };
  }

  // Explicit 'strip' policy: only root/widget-level unknown keys are removed.
  for (const entry of unknownEntries) {
    const widgetIndexMatch = /^\/widgets\/(\d+)\/([^/]+)$/.exec(entry.path);
    const widgets = candidate['widgets'] as unknown[] | undefined;
    const owner: Record<string, unknown> =
      widgetIndexMatch && widgets
        ? (widgets[Number(widgetIndexMatch[1])] as Record<string, unknown>)
        : candidate;
    delete owner[entry.key];
    changedPaths.push(entry.path);
    addIssue(
      policyIssues,
      entry.path,
      'UNKNOWN_PROPERTY_STRIPPED',
      `Stripped unknown property by explicit strip policy.`,
      'info',
    );
  }

  const finalIssues = validateDashboardConfig(candidate).issues;
  const errors = finalIssues.filter((issue) => issue.severity === 'error');
  if (errors.length > 0) {
    return {
      config: null,
      issues: [...finalIssues, ...policyIssues],
      changedPaths: [],
      appliedPolicy,
      valid: false,
    };
  }
  if (needsStamp) {
    changedPaths.push('/schemaVersion');
  }
  return {
    config: candidate as unknown as DashboardConfig,
    issues: [...finalIssues, ...policyIssues],
    changedPaths,
    appliedPolicy,
    valid: true,
  };
}
