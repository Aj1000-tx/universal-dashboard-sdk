import { normalizeChartPalette } from '../dashboard-config/dashboard-config.validation';
import { SeriesChart, type Measure, palette } from './series';
import {
  DASHBOARD_SIZE_LIMITS, WIDGET_SIZE_LIMITS, WIDGET_SHADOWS,
  isPixelSize, isWidgetColor, type DashboardWidgetStyle,
} from '../dashboard-config/dashboard-config';
import { NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  PLATFORM_ID,
  ViewChild,
  computed,
  inject,
  input,
  output,
  signal, TemplateRef,
} from '@angular/core';
import type {
  DashboardAreaChartWidget,
  DashboardBarChartWidget,
  DashboardBreakpoint,
  DashboardBreakpointLayout,
  DashboardCategoryValueBinding,
  DashboardConfig,
  DashboardData,
  DashboardDistrictMapWidget,
  DashboardDoughnutChartWidget,
  DashboardDataTableWidget,
  DashboardGridPlacement,
  DashboardHeatmapWidget,
  DashboardHorizontalBarChartWidget,
  DashboardLineChartWidget,
  DashboardPieChartWidget,
  DashboardRadarChartWidget,
  DashboardScatterPlotWidget,
  DashboardSelectionMapping,
  DashboardStatisticCardWidget,
  DashboardTreemapWidget,
  DashboardWidget,
} from '../dashboard-config/dashboard-config';
import {
  DashboardFilters,
  type DashboardFilterValues,
} from '../dashboard-filters/dashboard-filters';
import { AreaChart } from '../area-chart/area-chart';
import { BarChart } from '../bar-chart/bar-chart';
import { DoughnutChart } from '../doughnut-chart/doughnut-chart';
import { Heatmap } from '../heatmap/heatmap';
import { HorizontalBarChart } from '../horizontal-bar-chart/horizontal-bar-chart';
import { LineChart } from '../line-chart/line-chart';
import { PieChart } from '../pie-chart/pie-chart';
import { RadarChart, type RadarChartDataset } from '../radar-chart/radar-chart';
import { ScatterPlot, type ScatterPlotDataset } from '../scatter-plot/scatter-plot';
import { Treemap, type TreemapItem } from '../treemap/treemap';
import {
  DataTable,
  type DataTableCellValue,
  type DataTableColumn,
  type DataTableRow,
} from '../data-table/data-table';
import { DISTRICT_MAP_BLUE_COLORS, DistrictMap, type DistrictMapGeoJson } from '../district-map/district-map';
import { StatisticCard } from '../statistic-card/statistic-card';

type DataPathResult =
  | { found: true; value: unknown }
  | { found: false; message: string };

type CategoryDataResult =
  | { valid: true; labels: string[]; values: number[] }
  | { valid: false; message: string };

type SelectionValuesResult =
  | { valid: true; values: string[] | null }
  | { valid: false; message: string };

type DataTableSelectionResult =
  | {
      valid: true;
      rowSelectionKey: string | null;
      selectedRowKey: DataTableCellValue;
    }
  | { valid: false; message: string };

type RenderedWidget =
  | { kind: 'statistic-card'; widget: DashboardStatisticCardWidget; value: number }
  | {
      kind: 'data-table';
      widget: DashboardDataTableWidget;
      rows: DataTableRow[];
      rowSelectionKey: string | null;
      selectedRowKey: DataTableCellValue;
    }
  | {
      kind: 'bar-chart';
      widget: DashboardBarChartWidget;
      labels: string[];
      values: number[];
      barColors: string | string[];
      selectionValues: string[] | null;
    }
  | {
      kind: 'horizontal-bar-chart';
      widget: DashboardHorizontalBarChartWidget;
      labels: string[];
      values: number[];
      barColors: string | string[];
      selectionValues: string[] | null;
    }
  | {
      kind: 'line-chart';
      widget: DashboardLineChartWidget;
      labels: string[];
      values: number[];
      lineColor: string;
    }
  | {
      kind: 'area-chart';
      widget: DashboardAreaChartWidget;
      labels: string[];
      values: number[];
      lineColor: string;
      fillColor: string;
    }
  | {
      kind: 'pie-chart';
      widget: DashboardPieChartWidget;
      labels: string[];
      values: number[];
      sliceColors: string[];
    }
  | {
      kind: 'doughnut-chart';
      widget: DashboardDoughnutChartWidget;
      labels: string[];
      values: number[];
      sliceColors: string[];
    }
  | {
      kind: 'scatter-plot';
      widget: DashboardScatterPlotWidget;
      datasets: ScatterPlotDataset[];
    }
  | {
      kind: 'radar-chart';
      widget: DashboardRadarChartWidget;
      labels: string[];
      datasets: RadarChartDataset[];
    }
  | {
      kind: 'heatmap';
      widget: DashboardHeatmapWidget;
      rows: string[];
      columns: string[];
      values: (number | null)[][];
      colors: string[];
    }
  | {
      kind: 'treemap';
      widget: DashboardTreemapWidget;
      data: TreemapItem[];
      groups: string[];
      valueKey: string;
      colors: string[];
    }
  | {
      kind: 'district-map';
      widget: DashboardDistrictMapWidget;
      geoJson: DistrictMapGeoJson;
      values: Record<string, number | null>;
      districtIdProperty: string;
      districtNameProperty: string;
      selectedDistrictId: string | null;
      colors: string[];
      noDataColor: string;
    }
  | { kind: 'error'; widget: DashboardWidget; message: string }
  | { kind: 'unsupported'; widget: DashboardWidget };

