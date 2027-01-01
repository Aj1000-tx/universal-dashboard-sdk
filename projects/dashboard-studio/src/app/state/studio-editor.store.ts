import { arrange } from '../features/canvas/canvas-grid';
import { Injectable, computed, signal } from '@angular/core';
import {
  dashboardDefaults, validateDashboardConfig, normalizeChartPalette,
  DASHBOARD_CONFIG_SCHEMA_VERSION,
  DASHBOARD_SIZE_LIMITS, isPixelSize, type DashboardWidgetStyle,
  type DashboardBreakpoint,
  type DashboardBreakpointLayout,
  type DashboardConfig,
  type DashboardFilterValues,
  type DashboardGridPlacement,
  type DashboardResponsiveLayout,
  type DashboardThemeColors,
  type DashboardThemeConfig,
  type DashboardThemeMode,
  type DashboardWidget,
  type DashboardWidgetLayout,
  type DashboardWidgetType,
} from 'dashboard-sdk';

export interface CanvasEdit {
  neighbors?: readonly { id: string; placement: Required<DashboardGridPlacement> }[];
  source: DashboardConfig;
  target: WidgetLayoutTarget;
  placement: Required<DashboardGridPlacement>;
  item: { id: string } | { type: DashboardWidgetType };
}

export function canvasLayout(config: DashboardConfig, target: WidgetLayoutTarget): DashboardResponsiveLayout {
  const layout = config.layout;
  const columns = target === 'base' ? undefined : layout?.breakpoints?.[target]?.columns;
  return {
    ...layout,
    ...(!columns && !layout?.columns ? { columns: 12 } : {}),
    rowHeight: layout?.rowHeight ?? 68,
  };
}

export type StudioPreviewBreakpoint = 'auto' | DashboardBreakpoint;
export type WidgetLayoutTarget = 'base' | DashboardBreakpoint;

export const THEME_COLOR_KEYS = [
  'background',
  'surface',
  'text',
  'mutedText',
  'border',
  'primary',
  'error',
] as const satisfies readonly (keyof DashboardThemeColors)[];

export type ThemeColorKey = (typeof THEME_COLOR_KEYS)[number];

export const BREAKPOINT_KEYS = ['small', 'medium', 'large'] as const satisfies readonly DashboardBreakpoint[];

export interface DashboardLayoutPatch {
  readonly rowHeight?: number | null;
  readonly rowSpacing?: number | null;
  readonly padding?: number | null;
  readonly columns?: number | null;
  readonly gap?: string | null;
  readonly breakpoints?: Partial<Record<DashboardBreakpoint, DashboardBreakpointLayout | null>>;
}

export interface WidgetLayoutPatch {
  readonly column?: number | null;
  readonly row?: number | null;
  readonly columnSpan?: number | null;
  readonly rowSpan?: number | null;
}

export interface WidgetColorPatch {
  readonly barColors?: string | string[] | null;
  readonly seriesColors?: string[] | null;
  readonly lineColor?: string | null;
  readonly fillColor?: string | null;
  readonly sliceColors?: string[] | null;
  readonly colors?: string[] | null;
  readonly noDataColor?: string | null;
}

interface EditorSnapshot {
  readonly config: DashboardConfig;
  readonly selectedWidgetId: string | null;
}

export interface WidgetPaletteItem {
  readonly type: DashboardWidgetType;
  readonly label: string;
  readonly description: string;
}

export const SUPPORTED_WIDGET_TYPES: readonly DashboardWidgetType[] = [
  'statistic-card',
  'bar-chart',
  'horizontal-bar-chart',
  'line-chart',
  'area-chart',
  'pie-chart',
  'doughnut-chart',
  'data-table',
  'scatter-plot',
  'radar-chart',
  'heatmap',
  'treemap',
  'district-map',
] as const;

export const WIDGET_PALETTE_ITEMS: readonly WidgetPaletteItem[] = [
  { type: 'statistic-card', label: 'Statistic card', description: 'Single KPI value' },
  { type: 'bar-chart', label: 'Bar chart', description: 'Category values as bars' },
  { type: 'horizontal-bar-chart', label: 'Horizontal bar chart', description: 'Horizontal category bars' },
  { type: 'line-chart', label: 'Line chart', description: 'Trend over labels' },
  { type: 'area-chart', label: 'Area chart', description: 'Trend with filled area' },
  { type: 'pie-chart', label: 'Pie chart', description: 'Part-to-whole values' },
  { type: 'doughnut-chart', label: 'Doughnut chart', description: 'Part-to-whole ring' },
  { type: 'data-table', label: 'Data table', description: 'Tabular rows and columns' },
  { type: 'scatter-plot', label: 'Scatter plot', description: 'X/Y point datasets' },
  { type: 'radar-chart', label: 'Radar chart', description: 'Multi-axis comparison' },
  { type: 'heatmap', label: 'Heatmap', description: 'Matrix values by row/column' },
  { type: 'treemap', label: 'Treemap', description: 'Hierarchical values' },
  { type: 'district-map', label: 'District map', description: 'GeoJSON district values' },
];

