import type { DataTableColumn } from '../data-table/data-table';
import type { DashboardFilter } from '../dashboard-filters/dashboard-filters';

/** Contract version for DashboardConfig. Omission means version 1. */
export const DASHBOARD_CONFIG_SCHEMA_VERSION = 1 as const;
export type DashboardConfigSchemaVersion = typeof DASHBOARD_CONFIG_SCHEMA_VERSION;

/**
 * Documented v1 limits for a single `extensions` bag (root or widget level).
 * Depth 0 is the bag itself; every nested object or array adds one level.
 * Serialized size is the UTF-8 byte length of `JSON.stringify(bag)`.
 * These are contract constants; enforcement is provided by later validation layers.
 */
export const DASHBOARD_CONFIG_EXTENSION_MAX_DEPTH = 8 as const;
export const DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES = 65536 as const; // 64 KB

export type DashboardDataPath = string;

export type DashboardData = Record<string, unknown>;

export type DashboardJsonValue =
  | string
  | number
  | boolean
  | null
  | DashboardJsonValue[]
  | { [key: string]: DashboardJsonValue };

export type DashboardApiHttpMethod = 'GET' | 'POST';

export interface DashboardApiRequestConfig {
  url: string;
  method: DashboardApiHttpMethod;
  headers?: Record<string, string>;
  body?: DashboardJsonValue;
  responsePath?: DashboardDataPath;
}

export type DashboardFilterRequestTarget = 'query' | 'body';

export type DashboardFilterValueField = 'startDate' | 'endDate';

export interface DashboardFilterRequestBinding {
  /** Matches a filter key from DashboardConfig.filters (e.g. "district", "applicationDate"). */
  filterKey: string;
  /** Optional field for date-range values ("startDate" or "endDate"). */
  filterField?: DashboardFilterValueField;
  /** Whether to send this value in URL query parameters or inside a POST JSON body. */
  target: DashboardFilterRequestTarget;
  /**
   * Query parameter name (e.g. "district") when target is "query",
   * or safe dotted path inside the JSON body (e.g. "filters.district") when target is "body".
   */
  paramName: string;
}

export interface DashboardDataSourceConfig {
  /** Must be unique, non-empty, dot-free, and safe within the containing dashboard. */
  id: string;
  /** Single-request GET/POST config. Do not store auth tokens or secrets in saved config. */
  request: DashboardApiRequestConfig;
  /** Optional rules mapping runtime filter values into query parameters or POST body fields. */
  filterBindings?: DashboardFilterRequestBinding[];
}

export interface DashboardDataMapping {
  /** Target dotted path inside the normalized DashboardData object. */
  targetPath: DashboardDataPath;
  /** Matches a configured source id in DashboardConfig.dataSources. */
  sourceId: string;
  /**
   * Optional dotted path inside that source's extracted response object.
   * Supports object keys, numeric array indices, and simple array field projection.
   * Omit to copy the entire extracted source object.
   */
  sourcePath?: DashboardDataPath;
}

export type DashboardBreakpoint = 'small' | 'medium' | 'large';

export interface DashboardBreakpointLayout {
  minWidth: number;
  columns: number;
}

export interface DashboardResponsiveLayout {
  columns?: number;
  gap?: string;
  rowHeight?: number;
  padding?: number;
  rowSpacing?: number;
  breakpoints?: Partial<Record<DashboardBreakpoint, DashboardBreakpointLayout>>;
}

export type DashboardThemeMode = 'light' | 'dark';

export interface DashboardThemeColors {
  background?: string;
  surface?: string;
  text?: string;
  mutedText?: string;
  border?: string;
  primary?: string;
  error?: string;
}

export interface DashboardThemeConfig {
  mode?: DashboardThemeMode;
  colors?: DashboardThemeColors;
}

export interface DashboardGridPlacement {
  column?: number;
  row?: number;
  columnSpan?: number;
  rowSpan?: number;
}

export interface DashboardWidgetLayout extends DashboardGridPlacement {
  responsive?: Partial<Record<DashboardBreakpoint, DashboardGridPlacement>>;
}