const unsafePathSegments = new Set(['__proto__', 'prototype', 'constructor']);
const breakpointNames: DashboardBreakpoint[] = ['small', 'medium', 'large'];
const defaultChartColor = '#1E3A8A';
const defaultAreaFillColor = 'rgba(37, 99, 235, 0.2)';
const defaultSliceColors = palette;
const defaultHeatmapColors = ['#eff6ff', '#bfdbfe', '#60a5fa', '#2563eb', '#1e3a8a'];
const defaultTreemapColors = ['#1d4ed8', '#059669', '#d97706', '#be123c', '#6d28d9'];
const defaultDistrictMapNoDataColor = '#cbd5e1';

export interface DashboardRendererSelection {
  widgetId: string;
  label: string;
}

@Component({
  selector: 'uds-dashboard-renderer',
  standalone: true,
  imports: [NgTemplateOutlet, SeriesChart,
    DashboardFilters,
    StatisticCard,
    DataTable,
    BarChart,
    HorizontalBarChart,
    LineChart,
    AreaChart,
    PieChart,
    DoughnutChart,
    ScatterPlot,
    RadarChart,
    Heatmap,
    Treemap,
    DistrictMap,
  ],
  templateUrl: './dashboard-renderer.html',
  styleUrl: './dashboard-renderer.css',
})
export class DashboardRenderer implements AfterViewInit, OnDestroy {
  readonly config = input.required<DashboardConfig>();
  readonly data = input.required<DashboardData>();
  readonly filterValues = input<DashboardFilterValues>({});
  readonly filterValuesChange = output<DashboardFilterValues>();
  readonly drill = output<{ widget: DashboardWidget; label?: string }>();
  readonly measures = input<Record<string, Measure[]>>({});
  readonly widgetActions = input<TemplateRef<{ $implicit: string }> | null>(null);
  readonly widgetMessages = input<Record<string, string>>({});
  readonly sources = input<Record<string, string>>({});
  source(widget: DashboardWidget) {
    const path = String(Object.values(widget.binding ?? {})[0] ?? widget.id);
    const mapped = this.config().dataMappings?.find(m => path === m.targetPath || path.startsWith(m.targetPath + '.'));
    return this.sources()[widget.id] ?? (mapped ? mapped.sourceId : 'Dashboard data') + ' / ' + path;
  }

  multiPick(item: RenderedWidget, label: string) {
    if (item.kind === 'bar-chart' || item.kind === 'horizontal-bar-chart') {
      this.onChartSelection(item.widget, item.labels, item.selectionValues, label);
    } else this.drill.emit({ widget:item.widget, label });
  }
  readonly widgetSelection = output<DashboardRendererSelection>();
  readonly themeMode = computed(() => this.config().theme?.mode ?? 'light');
  readonly themeColors = computed(() => {
    const theme = this.config().theme;
    const dark = theme?.mode === 'dark';

    return {
      background: theme?.colors?.background ?? (dark ? '#0f172a' : 'transparent'),
      surface: theme?.colors?.surface ?? (dark ? '#1e293b' : '#ffffff'),
      text: theme?.colors?.text ?? (dark ? '#f8fafc' : '#0f172a'),
      mutedText: theme?.colors?.mutedText ?? (dark ? '#cbd5e1' : '#64748b'),
      border: theme?.colors?.border ?? (dark ? '#334155' : '#E8EDF3'),
      primary: theme?.colors?.primary ?? (dark ? '#60a5fa' : '#2563eb'),
      error: theme?.colors?.error ?? (dark ? '#fca5a5' : '#991b1b'),
    };
  });

  @ViewChild('grid', { static: true })
  private readonly gridElement!: ElementRef<HTMLElement>;

  private readonly platformId = inject(PLATFORM_ID);
  private readonly containerWidth = signal(0);
  private readonly selectedLabels = signal<Record<string, string>>({});
  private resizeObserver?: ResizeObserver;