const HISTORY_LIMIT = 50;

function cloneConfig(config: DashboardConfig): DashboardConfig {
  return structuredClone(config);
}

function createId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}`;
}

function uniqueId(type: DashboardWidgetType, existing: ReadonlySet<string>): string {
  const prefix = type;
  let id = createId(prefix);
  while (existing.has(id)) {
    id = createId(prefix);
  }
  return id;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isBreakpoint(value: string): value is DashboardBreakpoint {
  return (BREAKPOINT_KEYS as readonly string[]).includes(value);
}

function isThemeColorKey(value: string): value is ThemeColorKey {
  return (THEME_COLOR_KEYS as readonly string[]).includes(value);
}

function configsEqual(left: DashboardConfig, right: DashboardConfig): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function compactTheme(theme: DashboardThemeConfig | undefined): DashboardThemeConfig | undefined {
  if (!theme) return undefined;
  const result: DashboardThemeConfig = {};
  if (theme.mode !== undefined) result.mode = theme.mode;
  if (theme.colors && Object.keys(theme.colors).length > 0) {
    result.colors = { ...theme.colors };
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function compactWidgetLayout(layout: DashboardWidgetLayout | undefined): DashboardWidgetLayout | undefined {
  if (!layout) return undefined;
  const result: DashboardWidgetLayout = {};
  for (const key of ['column', 'row', 'columnSpan', 'rowSpan'] as const) {
    if (layout[key] !== undefined) result[key] = layout[key];
  }
  if (layout.responsive && Object.keys(layout.responsive).length > 0) {
    result.responsive = { ...layout.responsive };
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function nonEmptyColor(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

function validColorArray(value: string[] | null): boolean {
  return Array.isArray(value) && value.length > 0 && value.every((color) => nonEmptyColor(color));
}

function validBarColors(value: string | string[] | null): boolean {
  return value === null || (typeof value === 'string' ? nonEmptyColor(value) : validColorArray(value));
}

function validLayoutPatchValue(value: number | null | undefined): boolean {
  return value === undefined || value === null || isPositiveInteger(value);
}

function applyWidgetColors(widget: DashboardWidget, patch: WidgetColorPatch): DashboardWidget | null {
  if (widget.type === 'line-chart' || widget.type === 'area-chart') {
    if (patch.seriesColors !== undefined) {
      const next = {...widget};
      if (patch.seriesColors === null) delete next.seriesColors;
      else if (validColorArray(patch.seriesColors)) next.seriesColors = patch.seriesColors;
      else return null;
      return next;
    }
    if (patch.lineColor !== undefined) {
      widget = {...widget};
      delete widget.seriesColors;
    }
  }
  switch (widget.type) {
    case 'bar-chart':
    case 'horizontal-bar-chart': {
      if (patch.barColors === undefined) return null;
      const next = { ...widget };
      if (patch.barColors === null) delete next.barColors;
      else next.barColors = typeof patch.barColors === 'string'
        ? patch.barColors.trim()
        : patch.barColors.map((color) => color.trim());
      return next;
    }
    case 'line-chart': {
      if (patch.lineColor === undefined) return null;
      const next = { ...widget };
      if (patch.lineColor === null) delete next.lineColor;
      else next.lineColor = patch.lineColor.trim();
      return next;
    }
    case 'area-chart': {
      if (patch.lineColor === undefined && patch.fillColor === undefined) return null;
      const next = { ...widget };
      if (patch.lineColor !== undefined) {
        if (patch.lineColor === null) delete next.lineColor;
        else next.lineColor = patch.lineColor.trim();
      }
      if (patch.fillColor !== undefined) {
        if (patch.fillColor === null) delete next.fillColor;
        else next.fillColor = patch.fillColor.trim();
      }
      return next;
    }
    case 'pie-chart':
    case 'doughnut-chart': {
      if (patch.sliceColors === undefined) return null;
      const next = { ...widget };
      if (patch.sliceColors === null) delete next.sliceColors;
      else next.sliceColors = patch.sliceColors.map((color) => color.trim());
      return next;
    }
    case 'heatmap':
    case 'treemap': {
      if (patch.colors === undefined) return null;
      const next = { ...widget };
      if (patch.colors === null) delete next.colors;
      else next.colors = patch.colors.map((color) => color.trim());
      return next;
    }
    case 'district-map': {
      if (patch.colors === undefined && patch.noDataColor === undefined) return null;
      const next = { ...widget };
      if (patch.colors !== undefined) {
        if (patch.colors === null) delete next.colors;
        else next.colors = patch.colors.map((color) => color.trim());
      }
      if (patch.noDataColor !== undefined) {
        if (patch.noDataColor === null) delete next.noDataColor;
        else next.noDataColor = patch.noDataColor.trim();
      }
      return next;
    }
    default:
      return null;
  }
}

function createDefaultWidget(type: DashboardWidgetType, id: string): DashboardWidget {
  switch (type) {
    case 'statistic-card':
      return { id, type, title: 'New statistic', binding: { value: 'summary.value' } };
    case 'bar-chart':
      return {
        id,
        type,
        title: 'New bar chart',
        binding: { labels: 'categories.labels', values: 'categories.values' },
      };
    case 'horizontal-bar-chart':
      return {
        id,
        type,
        title: 'New horizontal bar chart',
        binding: { labels: 'categories.labels', values: 'categories.values' },
      };
    case 'line-chart':
      return {
        id,
        type,
        title: 'New line chart',
        binding: { labels: 'series.labels', values: 'series.values' },
      };
    case 'area-chart':
      return {
        id,
        type,
        title: 'New area chart',
        binding: { labels: 'series.labels', values: 'series.values' },
      };
    case 'pie-chart':
      return {
        id,
        type,
        title: 'New pie chart',
        binding: { labels: 'breakdown.labels', values: 'breakdown.values' },
      };
    case 'doughnut-chart':
      return {
        id,
        type,
        title: 'New doughnut chart',
        binding: { labels: 'breakdown.labels', values: 'breakdown.values' },
      };
    case 'data-table':
      return {
        id,
        type,
        title: 'New data table',
        binding: { rows: 'rows' },
        columns: [
          { key: 'name', label: 'Name' },
          { key: 'value', label: 'Value' },
        ],
      };
    case 'scatter-plot':
      return {
        id,
        type,
        title: 'New scatter plot',
        binding: { datasets: 'scatter.datasets' },
      };
    case 'radar-chart':
      return {
        id,
        type,
        title: 'New radar chart',
        binding: { labels: 'radar.labels', datasets: 'radar.datasets' },
      };
    case 'heatmap':
      return {
        id,
        type,
        title: 'New heatmap',
        binding: { rows: 'heatmap.rows', columns: 'heatmap.columns', values: 'heatmap.values' },
      };
    case 'treemap':
      return {
        id,
        type,
        title: 'New treemap',
        binding: { data: 'treemap.items' },
        groups: ['group'],
        valueKey: 'value',
      };
    case 'district-map':
      return {
        id,
        type,
        title: 'New district map',
        binding: { geoJson: 'districtMap.geoJson', values: 'districtMap.values' },
      };
    default: {
      const exhaustive: never = type;
      return exhaustive;
    }
  }
}

export function createDefaultDashboardConfig(): DashboardConfig {
  return {
    schemaVersion: DASHBOARD_CONFIG_SCHEMA_VERSION,
    title: 'Untitled dashboard',
    description: '',
    widgets: [],
  };
}

export interface DashboardRecord {
  id: string;
  name: string;
  description: string | null;
  config: DashboardConfig;
  is_published: boolean;
  published_at: string | null;
  updated_at: string;
}

@Injectable({ providedIn: 'root' })
export class StudioEditorStore {
  private readonly past = signal<EditorSnapshot[]>([]);
  private readonly future = signal<EditorSnapshot[]>([]);

  readonly config = signal<DashboardConfig>(createDefaultDashboardConfig());
  readonly selectedWidgetId = signal<string | null>(null);
  readonly activeDashboardId = signal<string | null>(null);
  readonly activeDashboardName = signal('');
  readonly activeDescription = signal('');
  readonly isPublished = signal(false);
  readonly loadRevision = signal(0);
  private readonly savedConfig = signal(JSON.stringify(this.config()));
  readonly hasUnsavedChanges = computed(() => JSON.stringify(this.config()) !== this.savedConfig());
  readonly dirty = this.hasUnsavedChanges;

  detachSaved() {
    this.activeDashboardId.set(null);
    this.activeDashboardName.set('');
    this.isPublished.set(false);
    this.savedConfig.set('');
    this.activeDescription.set('');
  }

  markSaved(record: DashboardRecord): void {
    this.activeDashboardId.set(record.id);
    this.activeDashboardName.set(record.name);
    this.activeDescription.set(record.description ?? '');
    this.isPublished.set(record.is_published);
    this.savedConfig.set(JSON.stringify(record.config));
  }

  loadDashboard(record: DashboardRecord): void {
    const config = cloneConfig(record.config);
    config.widgets = config.widgets.map(normalizeChartPalette);
    this.config.set(config);
    this.past.set([]);
    this.future.set([]);
    this.selectedWidgetId.set(config.widgets[0]?.id ?? null);
    this.previewFilterValues.set(dashboardDefaults(config.filters ?? []));
    this.previewBreakpoint.set('auto');
    this.markSaved({ ...record, config });
    this.loadRevision.update(n => n + 1);
  }
  readonly previewFilterValues = signal<DashboardFilterValues>({});
  /** Studio-only preview width selection; never serialized into DashboardConfig. */
  readonly previewBreakpoint = signal<StudioPreviewBreakpoint>('auto');

  readonly widgets = computed(() => this.config().widgets);
  readonly selectedWidget = computed<DashboardWidget | null>(() => {
    const id = this.selectedWidgetId();
    if (!id) return null;
    return this.config().widgets.find((widget) => widget.id === id) ?? null;
  });
  readonly selectedIndex = computed(() => {
    const id = this.selectedWidgetId();
    if (!id) return -1;
    return this.config().widgets.findIndex((widget) => widget.id === id);
  });
  readonly canUndo = computed(() => this.past().length > 0);
  readonly canRedo = computed(() => this.future().length > 0);

  newDashboard(): void {
    this.past.set([]);
    this.future.set([]);
    this.config.set(createDefaultDashboardConfig());
    this.selectedWidgetId.set(null);
    this.previewFilterValues.set({});
    this.activeDashboardId.set(null);
    this.activeDashboardName.set('');
    this.activeDescription.set('');
    this.isPublished.set(false);
    this.savedConfig.set(JSON.stringify(this.config()));
  }

  configureFilters(next: DashboardConfig): boolean {
    if (!validateDashboardConfig(next).valid) return false;
    this.commitIfChanged(() => next, this.selectedWidgetId());
    this.previewFilterValues.set(dashboardDefaults(next.filters ?? []));
    return true;
  }

  private restoreFilters(next: DashboardConfig): void {
    if (JSON.stringify(next.filters) !== JSON.stringify(this.config().filters)) {
      this.previewFilterValues.set(dashboardDefaults(next.filters ?? []));
    }
  }

  setPreviewFilterValues(values: DashboardFilterValues): void {
    this.previewFilterValues.set(values);
  }

  setPreviewBreakpoint(breakpoint: StudioPreviewBreakpoint): void {
    if (breakpoint !== 'auto' && !isBreakpoint(breakpoint)) return;
    this.previewBreakpoint.set(breakpoint);
  }

  applyImportedConfig(config: DashboardConfig): void {
    // Import is an explicit user action: record one undo step and clear redo.
    const next: DashboardConfig = { ...cloneConfig(config), schemaVersion: DASHBOARD_CONFIG_SCHEMA_VERSION };
    next.widgets = next.widgets.map(normalizeChartPalette);
    this.commit(() => next, next.widgets[0]?.id ?? null);
    this.previewFilterValues.set(dashboardDefaults(next.filters ?? []));
  }

  selectWidget(id: string | null): void {
    if (id === null) {
      this.selectedWidgetId.set(null);
      return;
    }
    const exists = this.config().widgets.some((widget) => widget.id === id);
    if (exists) {
      this.selectedWidgetId.set(id);
    }
  }

  selectWidgetByIndex(index: number): boolean {
    const widget = this.config().widgets[index];
    if (!widget) return false;
    this.selectedWidgetId.set(widget.id);
    return true;
  }

  addQuestionWidget(widget: DashboardWidget): void {
    const id = uniqueId(widget.type, new Set(this.widgets().map(item => item.id)));
    this.append({ ...widget, id });
  }

  private append(widget: DashboardWidget): DashboardWidget {
    const source = this.config();
    const layout = canvasLayout(source, 'base');
    // The contract uses one-based tracks. An explicit row ends just before row + span.
    const nextRow = (target?: DashboardBreakpoint) => source.widgets.reduce((bottom, w) => {
      const p = { ...w.layout, ...(target ? w.layout?.responsive?.[target] : {}) };
      return Math.max(bottom, (p.row ?? bottom) + (p.rowSpan ?? 1));
    }, 1);
    const row = nextRow();
    const responsive: DashboardWidgetLayout['responsive'] = {};
    for (const key of BREAKPOINT_KEYS) {
      const bp = layout.breakpoints?.[key];
      if (bp && (nextRow(key) !== row || bp.columns < 6)) {
        responsive[key] = {column:1, row:nextRow(key), columnSpan:Math.min(bp.columns,6), rowSpan:4};
      }
    }
    const next = { ...widget, layout: {
      column: 1, row, columnSpan: Math.min(layout.columns ?? 12, 6), rowSpan: 4,
      ...(Object.keys(responsive).length ? {responsive} : {}),
    }};
    this.commit(() => ({ ...source, layout, widgets: [...source.widgets, next] }), next.id);
    return next;
  }

  addWidget(type: DashboardWidgetType): DashboardWidget | null {
    if (!SUPPORTED_WIDGET_TYPES.includes(type)) return null;
    return this.append(createDefaultWidget(type, uniqueId(type, new Set(this.widgets().map(w => w.id)))));
  }

  resizePreset(id: string, target: WidgetLayoutTarget, width: number, height: number): boolean {
    const source = this.config();
    const layout = canvasLayout(source, target);
    const columns = (target === 'base' ? undefined : layout.breakpoints?.[target]?.columns) ?? layout.columns ?? 12;
    let bottom = 1;
    const occupied = source.widgets.filter(w => w.visible !== false).map(w => {
      const p = { ...w.layout, ...(target === 'base' ? {} : w.layout?.responsive?.[target]) };
      const columnSpan = Math.min(p.columnSpan ?? 1, columns);
      const placement = { column:Math.min(p.column ?? 1, columns - columnSpan + 1),
        row:p.row ?? bottom, columnSpan, rowSpan:p.rowSpan ?? 1 };
      bottom = Math.max(bottom, placement.row + placement.rowSpan);
      return { id:w.id, placement };
    });
    const current = occupied.find(w => w.id === id)?.placement;
    if (!current) return false;
    const columnSpan = Math.min(width, columns);
    const placement = { ...current, column:Math.min(current.column,columns-columnSpan+1), columnSpan, rowSpan:height };
    return this.applyCanvasEdit({ source, target, placement, item:{id},
      neighbors:arrange({occupied}, id, placement, false) });
  }

  setCollection(value: string) {
    this.commitIfChanged(current => {
      const next = { ...current };
      if (value.trim()) next.collection = value.trim();
      else delete next.collection;
      return next;
    }, this.selectedWidgetId());
  }

  bindResult(id: string, result: DashboardWidget, sqlQuery?: string) {
    const current = this.config();
    const widgets = current.widgets.map(w => {
      if (w.id !== id || w.type !== result.type) return w;
      const binding = { ...result.binding, ...(sqlQuery ? {sqlQuery} : {}) };
      return { ...w, ...result, id, binding } as DashboardWidget;
    });
    return this.commitIfChanged(() => ({ ...current, widgets }), id);
  }

  removeWidget(id: string): boolean {
    const current = this.config();
    const index = current.widgets.findIndex((widget) => widget.id === id);
    if (index < 0) return false;
    const nextWidgets = current.widgets.filter((widget) => widget.id !== id);
    const nextSelected =
      this.selectedWidgetId() !== id
        ? this.selectedWidgetId()
        : (nextWidgets[index]?.id ?? nextWidgets[index - 1]?.id ?? null);
    this.commit(() => ({ ...current, widgets: nextWidgets }), nextSelected);
    return true;
  }

  applyCanvasEdit({ source, target, placement, item, neighbors = [] }: CanvasEdit): boolean {
    if (source !== this.config()) return false;
    const layout = canvasLayout(source, target);
    const breakpoint = target === 'base' ? undefined : layout.breakpoints?.[target];
    const columns = breakpoint?.columns ?? layout.columns;
    const { column, row, columnSpan, rowSpan } = placement;
    if (!columns || (target !== 'base' && !breakpoint) ||
        ![column, row, columnSpan, rowSpan].every(n => Number.isSafeInteger(n) && n > 0) ||
        column + columnSpan - 1 > columns || !Number.isSafeInteger(row + rowSpan)) return false;

    const widgets = [...source.widgets];
    let index: number;
    if ('type' in item) {
      if (!SUPPORTED_WIDGET_TYPES.includes(item.type)) return false;
      index = widgets.length;
      widgets.push(createDefaultWidget(item.type, uniqueId(item.type, new Set(widgets.map(w => w.id)))));
    } else {
      index = widgets.findIndex(w => w.id === item.id && w.visible !== false);
      if (index < 0) return false;
    }
    const widget = widgets[index];
    const changes = new Map(neighbors.map(n => [n.id, n.placement]));
    changes.set(widget.id, placement);
    for (const [id, area] of changes) {
      const i = widgets.findIndex(w => w.id === id);
      if (i < 0 || !Object.values(area).every(n => Number.isSafeInteger(n) && n > 0) ||
          area.column + area.columnSpan - 1 > columns) return false;
      const next = { ...widgets[i].layout };
      if (target === 'base') Object.assign(next, area);
      else next.responsive = { ...next.responsive, [target]: { ...area } };
      widgets[i] = { ...widgets[i], layout: next };
    }
    return this.commitIfChanged(() => ({ ...source, layout, widgets }), widget.id);
  }

  duplicateWidget(id: string): DashboardWidget | null {
    const current = this.config();
    const index = current.widgets.findIndex((widget) => widget.id === id);
    if (index < 0) return null;
    const source = current.widgets[index];
    const existing = new Set(current.widgets.map((widget) => widget.id));
    const copy: DashboardWidget = { ...cloneConfig({ ...current, widgets: [source] }).widgets[0], id: uniqueId(source.type, existing) };
    // Let grid auto-placement find space for a copy, retaining its spans and styling.
    if (copy.layout) {
      for (const placement of [copy.layout, ...Object.values(copy.layout.responsive ?? {})]) {
        if (placement) {
          delete placement.column;
          delete placement.row;
        }
      }
    }
    const nextWidgets = [...current.widgets.slice(0, index + 1), copy, ...current.widgets.slice(index + 1)];
    this.commit(() => ({ ...current, widgets: nextWidgets }), copy.id);
    return copy;
  }

  moveWidgetUp(id: string): boolean {
    return this.moveWidget(id, -1);
  }

  moveWidgetDown(id: string): boolean {
    return this.moveWidget(id, 1);
  }

  moveWidget(id: string, direction: -1 | 1): boolean {
    const current = this.config();
    const index = current.widgets.findIndex((widget) => widget.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= current.widgets.length) return false;
    const nextWidgets = current.widgets.slice();
    const [item] = nextWidgets.splice(index, 1);
    nextWidgets.splice(target, 0, item);
    this.commit(() => ({ ...current, widgets: nextWidgets }), id);
    return true;
  }

  updateSelectedWidget(changes: { id?: string; title?: string; visible?: boolean }): boolean {
    const selectedId = this.selectedWidgetId();
    if (!selectedId) return false;
    return this.updateWidget(selectedId, changes);
  }

  updateWidget(widgetId: string, changes: { id?: string; title?: string; visible?: boolean }): boolean {
    const current = this.config();
    const index = current.widgets.findIndex((widget) => widget.id === widgetId);
    if (index < 0) return false;
    const existing = current.widgets[index];

    const nextId = changes.id !== undefined ? changes.id.trim() : existing.id;
    if (!nextId) return false;
    if (nextId !== existing.id && current.widgets.some((widget) => widget.id === nextId)) {
      return false;
    }

    const nextTitle = changes.title !== undefined ? changes.title : existing.title;
    const nextVisible = changes.visible !== undefined ? changes.visible : existing.visible;

    const idChanged = nextId !== existing.id;
    const titleChanged = nextTitle !== existing.title;
    const visibleChanged = nextVisible !== existing.visible;
    if (!idChanged && !titleChanged && !visibleChanged) {
      return false;
    }

    const nextWidget: DashboardWidget = { ...existing, id: nextId } as DashboardWidget;
    if (changes.title !== undefined) {
      (nextWidget as { title?: string }).title = nextTitle;
    }
    if (changes.visible !== undefined) {
      (nextWidget as { visible?: boolean }).visible = nextVisible;
    }

    const nextWidgets = current.widgets.slice();
    nextWidgets[index] = nextWidget;
    const nextSelected = this.selectedWidgetId() === widgetId ? nextId : this.selectedWidgetId();
    this.commit(() => ({ ...current, widgets: nextWidgets }), nextSelected);
    return true;
  }

  updateDashboardTitle(title: string): boolean {
    const next = title;
    if (next === this.config().title) return false;
    const current = this.config();
    this.commit(() => ({ ...current, title: next }), this.selectedWidgetId());
    return true;
  }

  setThemeMode(mode: DashboardThemeMode): boolean {
    if (mode !== 'light' && mode !== 'dark') return false;
    if (this.config().theme?.mode === mode) return false;
    return this.commitIfChanged((current) => {
      const next: DashboardConfig = { ...current };
      const theme = compactTheme({ ...current.theme, mode });
      if (theme) next.theme = theme;
      else delete next.theme;
      return next;
    }, this.selectedWidgetId());
  }

  setThemeColor(key: ThemeColorKey, value: string | null): boolean {
    if (!isThemeColorKey(key)) return false;
    const nextValue = value === null ? null : value.trim();
    if (value !== null && !nonEmptyColor(nextValue)) return false;
    return this.commitIfChanged((current) => {
      const next: DashboardConfig = { ...current };
      const colors: DashboardThemeColors = { ...current.theme?.colors };
      if (nextValue === null) delete colors[key];
      else colors[key] = nextValue;
      const theme = compactTheme({ ...current.theme, colors });
      if (theme) next.theme = theme;
      else delete next.theme;
      return next;
    }, this.selectedWidgetId());
  }

  resetThemeColors(): boolean {
    const colors = this.config().theme?.colors;
    if (!colors || Object.keys(colors).length === 0) return false;
    return this.commitIfChanged((current) => {
      const next: DashboardConfig = { ...current };
      const theme = { ...current.theme };
      delete theme.colors;
      const compacted = compactTheme(theme);
      if (compacted) next.theme = compacted;
      else delete next.theme;
      return next;
    }, this.selectedWidgetId());
  }

  updateDashboardLayout(patch: DashboardLayoutPatch): boolean {
    if (!validLayoutPatchValue(patch.columns)) return false;
    if (patch.gap !== undefined && patch.gap !== null && patch.gap.trim() === '') return false;
    if (patch.breakpoints) {
      for (const [name, breakpoint] of Object.entries(patch.breakpoints)) {
        if (!isBreakpoint(name)) return false;
        if (
          breakpoint !== null &&
          (!Number.isFinite(breakpoint.minWidth) || breakpoint.minWidth < 0 || !isPositiveInteger(breakpoint.columns))
        ) {
          return false;
        }
      }
    }

    return this.commitIfChanged((current) => {
      const next: DashboardConfig = { ...current };
      const layout: DashboardResponsiveLayout = { ...current.layout };
      for (const key of Object.keys(DASHBOARD_SIZE_LIMITS) as (keyof typeof DASHBOARD_SIZE_LIMITS)[]) {
        const value = patch[key];
        if (value === null) delete layout[key];
        else if (isPixelSize(value, DASHBOARD_SIZE_LIMITS[key])) layout[key] = value;
      }
      if (patch.columns !== undefined) {
        if (patch.columns === null) delete layout.columns;
        else layout.columns = patch.columns;
      }
      if (patch.gap !== undefined) {
        if (patch.gap === null) delete layout.gap;
        else layout.gap = patch.gap.trim();
      }
      if (patch.breakpoints) {
        const breakpoints: Partial<Record<DashboardBreakpoint, DashboardBreakpointLayout>> = {
          ...layout.breakpoints,
        };
        for (const [name, breakpoint] of Object.entries(patch.breakpoints)) {
          const key = name as DashboardBreakpoint;
          if (breakpoint === null) delete breakpoints[key];
          else breakpoints[key] = { minWidth: breakpoint.minWidth, columns: breakpoint.columns };
        }
        if (Object.keys(breakpoints).length > 0) layout.breakpoints = breakpoints;
        else delete layout.breakpoints;
      }
      if (Object.keys(layout).length > 0) next.layout = layout;
      else delete next.layout;
      return next;
    }, this.selectedWidgetId());
  }

  setRanking(change:Pick<DashboardWidget,'limit'|'sortDirection'>):boolean {
    const id=this.selectedWidgetId();
    const n=change.limit;
    if (!id || (n!==undefined && n!==1000 && (!Number.isInteger(n)||n<1||n>200)))return false;
    return this.commitIfChanged(current=>({...current, widgets:current.widgets.map(widget=>{
      if(widget.id!==id)return widget;
      const next={...widget,...change};
      if(next.limit===undefined)delete next.limit;
      if(next.sortDirection===undefined)delete next.sortDirection;
      if(next.limit===widget.limit && next.sortDirection===widget.sortDirection)return widget;
      // A shared question may be displayed in two widgets with different rankings.
      const suffix=crypto.randomUUID().replaceAll('-','');
      next.binding={...widget.binding};
      for(const [key,path] of Object.entries(widget.binding)){
        if(typeof path==='string')Reflect.set(next.binding,key,path.replace(/^q([a-f0-9]{32})(?:_[a-f0-9]{32})?\./,'q$1_'+suffix+'.'));
      }
      return next as DashboardWidget;
    })}),id);
  }

  setWidgetStyle(style: DashboardWidgetStyle): boolean {
    const id = this.selectedWidgetId();
    if (!id) return false;
    return this.commitIfChanged(current => ({
      ...current,
      widgets: current.widgets.map(widget => {
        if (widget.id !== id) return widget;
        const next = { ...widget };
        if (Object.keys(style).length) next.style = { ...style };
        else delete next.style;
        return next;
      }),
    }), id);
  }

  updateWidgetLayout(
    widgetId: string,
    target: WidgetLayoutTarget,
    placement: WidgetLayoutPatch | null,
  ): boolean {
    if (target !== 'base' && !isBreakpoint(target)) return false;
    if (placement !== null) {
      for (const value of Object.values(placement)) {
        if (!validLayoutPatchValue(value)) return false;
      }
    }

    const current = this.config();
    const index = current.widgets.findIndex((widget) => widget.id === widgetId);
    if (index < 0) return false;

    return this.commitIfChanged((config) => {
      const next: DashboardConfig = { ...config, widgets: config.widgets.slice() };
      const widget = next.widgets[index];
      const layout: DashboardWidgetLayout = { ...widget.layout };

      if (target === 'base') {
        if (placement === null) {
          delete layout.column;
          delete layout.row;
          delete layout.columnSpan;
          delete layout.rowSpan;
        } else {
          for (const [key, value] of Object.entries(placement) as [keyof WidgetLayoutPatch, number | null][]) {
            if (value === null) delete layout[key];
            else if (value !== undefined) layout[key] = value;
          }
        }
      } else {
        const responsive: Partial<Record<DashboardBreakpoint, DashboardGridPlacement>> = {
          ...layout.responsive,
        };
        if (placement === null) {
          delete responsive[target];
        } else {
          const currentOverride: DashboardGridPlacement = { ...responsive[target] };
          for (const [key, value] of Object.entries(placement) as [keyof WidgetLayoutPatch, number | null][]) {
            if (value === null) delete currentOverride[key];
            else if (value !== undefined) currentOverride[key] = value;
          }
          if (Object.keys(currentOverride).length > 0) responsive[target] = currentOverride;
          else delete responsive[target];
        }
        if (Object.keys(responsive).length > 0) layout.responsive = responsive;
        else delete layout.responsive;
      }

      const compacted = compactWidgetLayout(layout);
      const nextWidget = { ...widget } as DashboardWidget;
      if (compacted) nextWidget.layout = compacted;
      else delete nextWidget.layout;
      next.widgets[index] = nextWidget;
      return next;
    }, this.selectedWidgetId());
  }

  updateWidgetColors(widgetId: string, patch: WidgetColorPatch): boolean {
    if (patch.barColors !== undefined && !validBarColors(patch.barColors)) return false;
    for (const key of ['lineColor', 'fillColor', 'noDataColor'] as const) {
      const value = patch[key];
      if (value !== undefined && value !== null && !nonEmptyColor(value)) return false;
    }
    for (const key of ['sliceColors', 'colors'] as const) {
      const value = patch[key];
      if (value !== undefined && value !== null && !validColorArray(value)) return false;
    }

    const current = this.config();
    const index = current.widgets.findIndex((widget) => widget.id === widgetId);
    if (index < 0) return false;
    const updated = applyWidgetColors(current.widgets[index], patch);
    if (!updated) return false;

    return this.commitIfChanged((config) => {
      const next: DashboardConfig = { ...config, widgets: config.widgets.slice() };
      next.widgets[index] = updated;
      return next;
    }, this.selectedWidgetId());
  }

  undo(): boolean {
    const past = this.past();
    if (past.length === 0) return false;
    const previous = past[past.length - 1];
    this.past.set(past.slice(0, -1));
    this.future.update((future) => [{ config: cloneConfig(this.config()), selectedWidgetId: this.selectedWidgetId() }, ...future].slice(0, HISTORY_LIMIT));
    this.restoreFilters(previous.config);
    this.config.set(cloneConfig(previous.config));
    this.selectedWidgetId.set(this.resolveSelection(previous.config, previous.selectedWidgetId));
    return true;
  }

  redo(): boolean {
    const future = this.future();
    if (future.length === 0) return false;
    const next = future[0];
    this.future.set(future.slice(1));
    this.past.update((past) => [...past, { config: cloneConfig(this.config()), selectedWidgetId: this.selectedWidgetId() }].slice(-HISTORY_LIMIT));
    this.restoreFilters(next.config);
    this.config.set(cloneConfig(next.config));
    this.selectedWidgetId.set(this.resolveSelection(next.config, next.selectedWidgetId));
    return true;
  }

  private commitIfChanged(
    produce: (current: DashboardConfig) => DashboardConfig,
    nextSelectedId: string | null,
  ): boolean {
    const current = this.config();
    const next = produce(current);
    if (configsEqual(next, current)) return false;
    this.commit(() => next, nextSelectedId);
    return true;
  }

  private commit(produce: (current: DashboardConfig) => DashboardConfig, nextSelectedId: string | null): void {
    const current = this.config();
    const next = produce(current);
    if (next === current) return;
    this.past.update((past) => [...past, { config: cloneConfig(current), selectedWidgetId: this.selectedWidgetId() }].slice(-HISTORY_LIMIT));
    this.future.set([]);
    this.config.set(next);
    this.selectedWidgetId.set(this.resolveSelection(next, nextSelectedId));
  }

  private resolveSelection(config: DashboardConfig, preferredId: string | null): string | null {
    if (preferredId && config.widgets.some((widget) => widget.id === preferredId)) {
      return preferredId;
    }
    return config.widgets[0]?.id ?? null;
  }
}