export interface DashboardSelectionMapping {
  filterKey: string;
  valueField?: string;
  labelField?: string;
}

export const WIDGET_SIZE_LIMITS = {
  borderWidth: [0, 24],
  borderRadius: [0, 128],
  padding: [0, 128],
  fontSize: [8, 96],
  titleFontSize: [8, 96],
} as const;
export const DASHBOARD_SIZE_LIMITS = {
  rowHeight: [1, 1200],
  padding: [0, 256],
  rowSpacing: [0, 256],
} as const;
export const WIDGET_SHADOWS = ['none', 'small', 'medium', 'large'] as const;
export const WIDGET_COLOR_KEYS = ['backgroundColor', 'textColor', 'accentColor', 'borderColor'] as const;
const WIDGET_COLOR = /^(?:#[0-9a-fA-F]{3,4}|#[0-9a-fA-F]{6}|#[0-9a-fA-F]{8}|transparent|black|white|red|green|blue|gray|orange|purple|navy|teal)$/;

export function isWidgetColor(value: unknown): value is string {
  return typeof value === 'string' && WIDGET_COLOR.test(value);
}

export function isPixelSize(value: unknown, [min, max]: readonly [number, number]): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

/** Sizes are integer CSS pixels. Omit properties to inherit the SDK defaults. */
export interface DashboardWidgetStyle {
  backgroundColor?: string;
  textColor?: string;
  accentColor?: string;
  borderColor?: string;
  borderWidth?: number;
  borderRadius?: number;
  padding?: number;
  fontSize?: number;
  titleFontSize?: number;
  shadow?: (typeof WIDGET_SHADOWS)[number];
}

export interface DashboardFilterMapping {
  filterKey: string;
  field: string;
  target: 'field' | 'query';
  op: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains';
  filterField?: DashboardFilterValueField;
}

export interface DashboardWidgetConfigBase<TType extends string> {
  /** Must be unique within the containing dashboard. */
  id: string;
  type: TType;
  title?: string;
  visible?: boolean;
  layout?: DashboardWidgetLayout;
  style?: DashboardWidgetStyle;
  limit?: number;
  sortDirection?: 'asc' | 'desc';
  filterMappings?: DashboardFilterMapping[];
  /**
   * Optional namespaced, opaque extension data (e.g. `{ "com.example.studio": { ... } }`).
   * Ignored by the SDK renderer and data services; never used for authentication,
   * credentials, or API requests. Maximum nesting depth 8 and 64 KB serialized size per bag.
   */
  extensions?: Record<string, DashboardJsonValue>;
}

export interface DashboardStatisticCardWidget extends DashboardWidgetConfigBase<'statistic-card'> {
  title: string;
  binding: {
    sqlQuery?: string;
    value: DashboardDataPath;
  };
  subtitle?: string;
}

export interface DashboardCategoryValueBinding {
  sqlQuery?: string;
  labels: DashboardDataPath;
  values: DashboardDataPath;
}

export interface DashboardBarChartWidget extends DashboardWidgetConfigBase<'bar-chart'> {
  title: string;
  binding: DashboardCategoryValueBinding;
  barColors?: string | string[];
  selection?: DashboardSelectionMapping;
}

export interface DashboardHorizontalBarChartWidget
  extends DashboardWidgetConfigBase<'horizontal-bar-chart'> {
  title: string;
  binding: DashboardCategoryValueBinding;
  barColors?: string | string[];
  selection?: DashboardSelectionMapping;
}

export interface DashboardAreaChartWidget extends DashboardWidgetConfigBase<'area-chart'> {
  title: string;
  binding: DashboardCategoryValueBinding;
  seriesColors?: string[];
  lineColor?: string;
  fillColor?: string;
}

export interface DashboardLineChartWidget extends DashboardWidgetConfigBase<'line-chart'> {
  title: string;
  binding: DashboardCategoryValueBinding;
  seriesColors?: string[];
  lineColor?: string;
}

export interface DashboardPieChartWidget extends DashboardWidgetConfigBase<'pie-chart'> {
  title: string;
  binding: DashboardCategoryValueBinding;
  sliceColors?: string[];
}

export interface DashboardDoughnutChartWidget
  extends DashboardWidgetConfigBase<'doughnut-chart'> {
  title: string;
  binding: DashboardCategoryValueBinding;
  sliceColors?: string[];
}

export interface DashboardScatterPlotWidget extends DashboardWidgetConfigBase<'scatter-plot'> {
  title: string;
  binding: {
    sqlQuery?: string;
    datasets: DashboardDataPath;
  };
}

export interface DashboardRadarChartWidget extends DashboardWidgetConfigBase<'radar-chart'> {
  title: string;
  binding: {
    sqlQuery?: string;
    labels: DashboardDataPath;
    datasets: DashboardDataPath;
  };
}

export interface DashboardHeatmapWidget extends DashboardWidgetConfigBase<'heatmap'> {
  title: string;
  binding: {
    sqlQuery?: string;
    rows: DashboardDataPath;
    columns: DashboardDataPath;
    values: DashboardDataPath;
  };
  colors?: string[];
}

export interface DashboardTreemapWidget extends DashboardWidgetConfigBase<'treemap'> {
  title: string;
  binding: {
    sqlQuery?: string;
    data: DashboardDataPath;
  };
  groups: string[];
  valueKey: string;
  colors?: string[];
}

export interface DashboardDataTableWidget extends DashboardWidgetConfigBase<'data-table'> {
  binding: {
    sqlQuery?: string;
    rows: DashboardDataPath;
  };
  columns: DataTableColumn[];
  pageSize?: number;
  rowSelectionKey?: string | null;
  selection?: DashboardSelectionMapping;
}

export interface DashboardDistrictMapWidget extends DashboardWidgetConfigBase<'district-map'> {
  title: string;
  binding: {
    sqlQuery?: string;
    geoJson: DashboardDataPath;
    values: DashboardDataPath;
  };
  districtIdProperty?: string;
  districtNameProperty?: string;
  colors?: string[];
  noDataColor?: string;
  selection?: DashboardSelectionMapping;
}

export type DashboardWidgetType =
  | 'statistic-card'
  | 'bar-chart'
  | 'horizontal-bar-chart'
  | 'area-chart'
  | 'line-chart'
  | 'pie-chart'
  | 'doughnut-chart'
  | 'scatter-plot'
  | 'radar-chart'
  | 'heatmap'
  | 'treemap'
  | 'data-table'
  | 'district-map';

export type DashboardWidget =
  | DashboardStatisticCardWidget
  | DashboardBarChartWidget
  | DashboardHorizontalBarChartWidget
  | DashboardAreaChartWidget
  | DashboardLineChartWidget
  | DashboardPieChartWidget
  | DashboardDoughnutChartWidget
  | DashboardScatterPlotWidget
  | DashboardRadarChartWidget
  | DashboardHeatmapWidget
  | DashboardTreemapWidget
  | DashboardDataTableWidget
  | DashboardDistrictMapWidget;

export interface DashboardConfig {
  /** Version of the DashboardConfig contract; omission means version 1. */
  schemaVersion?: DashboardConfigSchemaVersion;
  title: string;
  description?: string;
  collection?: string;
  theme?: DashboardThemeConfig;
  layout?: DashboardResponsiveLayout;
  filters?: DashboardFilter[];
  widgets: DashboardWidget[];
  /** Optional named API sources for multi-source dashboards. */
  dataSources?: DashboardDataSourceConfig[];
  /** Optional safe field-path mappings that combine source responses into DashboardData. */
  dataMappings?: DashboardDataMapping[];
  /**
   * Optional namespaced, opaque extension data (e.g. `{ "com.example.studio": { ... } }`).
   * Ignored by the SDK renderer and data services; never used for authentication,
   * credentials, or API requests. Maximum nesting depth 8 and 64 KB serialized size per bag.
   */
  extensions?: Record<string, DashboardJsonValue>;
}