  readonly visibleWidgets = computed(() =>
    this.config().widgets.filter((widget) => widget.visible !== false).map(normalizeChartPalette),
  );
  readonly renderedWidgets = computed(() =>
    this.visibleWidgets().map((widget) => this.resolveWidget(widget)),
  );
  readonly activeBreakpoint = computed(() => {
    const width = this.containerWidth();
    const breakpoints = this.config().layout?.breakpoints;

    if (width <= 0 || !breakpoints) {
      return null;
    }

    return breakpointNames
      .map((name) => ({ name, layout: breakpoints[name] }))
      .filter(
        (
          entry,
        ): entry is { name: DashboardBreakpoint; layout: DashboardBreakpointLayout } =>
          entry.layout !== undefined &&
          Number.isFinite(entry.layout.minWidth) &&
          entry.layout.minWidth >= 0 &&
          width >= entry.layout.minWidth,
      )
      .sort((left, right) => left.layout.minWidth - right.layout.minWidth)
      .at(-1)?.name ?? null;
  });
  readonly gridTemplateColumns = computed(() => {
    const columns = this.currentColumnCount();

    return columns === null
      ? 'repeat(auto-fit, minmax(min(100%, 18rem), 1fr))'
      : `repeat(${columns}, minmax(0, 1fr))`;
  });

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const element = this.gridElement.nativeElement;
    this.updateContainerWidth(element.getBoundingClientRect().width);

    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    this.resizeObserver = new ResizeObserver((entries) => {
      const width = entries[entries.length - 1]?.contentRect.width;
      this.updateContainerWidth(width);
    });
    this.resizeObserver.observe(element);
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
  }

  dashboardSize(key: keyof typeof DASHBOARD_SIZE_LIMITS): string | null {
    const value = this.config().layout?.[key];
    return isPixelSize(value, DASHBOARD_SIZE_LIMITS[key]) ? value + 'px' : null;
  }

  rowTracks(): string | null {
    const height = this.dashboardSize('rowHeight');
    return height ? `minmax(${height}, auto)` : null;
  }

  widgetStyles(style?: DashboardWidgetStyle): Record<string, string> {
    const vars: Record<string, string> = {};
    if (!style) return vars;
    if (isWidgetColor(style.backgroundColor)) vars['--uds-dashboard-surface'] = style.backgroundColor;
    if (isWidgetColor(style.textColor)) {
      vars['--uds-dashboard-text'] = style.textColor;
      vars['--uds-dashboard-muted-text'] = style.textColor;
    }
    if (isWidgetColor(style.borderColor)) vars['--uds-dashboard-border'] = style.borderColor;
    for (const key of Object.keys(WIDGET_SIZE_LIMITS) as (keyof typeof WIDGET_SIZE_LIMITS)[]) {
      const value = style[key];
      if (isPixelSize(value, WIDGET_SIZE_LIMITS[key])) vars['--uds-widget-' + key] = value + 'px';
    }
    const shadow = WIDGET_SHADOWS.find(name => name === style.shadow);
    if (shadow) {
      vars['--uds-widget-shadow'] = {
        none: 'none',
        small: '0 1px 3px rgb(15 23 42 / 12%)',
        medium: '0 4px 12px rgb(15 23 42 / 16%)',
        large: '0 10px 24px rgb(15 23 42 / 22%)',
      }[shadow];
    }
    if (isWidgetColor(style.accentColor)) {
      const stripe = 'inset 0 4px ' + style.accentColor;
      vars['--uds-widget-shadow'] = shadow && shadow !== 'none' ? stripe + ', ' + vars['--uds-widget-shadow'] : stripe;
    }
    return vars;
  }

  gridGap(): string {
    return this.config().layout?.gap ?? '20px';
  }

  gridColumn(rendered: RenderedWidget): string | null {
    const placement = this.widgetPlacement(rendered.widget);
    const column = this.positiveInteger(placement.column);
    const configuredSpan = this.positiveInteger(placement.columnSpan);

    if (column === null && configuredSpan === null && rendered.kind === 'data-table') {
      return '1 / -1';
    }

    const columns = this.currentColumnCount();
    const requestedSpan = configuredSpan ?? 1;
    const availableSpan =
      columns === null
        ? requestedSpan
        : Math.max(1, columns - (column ?? 1) + 1);
    const span = Math.min(requestedSpan, availableSpan);

    return column === null
      ? configuredSpan === null
        ? null
        : `span ${span}`
      : `${column} / span ${span}`;
  }

  isSized(widget: DashboardWidget): boolean {
    return !!this.config().layout?.rowHeight && !!this.widgetPlacement(widget).rowSpan;
  }

  gridRow(rendered: RenderedWidget): string | null {
    const placement = this.widgetPlacement(rendered.widget);
    const row = this.positiveInteger(placement.row);
    const rowSpan = this.positiveInteger(placement.rowSpan);

    if (row === null) {
      return rowSpan === null ? null : `span ${rowSpan}`;
    }

    return `${row} / span ${rowSpan ?? 1}`;
  }

  widgetTitle(widget: DashboardWidget): string {
    return widget.title ?? widget.id;
  }

  selectedLabel(
    widget: DashboardBarChartWidget | DashboardHorizontalBarChartWidget,
    labels: string[],
    selectionValues: string[] | null,
  ): string | null {
    if (widget.selection) {
      const selectedValue = this.filterValues()[widget.selection.filterKey];
      if (typeof selectedValue !== 'string') {
        return null;
      }

      const mappedValues = selectionValues ?? labels;
      const selectedIndex = mappedValues.indexOf(selectedValue);
      return selectedIndex === -1 ? null : labels[selectedIndex] ?? null;
    }

    const label = this.selectedLabels()[widget.id];
    return label !== undefined && labels.includes(label) ? label : null;
  }

  onChartSelection(
    widget: DashboardBarChartWidget | DashboardHorizontalBarChartWidget,
    labels: string[],
    selectionValues: string[] | null,
    label: string,
  ): void {
    this.selectedLabels.update((selected) => ({ ...selected, [widget.id]: label }));
    this.drill.emit({widget, label});
    this.widgetSelection.emit({ widgetId: widget.id, label });

    if (widget.selection) {
      const labelIndex = labels.indexOf(label);
      const selectedValue = (selectionValues ?? labels)[labelIndex];
      if (labelIndex === -1 || selectedValue === undefined) {
        return;
      }

      this.filterValuesChange.emit({
        ...this.filterValues(),
        [widget.selection.filterKey.trim()]: selectedValue,
      });
    }
  }

  onDataTableSelection(widget: DashboardDataTableWidget, row: DataTableRow): void {
    const selection = widget.selection;
    if (!selection) {
      return;
    }

    const valueField = selection.valueField ?? widget.rowSelectionKey;
    if (!valueField) {
      return;
    }

    const selectedValue = this.toFilterValue(row[valueField]);
    if (selectedValue === undefined) {
      return;
    }

    this.filterValuesChange.emit({
      ...this.filterValues(),
      [selection.filterKey.trim()]: selectedValue,
    });
  }

  onFiltersChange(values: DashboardFilterValues): void {
    this.filterValuesChange.emit(values);
  }

  onDistrictMapSelection(
    widget: DashboardDistrictMapWidget,
    geoJson: DistrictMapGeoJson,
    districtId: string,
  ): void {
    const selection = widget.selection;


    const districtIdProperty = widget.districtIdProperty ?? 'id';
    const districtNameProperty = widget.districtNameProperty ?? 'name';
    const feature = geoJson.features.find(
      (item) => this.districtMapId(item.properties[districtIdProperty]) === districtId,
    );
    const districtName = feature?.properties[districtNameProperty];

    this.drill.emit({widget, label: String(districtName ?? districtId)});
    if (!selection) return;
    if (typeof districtName !== 'string') {
      throw new Error(`Selected district ID "${districtId}" could not be resolved to a name.`);
    }

    this.filterValuesChange.emit({
      ...this.filterValues(),
      [selection.filterKey.trim()]: districtName.trim(),
    });
  }

  private resolveWidget(widget: DashboardWidget): RenderedWidget {
    if (widget.type === 'statistic-card') {
      const result = this.resolveDataPath(widget.binding.value);
      if (!result.found) {
        return { kind: 'error', widget, message: result.message };
      }

      if (typeof result.value !== 'number' || !Number.isFinite(result.value)) {
        return {
          kind: 'error',
          widget,
          message: `Data path "${widget.binding.value}" must resolve to a finite number.`,
        };
      }

      return { kind: 'statistic-card', widget, value: result.value };
    }

    if (widget.type === 'data-table') {
      if (!this.isValidColumns(widget.columns)) {
        return {
          kind: 'error',
          widget,
          message: 'Table columns must have a non-empty key and label.',
        };
      }

      if (
        widget.pageSize !== undefined &&
        (!Number.isInteger(widget.pageSize) || widget.pageSize < 1)
      ) {
        return {
          kind: 'error',
          widget,
          message: 'Table page size must be a positive integer.',
        };
      }

      const result = this.resolveDataPath(widget.binding.rows);
      if (!result.found) {
        return { kind: 'error', widget, message: result.message };
      }

      if (!Array.isArray(result.value) || !result.value.every(this.isDataTableRow)) {
        return {
          kind: 'error',
          widget,
          message: `Data path "${widget.binding.rows}" must resolve to an array of table rows with scalar values.`,
        };
      }

      const selection = this.resolveDataTableSelection(widget, result.value);
      if (!selection.valid) {
        return { kind: 'error', widget, message: selection.message };
      }

      return { kind: 'data-table', widget, rows: result.value, ...selection };
    }

    if (widget.type === 'bar-chart') {
      const data = this.resolveCategoryData(widget.binding, 'Bar chart');
      if (!data.valid) {
        return { kind: 'error', widget, message: data.message };
      }

      const barColors = widget.barColors ?? defaultChartColor;
      if (!this.isBarColors(barColors)) {
        return {
          kind: 'error',
          widget,
          message: 'Bar chart colors must be a color string or an array of color strings.',
        };
      }

      const selection = this.resolveChartSelectionValues(widget, data.labels);
      if (!selection.valid) {
        return { kind: 'error', widget, message: selection.message };
      }

      return {
        kind: 'bar-chart',
        widget,
        ...data,
        barColors,
        selectionValues: selection.values,
      };
    }

    if (widget.type === 'horizontal-bar-chart') {
      const data = this.resolveCategoryData(widget.binding, 'Horizontal bar chart');
      if (!data.valid) {
        return { kind: 'error', widget, message: data.message };
      }

      const barColors = widget.barColors ?? defaultChartColor;
      if (!this.isBarColors(barColors)) {
        return {
          kind: 'error',
          widget,
          message: 'Bar chart colors must be a color string or an array of color strings.',
        };
      }

      const selection = this.resolveChartSelectionValues(widget, data.labels);
      if (!selection.valid) {
        return { kind: 'error', widget, message: selection.message };
      }

      return {
        kind: 'horizontal-bar-chart',
        widget,
        ...data,
        barColors,
        selectionValues: selection.values,
      };
    }

    if (widget.type === 'line-chart') {
      const data = this.resolveCategoryData(widget.binding, 'Line chart');
      if (!data.valid) {
        return { kind: 'error', widget, message: data.message };
      }

      const lineColor = widget.seriesColors?.[0] ?? widget.lineColor ?? defaultChartColor;
      if (!this.isColor(lineColor)) {
        return { kind: 'error', widget, message: 'Line chart color must be a non-empty string.' };
      }

      return { kind: 'line-chart', widget, ...data, lineColor };
    }

    if (widget.type === 'area-chart') {
      const data = this.resolveCategoryData(widget.binding, 'Area chart');
      if (!data.valid) {
        return { kind: 'error', widget, message: data.message };
      }

      const lineColor = widget.seriesColors?.[0] ?? widget.lineColor ?? defaultChartColor;
      const fillColor = widget.fillColor ?? defaultAreaFillColor;
      if (!this.isColor(lineColor) || !this.isColor(fillColor)) {
        return {
          kind: 'error',
          widget,
          message: 'Area chart line and fill colors must be non-empty strings.',
        };
      }

      return { kind: 'area-chart', widget, ...data, lineColor, fillColor };
    }

    if (widget.type === 'pie-chart') {
      const data = this.resolveCategoryData(widget.binding, 'Pie chart', true);
      if (!data.valid) {
        return { kind: 'error', widget, message: data.message };
      }

      const sliceColors = widget.sliceColors ?? defaultSliceColors;
      if (!this.isColorArray(sliceColors)) {
        return {
          kind: 'error',
          widget,
          message: 'Pie chart slice colors must be an array of non-empty color strings.',
        };
      }

      return { kind: 'pie-chart', widget, ...data, sliceColors };
    }

    if (widget.type === 'doughnut-chart') {
      const data = this.resolveCategoryData(widget.binding, 'Doughnut chart', true);
      if (!data.valid) {
        return { kind: 'error', widget, message: data.message };
      }

      const sliceColors = widget.sliceColors ?? defaultSliceColors;
      if (!this.isColorArray(sliceColors)) {
        return {
          kind: 'error',
          widget,
          message: 'Doughnut chart slice colors must be an array of non-empty color strings.',
        };
      }

      return { kind: 'doughnut-chart', widget, ...data, sliceColors };
    }

    if (widget.type === 'scatter-plot') {
      const result = this.resolveDataPath(widget.binding.datasets);
      if (!result.found) {
        return { kind: 'error', widget, message: result.message };
      }

      if (!this.isScatterDatasets(result.value)) {
        return {
          kind: 'error',
          widget,
          message: `Data path "${widget.binding.datasets}" must resolve to scatter datasets with finite x and y coordinates.`,
        };
      }

      return { kind: 'scatter-plot', widget, datasets: result.value };
    }

    if (widget.type === 'radar-chart') {
      const labelsResult = this.resolveDataPath(widget.binding.labels);
      if (!labelsResult.found) {
        return { kind: 'error', widget, message: labelsResult.message };
      }

      const datasetsResult = this.resolveDataPath(widget.binding.datasets);
      if (!datasetsResult.found) {
        return { kind: 'error', widget, message: datasetsResult.message };
      }

      if (!Array.isArray(labelsResult.value) || !labelsResult.value.every(this.isLabel)) {
        return {
          kind: 'error',
          widget,
          message: `Data path "${widget.binding.labels}" must resolve to an array of strings.`,
        };
      }

      if (!this.isRadarDatasets(datasetsResult.value, labelsResult.value.length)) {
        return {
          kind: 'error',
          widget,
          message: `Data path "${widget.binding.datasets}" must resolve to radar datasets with finite values matching the label count.`,
        };
      }

      return {
        kind: 'radar-chart',
        widget,
        labels: labelsResult.value,
        datasets: datasetsResult.value,
      };
    }

    if (widget.type === 'heatmap') {
      const rowsResult = this.resolveDataPath(widget.binding.rows);
      if (!rowsResult.found) {
        return { kind: 'error', widget, message: rowsResult.message };
      }

      const columnsResult = this.resolveDataPath(widget.binding.columns);
      if (!columnsResult.found) {
        return { kind: 'error', widget, message: columnsResult.message };
      }

      const valuesResult = this.resolveDataPath(widget.binding.values);
      if (!valuesResult.found) {
        return { kind: 'error', widget, message: valuesResult.message };
      }

      if (!Array.isArray(rowsResult.value) || !rowsResult.value.every(this.isLabel)) {
        return {
          kind: 'error',
          widget,
          message: `Data path "${widget.binding.rows}" must resolve to an array of strings.`,
        };
      }

      if (!Array.isArray(columnsResult.value) || !columnsResult.value.every(this.isLabel)) {
        return {
          kind: 'error',
          widget,
          message: `Data path "${widget.binding.columns}" must resolve to an array of strings.`,
        };
      }

      if (
        !this.isHeatmapValues(
          valuesResult.value,
          rowsResult.value.length,
          columnsResult.value.length,
        )
      ) {
        return {
          kind: 'error',
          widget,
          message: `Data path "${widget.binding.values}" must be a matrix matching the row and column labels with finite numbers or null values.`,
        };
      }

      const colors = widget.colors ?? defaultHeatmapColors;
      if (!this.isNonEmptyColorArray(colors)) {
        return {
          kind: 'error',
          widget,
          message: 'Heatmap colors must contain at least one non-empty color string.',
        };
      }

      return {
        kind: 'heatmap',
        widget,
        rows: rowsResult.value,
        columns: columnsResult.value,
        values: valuesResult.value,
        colors,
      };
    }

    if (widget.type === 'treemap') {
      if (
        !Array.isArray(widget.groups) ||
        widget.groups.length === 0 ||
        !widget.groups.every((group) => typeof group === 'string' && group.trim().length > 0) ||
        new Set(widget.groups).size !== widget.groups.length
      ) {
        return {
          kind: 'error',
          widget,
          message: 'Treemap groups must contain unique, non-empty string keys.',
        };
      }

      if (
        typeof widget.valueKey !== 'string' ||
        widget.valueKey.trim().length === 0 ||
        widget.groups.includes(widget.valueKey)
      ) {
        return {
          kind: 'error',
          widget,
          message: 'Treemap valueKey must be non-empty and distinct from group keys.',
        };
      }

      const result = this.resolveDataPath(widget.binding.data);
      if (!result.found) {
        return { kind: 'error', widget, message: result.message };
      }

      if (!this.isTreemapData(result.value, widget.groups, widget.valueKey)) {
        return {
          kind: 'error',
          widget,
          message: `Data path "${widget.binding.data}" must resolve to treemap items with valid group values and finite non-negative values for "${widget.valueKey}".`,
        };
      }

      const colors = widget.colors ?? defaultTreemapColors;
      if (!this.isNonEmptyColorArray(colors)) {
        return {
          kind: 'error',
          widget,
          message: 'Treemap colors must contain at least one non-empty color string.',
        };
      }

      let total = 0;
      for (const item of result.value) {
        const value = item[widget.valueKey];
        if (typeof value !== 'number') {
          return {
            kind: 'error',
            widget,
            message: `Treemap item values for "${widget.valueKey}" must be numbers.`,
          };
        }
        total += value;
      }

      if (!Number.isFinite(total)) {
        return { kind: 'error', widget, message: 'Treemap total must be a finite number.' };
      }

      return {
        kind: 'treemap',
        widget,
        data: result.value,
        groups: widget.groups,
        valueKey: widget.valueKey,
        colors,
      };
    }

    if (widget.type === 'district-map') {
      return this.resolveDistrictMapWidget(widget);
    }

    return { kind: 'unsupported', widget };
  }

  private resolveDistrictMapWidget(widget: DashboardDistrictMapWidget): RenderedWidget {
    const geoJsonResult = this.resolveDataPath(widget.binding.geoJson);
    if (!geoJsonResult.found) {
      return { kind: 'error', widget, message: geoJsonResult.message };
    }

    if (!this.isDistrictMapGeoJson(geoJsonResult.value)) {
      return {
        kind: 'error',
        widget,
        message: `Data path "${widget.binding.geoJson}" must resolve to a valid GeoJSON FeatureCollection.`,
      };
    }

    const districtIdProperty = widget.districtIdProperty ?? 'id';
    const districtNameProperty = widget.districtNameProperty ?? 'name';
    if (
      typeof districtIdProperty !== 'string' ||
      typeof districtNameProperty !== 'string' ||
      !districtIdProperty.trim() ||
      !districtNameProperty.trim()
    ) {
      return {
        kind: 'error',
        widget,
        message: 'District ID and name property names must be non-empty.',
      };
    }

    const districtIds = new Set<string>();
    for (const feature of geoJsonResult.value.features) {
      const id = this.districtMapId(feature.properties[districtIdProperty]);
      const name = feature.properties[districtNameProperty];
      if (!id || typeof name !== 'string' || name.trim().length === 0) {
        return {
          kind: 'error',
          widget,
          message: `District map features must have valid "${districtIdProperty}" and "${districtNameProperty}" properties.`,
        };
      }
      if (districtIds.has(id)) {
        return {
          kind: 'error',
          widget,
          message: `District map contains duplicate ID "${id}".`,
        };
      }
      districtIds.add(id);
    }

    const valuesResult = this.resolveDataPath(widget.binding.values);
    if (!valuesResult.found) {
      return { kind: 'error', widget, message: valuesResult.message };
    }

    if (!this.isDistrictMapValues(valuesResult.value, districtIds)) {
      return {
        kind: 'error',
        widget,
        message: `Data path "${widget.binding.values}" must resolve to known district IDs mapped to finite numbers or null.`,
      };
    }

    if (
      widget.selection &&
      (typeof widget.selection.filterKey !== 'string' ||
        widget.selection.filterKey.trim().length === 0)
    ) {
      return {
        kind: 'error',
        widget,
        message: 'District map selection filterKey must be non-empty.',
      };
    }

    const colors = widget.colors ?? DISTRICT_MAP_BLUE_COLORS;
    if (!this.isNonEmptyColorArray(colors)) {
      return {
        kind: 'error',
        widget,
        message: 'District map colors must contain at least one non-empty color string.',
      };
    }

    const noDataColor = widget.noDataColor ?? defaultDistrictMapNoDataColor;
    if (!this.isColor(noDataColor)) {
      return {
        kind: 'error',
        widget,
        message: 'District map no-data color must be a non-empty string.',
      };
    }

    const selectedValue = widget.selection
      ? this.filterValues()[widget.selection.filterKey.trim()]
      : null;
    const selectedDistrictId =
      typeof selectedValue === 'string'
        ? this.findDistrictIdByName(
            geoJsonResult.value,
            districtIdProperty,
            districtNameProperty,
            selectedValue,
          )
        : null;

    return {
      kind: 'district-map',
      widget,
      geoJson: geoJsonResult.value,
      values: valuesResult.value,
      districtIdProperty,
      districtNameProperty,
      selectedDistrictId,
      colors,
      noDataColor,
    };
  }

  private resolveChartSelectionValues(
    widget: DashboardBarChartWidget | DashboardHorizontalBarChartWidget,
    labels: string[],
  ): SelectionValuesResult {
    const selection = widget.selection;
    if (!selection) {
      return { valid: true, values: null };
    }

    if (!this.isSelectionMappingValid(selection)) {
      return { valid: false, message: 'Chart selection mapping fields must be non-empty strings.' };
    }

    if (!selection.valueField) {
      return { valid: true, values: null };
    }

    const labelPath = widget.binding.labels.split('.');
    const boundLabelField = labelPath[labelPath.length - 1];
    if (
      labelPath.length < 2 ||
      (selection.labelField !== undefined && selection.labelField !== boundLabelField)
    ) {
      return {
        valid: false,
        message: 'Chart selection labelField must match the final field in the labels data path.',
      };
    }

    const valuePath = [...labelPath.slice(0, -1), selection.valueField].join('.');
    const valuesResult = this.resolveDataPath(valuePath);
    if (!valuesResult.found) {
      return { valid: false, message: valuesResult.message };
    }

    if (
      !Array.isArray(valuesResult.value) ||
      valuesResult.value.length !== labels.length ||
      !valuesResult.value.every(
        (value) => typeof value === 'string' || this.isFiniteNumber(value),
      )
    ) {
      return {
        valid: false,
        message: `Data path "${valuePath}" must resolve to string or finite numeric values matching the chart labels.`,
      };
    }

    return { valid: true, values: valuesResult.value.map((value) => String(value)) };
  }

  private resolveDataTableSelection(
    widget: DashboardDataTableWidget,
    rows: DataTableRow[],
  ): DataTableSelectionResult {
    const selection = widget.selection;
    if (!selection) {
      return { valid: true, rowSelectionKey: null, selectedRowKey: null };
    }

    if (!this.isSelectionMappingValid(selection)) {
      return { valid: false, message: 'Table selection mapping fields must be non-empty strings.' };
    }

    const valueField = selection.valueField ?? widget.rowSelectionKey ?? undefined;
    const rowSelectionKey = widget.rowSelectionKey ?? valueField ?? null;
    if (!valueField || !rowSelectionKey || rowSelectionKey.trim().length === 0) {
      return {
        valid: false,
        message: 'Table selection requires a non-empty rowSelectionKey or valueField.',
      };
    }

    if (
      !rows.every(
        (row) =>
          Object.hasOwn(row, valueField) &&
          this.toFilterValue(row[valueField]) !== undefined &&
          Object.hasOwn(row, rowSelectionKey) &&
          row[rowSelectionKey] !== undefined,
      )
    ) {
      return {
        valid: false,
        message: 'Table selection fields must exist on every row and contain scalar values.',
      };
    }

    const labelField = selection.labelField;
    if (labelField && !rows.every((row) => Object.hasOwn(row, labelField))) {
      return {
        valid: false,
        message: 'Table selection labelField must exist on every row.',
      };
    }

    const selectedValue = this.filterValues()[selection.filterKey];
    const selectedRow =
      typeof selectedValue === 'string'
        ? rows.find((row) => this.toFilterValue(row[valueField]) === selectedValue)
        : undefined;

    return {
      valid: true,
      rowSelectionKey,
      selectedRowKey: selectedRow?.[rowSelectionKey] ?? null,
    };
  }

  private isSelectionMappingValid(selection: DashboardSelectionMapping): boolean {
    return (
      typeof selection.filterKey === 'string' &&
      selection.filterKey.trim().length > 0 &&
      (selection.valueField === undefined ||
        (typeof selection.valueField === 'string' && selection.valueField.trim().length > 0)) &&
      (selection.labelField === undefined ||
        (typeof selection.labelField === 'string' && selection.labelField.trim().length > 0))
    );
  }

  private toFilterValue(value: unknown): string | null | undefined {
    if (value === null) {
      return null;
    }

    if (typeof value === 'string' || typeof value === 'boolean') {
      return String(value);
    }

    return this.isFiniteNumber(value) ? String(value) : undefined;
  }

  private resolveCategoryData(
    binding: DashboardCategoryValueBinding,
    chartName: string,
    requireNonNegative = false,
  ): CategoryDataResult {
    const labelsResult = this.resolveDataPath(binding.labels);
    if (!labelsResult.found) {
      return { valid: false, message: labelsResult.message };
    }

    const valuesResult = this.resolveDataPath(binding.values);
    if (!valuesResult.found) {
      return { valid: false, message: valuesResult.message };
    }

    if (!Array.isArray(labelsResult.value) || !labelsResult.value.every(this.isLabel)) {
      return {
        valid: false,
        message: `${chartName} labels must resolve to an array of strings.`,
      };
    }

    if (!Array.isArray(valuesResult.value) || !valuesResult.value.every(this.isFiniteNumber)) {
      return {
        valid: false,
        message: `${chartName} values must resolve to an array of finite numbers.`,
      };
    }

    const labels = labelsResult.value;
    const values = valuesResult.value;
    if (labels.length !== values.length) {
      return {
        valid: false,
        message: `${chartName} labels and values must have the same number of items.`,
      };
    }

    if (requireNonNegative && values.some((value) => value < 0)) {
      return {
        valid: false,
        message: `${chartName} values must be non-negative numbers.`,
      };
    }

    if (requireNonNegative && !Number.isFinite(values.reduce((sum, value) => sum + value, 0))) {
      return { valid: false, message: `${chartName} total must be a finite number.` };
    }

    return { valid: true, labels, values };
  }

  private resolveDataPath(path: string): DataPathResult {
    const segments = path.split('.');
    if (
      path.trim().length === 0 ||
      segments.some(
        (segment) => segment.length === 0 || unsafePathSegments.has(segment),
      )
    ) {
      return { found: false, message: `Data path "${path}" is invalid.` };
    }

    let value: unknown = this.data();
    for (const segment of segments) {
      if (Array.isArray(value)) {
        if (/^(0|[1-9]\d*)$/.test(segment)) {
          if (!Object.hasOwn(value, segment)) {
            return { found: false, message: `Data path "${path}" was not found.` };
          }

          value = Reflect.get(value, segment);
          continue;
        }

        const projected: unknown[] = [];
        for (const item of value) {
          if (
            typeof item !== 'object' ||
            item === null ||
            !Object.hasOwn(item, segment)
          ) {
            return { found: false, message: `Data path "${path}" was not found.` };
          }

          projected.push(Reflect.get(item, segment));
        }
        value = projected;
        continue;
      }

      if (
        typeof value !== 'object' ||
        value === null ||
        !Object.hasOwn(value, segment)
      ) {
        return { found: false, message: `Data path "${path}" was not found.` };
      }

      value = Reflect.get(value, segment);
    }

    return { found: true, value };
  }

  private isLabel(value: unknown): value is string {
    return typeof value === 'string';
  }

  private isFiniteNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
  }

  private isColor(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0;
  }

  private isBarColors(value: unknown): value is string | string[] {
    return this.isColor(value) || this.isColorArray(value);
  }

  private isColorArray(value: unknown): value is string[] {
    return Array.isArray(value) && value.every((color) => this.isColor(color));
  }

  private isNonEmptyColorArray(value: unknown): value is string[] {
    return this.isColorArray(value) && value.length > 0;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private isDistrictMapGeoJson(value: unknown): value is DistrictMapGeoJson {
    if (
      !this.isRecord(value) ||
      value['type'] !== 'FeatureCollection' ||
      !Array.isArray(value['features'])
    ) {
      return false;
    }

    return value['features'].every(
      (feature) =>
        this.isRecord(feature) &&
        feature['type'] === 'Feature' &&
        this.isRecord(feature['properties']) &&
        this.isDistrictMapGeometry(feature['geometry']),
    );
  }

  private isDistrictMapGeometry(value: unknown): boolean {
    if (!this.isRecord(value)) {
      return false;
    }

    if (value['type'] === 'Polygon') {
      return this.isDistrictMapPolygonCoordinates(value['coordinates']);
    }

    return (
      value['type'] === 'MultiPolygon' &&
      Array.isArray(value['coordinates']) &&
      value['coordinates'].length > 0 &&
      value['coordinates'].every((polygon) =>
        this.isDistrictMapPolygonCoordinates(polygon),
      )
    );
  }

  private isDistrictMapPolygonCoordinates(value: unknown): boolean {
    return (
      Array.isArray(value) &&
      value.length > 0 &&
      value.every(
        (ring) =>
          Array.isArray(ring) &&
          ring.length >= 4 &&
          ring.every((position) => this.isPosition(position)) &&
          this.positionsMatch(ring[0], ring[ring.length - 1]),
      )
    );
  }

  private isPosition(value: unknown): value is number[] {
    return (
      Array.isArray(value) &&
      value.length >= 2 &&
      value.every((coordinate) => this.isFiniteNumber(coordinate))
    );
  }

  private positionsMatch(first: unknown, last: unknown): boolean {
    return (
      this.isPosition(first) &&
      this.isPosition(last) &&
      first[0] === last[0] &&
      first[1] === last[1]
    );
  }

  private isDistrictMapValues(
    value: unknown,
    districtIds: Set<string>,
  ): value is Record<string, number | null> {
    return (
      this.isRecord(value) &&
      Object.entries(value).every(
        ([id, districtValue]) =>
          districtIds.has(id) &&
          (districtValue === null || this.isFiniteNumber(districtValue)),
      )
    );
  }

  private districtMapId(value: unknown): string | undefined {
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }

    return this.isFiniteNumber(value) ? String(value) : undefined;
  }

  private findDistrictIdByName(
    geoJson: DistrictMapGeoJson,
    districtIdProperty: string,
    districtNameProperty: string,
    districtName: string,
  ): string | null {
    const normalizedName = districtName.trim();
    for (const feature of geoJson.features) {
      const featureName = feature.properties[districtNameProperty];
      if (typeof featureName === 'string' && featureName.trim() === normalizedName) {
        return this.districtMapId(feature.properties[districtIdProperty]) ?? null;
      }
    }

    return null;
  }

  private isScatterDatasets(value: unknown): value is ScatterPlotDataset[] {
    return (
      Array.isArray(value) &&
      value.every(
        (dataset) =>
          this.isRecord(dataset) &&
          typeof dataset['label'] === 'string' &&
          this.isColor(dataset['color']) &&
          Array.isArray(dataset['points']) &&
          dataset['points'].every(
            (point) =>
              this.isRecord(point) &&
              this.isFiniteNumber(point['x']) &&
              this.isFiniteNumber(point['y']),
          ),
      )
    );
  }

  private isRadarDatasets(value: unknown, labelCount: number): value is RadarChartDataset[] {
    return (
      Array.isArray(value) &&
      value.every(
        (dataset) =>
          this.isRecord(dataset) &&
          typeof dataset['label'] === 'string' &&
          this.isColor(dataset['color']) &&
          Array.isArray(dataset['values']) &&
          dataset['values'].length === labelCount &&
          dataset['values'].every(this.isFiniteNumber),
      )
    );
  }

  private isHeatmapValues(
    value: unknown,
    rowCount: number,
    columnCount: number,
  ): value is (number | null)[][] {
    return (
      Array.isArray(value) &&
      value.length === rowCount &&
      value.every(
        (row) =>
          Array.isArray(row) &&
          row.length === columnCount &&
          row.every((cell) => cell === null || this.isFiniteNumber(cell)),
      )
    );
  }

  private isTreemapData(
    value: unknown,
    groups: string[],
    valueKey: string,
  ): value is TreemapItem[] {
    return (
      Array.isArray(value) &&
      value.every((item) => {
        if (!this.isRecord(item)) {
          return false;
        }

        const hasScalarValues = Object.values(item).every(
          (field) =>
            typeof field === 'string' ||
            (typeof field === 'number' && Number.isFinite(field)),
        );
        const hasGroupValues = groups.every((group) => {
          if (!Object.hasOwn(item, group)) {
            return false;
          }

          const field = item[group];
          return (
            typeof field === 'string' ||
            (typeof field === 'number' && Number.isFinite(field))
          );
        });
        const valueField = item[valueKey];

        return (
          hasScalarValues &&
          hasGroupValues &&
          Object.hasOwn(item, valueKey) &&
          typeof valueField === 'number' &&
          Number.isFinite(valueField) &&
          valueField >= 0
        );
      })
    );
  }

  private isDataTableRow(value: unknown): value is DataTableRow {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return false;
    }

    return Object.values(value).every(
      (cell) =>
        cell === null ||
        cell === undefined ||
        typeof cell === 'string' ||
        typeof cell === 'boolean' ||
        (typeof cell === 'number' && Number.isFinite(cell)),
    );
  }

  private isValidColumns(value: DataTableColumn[]): boolean {
    return (
      Array.isArray(value) &&
      value.every(
        (column) =>
          typeof column.key === 'string' &&
          column.key.trim().length > 0 &&
          typeof column.label === 'string' &&
          column.label.trim().length > 0 &&
          (column.sortable === undefined || typeof column.sortable === 'boolean'),
      )
    );
  }

  private widgetPlacement(widget: DashboardWidget): DashboardGridPlacement {
    const layout = widget.layout;
    const breakpoint = this.activeBreakpoint();
    const responsivePlacement = breakpoint ? layout?.responsive?.[breakpoint] : undefined;

    return {
      column: responsivePlacement?.column ?? layout?.column,
      row: responsivePlacement?.row ?? layout?.row,
      columnSpan: responsivePlacement?.columnSpan ?? layout?.columnSpan,
      rowSpan: responsivePlacement?.rowSpan ?? layout?.rowSpan,
    };
  }

  private currentColumnCount(): number | null {
    const layout = this.config().layout;
    const breakpoint = this.activeBreakpoint();
    const columns =
      (breakpoint ? layout?.breakpoints?.[breakpoint]?.columns : undefined) ??
      layout?.columns;

    return this.positiveInteger(columns);
  }

  private positiveInteger(value: number | undefined): number | null {
    return Number.isInteger(value) && value !== undefined && value > 0 ? value : null;
  }

  private updateContainerWidth(width: number | undefined): void {
    if (width !== undefined && Number.isFinite(width) && width > 0) {
      this.containerWidth.set(width);
    }
  }
}
