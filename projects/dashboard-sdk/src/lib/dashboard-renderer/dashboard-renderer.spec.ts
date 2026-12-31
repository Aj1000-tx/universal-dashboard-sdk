import { migrateDashboardConfig } from '../dashboard-config/dashboard-config.validation';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { afterEach, vi } from 'vitest';
import type { DashboardConfig, DashboardData } from '../dashboard-config/dashboard-config';
import { AreaChart } from '../area-chart/area-chart';
import { BarChart } from '../bar-chart/bar-chart';
import { DoughnutChart } from '../doughnut-chart/doughnut-chart';
import { DataTable } from '../data-table/data-table';
import { Heatmap } from '../heatmap/heatmap';
import { HorizontalBarChart } from '../horizontal-bar-chart/horizontal-bar-chart';
import { LineChart } from '../line-chart/line-chart';
import { PieChart } from '../pie-chart/pie-chart';
import { RadarChart } from '../radar-chart/radar-chart';
import { ScatterPlot } from '../scatter-plot/scatter-plot';
import { Treemap } from '../treemap/treemap';
import { DashboardFilters, type DashboardFilterValues } from '../dashboard-filters/dashboard-filters';
import { DistrictMap, type DistrictMapGeoJson } from '../district-map/district-map';
import { DashboardRenderer, type DashboardRendererSelection } from './dashboard-renderer';

interface MockDistrictMapFeatureLayer {
  districtId: string;
  handlers: Record<string, () => void>;
  on(event: string, handler: () => void): void;
  off(): void;
  bindTooltip(content: HTMLElement, options?: Record<string, unknown>): void;
  unbindTooltip(): void;
  setTooltipContent(content: HTMLElement): void;
  openTooltip(): void;
  closeTooltip(): void;
  setStyle(style: object): void;
}

interface MockDistrictMapLayer {
  features: MockDistrictMapFeatureLayer[];
  addTo(map: MockLeafletMap): MockDistrictMapLayer;
  eachLayer(callback: (layer: MockDistrictMapFeatureLayer) => void): void;
  setStyle(style: (feature: { properties: Record<string, unknown> }) => object): void;
  getBounds(): { isValid(): boolean };
  off(): void;
  remove(): void;
}

interface MockLeafletMap {
  fitBounds: ReturnType<typeof vi.fn>;
  invalidateSize: ReturnType<typeof vi.fn>;
  off: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
}

interface MockChartData {
  labels?: unknown[] | null;
  datasets: Array<Record<string, unknown>>;
}

interface MockChartInstance {
  type: string;
  data: MockChartData;
  options?: Record<string, unknown>;
  updateCalls: number;
  destroyCalls: number;
  hiddenIndices: Set<number>;
  visibility: Map<number, boolean>;
  update(): void;
  destroy(): void;
  toggleDataVisibility(index: number): void;
  setDatasetVisibility(index: number, visible: boolean): void;
}

interface MockChartConfiguration {
  type?: string;
  data: MockChartData;
  options?: Record<string, unknown>;
}

const chartMocks = vi.hoisted(() => ({
  instances: [] as MockChartInstance[],
}));

const leafletMocks = vi.hoisted(() => ({
  maps: [] as MockLeafletMap[],
  layers: [] as MockDistrictMapLayer[],
}));

vi.mock('chart.js/auto', () => ({
  default: class {
    static register(..._items: unknown[]): void {}

    type: string;
    data: MockChartData;
    options?: Record<string, unknown>;
    updateCalls = 0;
    destroyCalls = 0;
    hiddenIndices = new Set<number>();
    visibility = new Map<number, boolean>();

    constructor(_canvas: HTMLCanvasElement, config: MockChartConfiguration) {
      this.type = config.type ?? '';
      this.data = config.data;
      this.options = config.options;
      chartMocks.instances.push(this);
    }

    update(): void {
      this.updateCalls += 1;
    }

    destroy(): void {
      this.destroyCalls += 1;
    }

    toggleDataVisibility(index: number): void {
      if (this.hiddenIndices.has(index)) {
        this.hiddenIndices.delete(index);
      } else {
        this.hiddenIndices.add(index);
      }
    }

    setDatasetVisibility(index: number, visible: boolean): void {
      this.visibility.set(index, visible);
    }
  },
}));

vi.mock('leaflet', () => ({
  map: vi.fn(() => {
    const map: MockLeafletMap = {
      fitBounds: vi.fn(),
      invalidateSize: vi.fn(),
      off: vi.fn(),
      remove: vi.fn(),
    };
    leafletMocks.maps.push(map);
    return map;
  }),
  geoJSON: vi.fn(
    (
      collection: { features: Array<{ properties: Record<string, unknown> }> },
      options: {
        onEachFeature: (
          feature: { properties: Record<string, unknown> },
          layer: MockDistrictMapFeatureLayer,
        ) => void;
      },
    ) => {
      const features = collection.features.map((feature) => {
        const layer: MockDistrictMapFeatureLayer = {
          districtId: String(
            feature.properties['dt_code'] ??
              feature.properties['code'] ??
              feature.properties['id'] ??
              '',
          ),
          handlers: {},
          on(event, handler) {
            this.handlers[event] = handler;
          },
          off: vi.fn(),
          bindTooltip: vi.fn(),
          unbindTooltip: vi.fn(),
          setTooltipContent: vi.fn(),
          openTooltip: vi.fn(),
          closeTooltip: vi.fn(),
          setStyle: vi.fn(),
        };
        options.onEachFeature(feature, layer);
        return layer;
      });

      const geoJsonLayer: MockDistrictMapLayer = {
        features,
        addTo: vi.fn(() => geoJsonLayer),
        eachLayer(callback) {
          features.forEach(callback);
        },
        setStyle: vi.fn(),
        getBounds: () => ({ isValid: () => true }),
        off: vi.fn(),
        remove: vi.fn(),
      };
      leafletMocks.layers.push(geoJsonLayer);
      return geoJsonLayer;
    },
  ),
}));

describe('DashboardRenderer', () => {
  let fixture: ComponentFixture<DashboardRenderer>;

  const config: DashboardConfig = {
    title: 'Licensing Dashboard',
    description: 'Licenses and district totals',
    widgets: [
      {
        id: 'licenses-total',
        type: 'statistic-card',
        title: 'Total Licenses',
        subtitle: 'Across all districts',
        binding: { value: 'summary.totalLicenses' },
      },
      {
        id: 'district-table',
        type: 'data-table',
        title: 'District Details',
        binding: { rows: 'districts' },
        columns: [
          { key: 'name', label: 'District' },
          { key: 'licenses', label: 'Licenses' },
        ],
        pageSize: 5,
      },
    ],
  };

  const data: DashboardData = {
    summary: { totalLicenses: 1200 },
    districts: [
      { name: 'Bhopal', licenses: 600 },
      { name: 'Indore', licenses: 600 },
    ],
  };

  beforeEach(async () => {
    chartMocks.instances.length = 0;
    leafletMocks.maps.length = 0;
    leafletMocks.layers.length = 0;
    await TestBed.configureTestingModule({
      imports: [DashboardRenderer],
    }).compileComponents();

    fixture = TestBed.createComponent(DashboardRenderer);
    fixture.componentRef.setInput('config', config);
    fixture.componentRef.setInput('data', data);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('scopes widget styles to stable IDs and drops unsafe or reset overrides', () => {
    const widget = config.widgets[0];
    const render = (style: typeof widget.style) => {
      fixture.componentRef.setInput('config', {
        ...config, layout: { rowHeight: 70, rowSpacing: 0, padding: 12 },
        widgets: [{ ...widget, style }, config.widgets[1]],
      });
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('article');
    };
    const [first, second] = render({ textColor: '#abc', padding: 0, shadow: 'none' });
    expect(first.dataset['widgetId']).toBe(widget.id);
    expect(first.style.getPropertyValue('--uds-dashboard-text')).toBe('#abc');
    expect(first.style.getPropertyValue('--uds-widget-padding')).toBe('0px');
    expect(first.style.getPropertyValue('--uds-widget-shadow')).toBe('none');
    expect(second.style.getPropertyValue('--uds-dashboard-text')).toBe('');
    expect(first.parentElement?.style.gridAutoRows).toBe('minmax(70px, auto)');
    expect(first.parentElement?.style.getPropertyValue('--uds-row-spacing')).toBe('0px');
    render({ textColor: 'url(bad)', padding: -10 });
    expect(first.style.getPropertyValue('--uds-dashboard-text')).toBe('');
    expect(first.style.getPropertyValue('--uds-widget-padding')).toBe('');
    expect(first.style.getPropertyValue('--uds-widget-shadow')).toBe('');
  });

  it('renders the dashboard heading and resolves card and table bindings', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const renderer = element.querySelector<HTMLElement>('.dashboard-renderer');
    expect(renderer?.dataset['theme']).toBe('light');
    expect(renderer?.style.getPropertyValue('--uds-dashboard-background')).toBe('transparent');
    expect(renderer?.style.getPropertyValue('--uds-dashboard-surface')).toBe('#ffffff');
    expect(renderer?.style.getPropertyValue('--uds-dashboard-text')).toBe('#0f172a');
    expect(element.querySelector('h1')?.textContent).toContain('Licensing Dashboard');
    expect(element.querySelector('uds-dashboard-filters')).toBeNull();
    expect(element.querySelector('.dashboard-renderer__description')?.textContent).toContain(
      'Licenses and district totals',
    );

    const statistic = element.querySelector('uds-statistic-card');
    expect(statistic?.querySelector('.statistic-card__title')?.textContent).toContain(
      'Total Licenses',
    );
    expect(statistic?.querySelector('.statistic-card__value')?.textContent).toContain('1200');
    expect(statistic?.querySelector('.statistic-card__subtitle')?.textContent).toContain(
      'Across all districts',
    );

    const table = element.querySelector('uds-data-table');
    expect(element.querySelector('.dashboard-renderer__widget-title')?.textContent).toContain(
      'District Details',
    );
    expect(table?.querySelector('thead')?.textContent).toContain('District');
    expect(table?.querySelector('tbody')?.textContent).toContain('Bhopal');
    expect(table?.querySelector('tbody')?.textContent).toContain('600');
  });

  it('applies dark theme defaults and custom color tokens on the renderer root', () => {
    fixture.componentRef.setInput('config', { ...config, theme: { mode: 'dark' } });
    fixture.detectChanges();

    let renderer = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '.dashboard-renderer',
    );
    expect(renderer?.dataset['theme']).toBe('dark');
    expect(renderer?.style.getPropertyValue('--uds-dashboard-background')).toBe('#0f172a');
    expect(renderer?.style.getPropertyValue('--uds-dashboard-surface')).toBe('#1e293b');
    expect(renderer?.style.getPropertyValue('--uds-dashboard-text')).toBe('#f8fafc');

    fixture.componentRef.setInput('config', {
      ...config,
      theme: {
        mode: 'dark',
        colors: {
          background: '#101820',
          surface: '#1b2733',
          text: '#f5f7fa',
          mutedText: '#b8c2cc',
          border: '#3a4652',
          primary: '#69a7ff',
          error: '#ff8b8b',
        },
      },
    });
    fixture.detectChanges();

    renderer = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '.dashboard-renderer',
    );
    expect(renderer?.dataset['theme']).toBe('dark');
    expect(renderer?.style.getPropertyValue('--uds-dashboard-background')).toBe('#101820');
    expect(renderer?.style.getPropertyValue('--uds-dashboard-surface')).toBe('#1b2733');
    expect(renderer?.style.getPropertyValue('--uds-dashboard-text')).toBe('#f5f7fa');
    expect(renderer?.style.getPropertyValue('--uds-dashboard-muted-text')).toBe('#b8c2cc');
    expect(renderer?.style.getPropertyValue('--uds-dashboard-border')).toBe('#3a4652');
    expect(renderer?.style.getPropertyValue('--uds-dashboard-primary')).toBe('#69a7ff');
    expect(renderer?.style.getPropertyValue('--uds-dashboard-error')).toBe('#ff8b8b');
  });

  it('renders configured filters and forwards complete controlled filter values', () => {
    fixture.componentRef.setInput('config', {
      ...config,
      filters: [
        {
          key: 'district',
          label: 'District',
          type: 'dropdown',
          options: [
            { label: 'Bhopal', value: 'bhopal' },
            { label: 'Indore', value: 'indore' },
          ],
          placeholder: 'All districts',
        },
        { key: 'applicationDate', label: 'Application date', type: 'date-range' },
      ],
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('uds-dashboard-filters')).toHaveLength(1);
    const filterComponent = fixture.debugElement.query(
      By.directive(DashboardFilters),
    ).componentInstance as DashboardFilters;
    const dropdown = element.querySelector<HTMLSelectElement>('uds-dashboard-filters select')!;
    const dateInputs = element.querySelectorAll<HTMLInputElement>(
      'uds-dashboard-filters input[type="date"]',
    );
    expect(dropdown.value).toBe('');
    expect(dateInputs[0].value).toBe('');
    expect(dateInputs[1].value).toBe('');

    fixture.componentRef.setInput('filterValues', {
      district: 'indore',
      applicationDate: { startDate: '2026-03-01', endDate: '2026-03-31' },
    });
    fixture.detectChanges();

    expect(filterComponent.values()).toEqual({
      district: 'indore',
      applicationDate: { startDate: '2026-03-01', endDate: '2026-03-31' },
    });
    expect(filterComponent.selectedValues()).toEqual({
      district: 'indore',
      applicationDate: { startDate: '2026-03-01', endDate: '2026-03-31' },
    });
    expect(dropdown.value).toBe('indore');
    expect(dateInputs[0].value).toBe('2026-03-01');
    expect(dateInputs[1].value).toBe('2026-03-31');

    const emittedValues: DashboardFilterValues[] = [];
    fixture.componentInstance.filterValuesChange.subscribe((values) => emittedValues.push(values));

    dropdown.value = 'bhopal';
    dropdown.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(emittedValues[0]).toEqual({
      district: 'bhopal',
      applicationDate: { startDate: '2026-03-01', endDate: '2026-03-31' },
    });

    dateInputs[0].value = '2026-04-01';
    dateInputs[0].dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(emittedValues[1]).toEqual({
      district: 'bhopal',
      applicationDate: { startDate: '2026-04-01', endDate: '2026-03-31' },
    });

    element.querySelector<HTMLButtonElement>('.dashboard-filters__clear')?.click();
    fixture.detectChanges();
    expect(emittedValues[2]).toEqual({
      district: null,
      applicationDate: { startDate: null, endDate: null },
    });

    fixture.componentRef.setInput('filterValues', {
      district: 'indore',
      applicationDate: { startDate: '2026-05-01', endDate: null },
    });
    fixture.detectChanges();
    expect(dropdown.value).toBe('indore');
    expect(dateInputs[0].value).toBe('2026-05-01');
    expect(dateInputs[1].value).toBe('');
  });

  it('does not render a filter component for an empty filter list', () => {
    fixture.componentRef.setInput('config', { ...config, filters: [] });
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('uds-dashboard-filters')).toBeNull();
  });

  it('shows clear widget-level errors for missing and invalid data', () => {
    fixture.componentRef.setInput('config', {
      ...config,
      widgets: [
        {
          id: 'missing-value',
          type: 'statistic-card',
          title: 'Missing value',
          binding: { value: 'summary.unknown' },
        },
        {
          id: 'invalid-table',
          type: 'data-table',
          binding: { rows: 'districts' },
          columns: [{ key: 'name', label: 'District' }],
        },
      ],
    });
    fixture.componentRef.setInput('data', {
      summary: { totalLicenses: 1200 },
      districts: { name: 'Not an array' },
    });
    fixture.detectChanges();

    const errors = (fixture.nativeElement as HTMLElement).querySelectorAll('[role="alert"]');
    expect(errors).toHaveLength(2);
    expect(errors[0].textContent).toContain('Data path "summary.unknown" was not found.');
    expect(errors[1].textContent).toContain(
      'Data path "districts" must resolve to an array of table rows',
    );
  });

  it('rejects unsafe data paths and non-finite statistic values', () => {
    fixture.componentRef.setInput('config', {
      ...config,
      widgets: [
        {
          id: 'unsafe-path',
          type: 'statistic-card',
          title: 'Unsafe path',
          binding: { value: 'summary.__proto__.value' },
        },
        {
          id: 'non-finite',
          type: 'statistic-card',
          title: 'Non-finite',
          binding: { value: 'summary.totalLicenses' },
        },
      ],
    });
    fixture.componentRef.setInput('data', {
      summary: { totalLicenses: Number.POSITIVE_INFINITY },
    });
    fixture.detectChanges();

    const errors = (fixture.nativeElement as HTMLElement).querySelectorAll('[role="alert"]');
    expect(errors).toHaveLength(2);
    expect(errors[0].textContent).toContain('Data path "summary.__proto__.value" is invalid.');
    expect(errors[1].textContent).toContain(
      'Data path "summary.totalLicenses" must resolve to a finite number.',
    );
  });

  it('respects widget visibility and shows the appropriate empty states', () => {
    fixture.componentRef.setInput('config', { ...config, widgets: [] });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'No widgets are configured for this dashboard.',
    );

    fixture.componentRef.setInput('config', {
      ...config,
      widgets: [{ ...config.widgets[0], visible: false }],
    });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'No visible widgets are configured for this dashboard.',
    );
    expect((fixture.nativeElement as HTMLElement).querySelector('uds-statistic-card')).toBeNull();
  });

  it('renders a district map with bound inputs and synchronizes filter selection', () => {
    const geoJson: DistrictMapGeoJson = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { code: 'D1', name: 'North' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 1],
                [0, 0],
              ],
            ],
          },
        },
        {
          type: 'Feature',
          properties: { code: 'D2', name: 'South' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [2, 2],
                [3, 2],
                [3, 3],
                [2, 3],
                [2, 2],
              ],
            ],
          },
        },
      ],
    };
    const colors = ['#dbeafe', '#2563eb'];
    fixture.componentRef.setInput('config', {
      ...config,
      layout: { columns: 2 },
      widgets: [
        {
          id: 'district-map',
          type: 'district-map',
          title: 'District Values',
          binding: { geoJson: 'map.geoJson', values: 'map.values' },
          districtIdProperty: 'code',
          districtNameProperty: 'name',
          colors,
          noDataColor: '#dddddd',
          selection: { filterKey: 'district' },
          layout: { columnSpan: 2 },
        },
      ],
    });
    fixture.componentRef.setInput('data', {
      map: { geoJson, values: { D1: 12, D2: null } },
    });
    fixture.componentRef.setInput('filterValues', {
      district: 'South',
      applicationDate: { startDate: '2026-03-01', endDate: '2026-03-31' },
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const map = fixture.debugElement.query(By.directive(DistrictMap)).componentInstance as DistrictMap;
    expect(element.querySelector('uds-district-map')).not.toBeNull();
    expect(map.title()).toBe('District Values');
    expect(map.geoJson()).toBe(geoJson);
    expect(map.values()).toEqual({ D1: 12, D2: null });
    expect(map.districtIdProperty()).toBe('code');
    expect(map.districtNameProperty()).toBe('name');
    expect(map.colors()).toEqual(colors);
    expect(map.noDataColor()).toBe('#dddddd');
    expect(map.selectedDistrictId()).toBe('D2');
    expect(
      element.querySelector<HTMLElement>('.dashboard-renderer__widget')?.style.gridColumn,
    ).toBe('span 2');

    const emittedValues: DashboardFilterValues[] = [];
    fixture.componentInstance.filterValuesChange.subscribe((values) => emittedValues.push(values));
    leafletMocks.layers[0].features[0].handlers['click']();

    expect(emittedValues).toEqual([
      {
        district: 'North',
        applicationDate: { startDate: '2026-03-01', endDate: '2026-03-31' },
      },
    ]);

    fixture.componentRef.setInput('filterValues', emittedValues[0]);
    fixture.detectChanges();
    expect(map.selectedDistrictId()).toBe('D1');
    expect(leafletMocks.maps[0].fitBounds).toHaveBeenCalledTimes(1);
  });

  it('shows map binding and validation errors without preventing other widgets', () => {
    const geoJson: DistrictMapGeoJson = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { code: 'D1', name: 'North' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 1],
                [0, 0],
              ],
            ],
          },
        },
      ],
    };
    fixture.componentRef.setInput('config', {
      ...config,
      widgets: [
        {
          id: 'missing-map-data',
          type: 'district-map',
          title: 'Missing map data',
          binding: { geoJson: 'missing.geoJson', values: 'map.values' },
          districtIdProperty: 'code',
          districtNameProperty: 'name',
        },
        {
          id: 'malformed-geojson',
          type: 'district-map',
          title: 'Malformed GeoJSON',
          binding: { geoJson: 'map.malformed', values: 'map.values' },
          districtIdProperty: 'code',
          districtNameProperty: 'name',
        },
        {
          id: 'invalid-values',
          type: 'district-map',
          title: 'Invalid map values',
          binding: { geoJson: 'map.geoJson', values: 'map.invalidValues' },
          districtIdProperty: 'code',
          districtNameProperty: 'name',
        },
        {
          id: 'valid-statistic',
          type: 'statistic-card',
          title: 'Still available',
          binding: { value: 'summary.total' },
        },
      ],
    });
    fixture.componentRef.setInput('data', {
      map: {
        geoJson,
        malformed: { type: 'FeatureCollection', features: [{ type: 'Feature' }] },
        values: { D1: 10 },
        invalidValues: { D1: Number.POSITIVE_INFINITY },
      },
      summary: { total: 25 },
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const errors = element.querySelectorAll('[role="alert"]');
    expect(errors).toHaveLength(3);
    expect(errors[0].textContent).toContain('Data path "missing.geoJson" was not found.');
    expect(errors[1].textContent).toContain('valid GeoJSON FeatureCollection');
    expect(errors[2].textContent).toContain('known district IDs mapped to finite numbers or null');
    expect(element.querySelector('uds-statistic-card')?.textContent).toContain('25');
    expect(leafletMocks.maps).toHaveLength(0);
  });

  it('passes an empty FeatureCollection through to the District Map empty state', () => {
    fixture.componentRef.setInput('config', {
      ...config,
      widgets: [
        {
          id: 'empty-map',
          type: 'district-map',
          title: 'Empty District Map',
          binding: { geoJson: 'map.geoJson', values: 'map.values' },
        },
      ],
    });
    fixture.componentRef.setInput('data', {
      map: { geoJson: { type: 'FeatureCollection', features: [] }, values: {} },
    });
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('uds-district-map')).not.toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'No district data available yet.',
    );
    expect(leafletMocks.maps).toHaveLength(0);
  });

  it('shows a placeholder for genuinely unsupported widget types', () => {
    const unsupportedWidget = {
      id: 'future-chart',
      type: 'future-chart',
      title: 'Future Chart',
    } as unknown as DashboardConfig['widgets'][number];
    fixture.componentRef.setInput('config', {
      ...config,
      widgets: [unsupportedWidget],
    });
    fixture.detectChanges();

    const placeholder = (fixture.nativeElement as HTMLElement).querySelector(
      '.dashboard-renderer__unsupported',
    );
    expect(placeholder?.getAttribute('data-widget-type')).toBe('future-chart');
    expect(placeholder?.textContent).toContain('not supported by this renderer yet');
  });

  it('renders legacy chart palettes and migrates them without splitting CSS functions', () => {
    const binding = { labels: 'report.labels', values: 'report.values' };
    const legacy = { ...config, widgets: [
      { type: 'bar-chart', id: 'b', title: 'Bars', binding, barColors: ' #112233, , #445566 ' },
      { type: 'pie-chart', id: 'p', title: 'Pie', binding, sliceColors: 'rgb(1, 2, 3), #445566' },
      { type: 'line-chart', id: 'l', title: 'Line', binding, seriesColors: '#abcdef, #123456' }
    ] };
    fixture.componentRef.setInput('config', legacy);
    fixture.componentRef.setInput('data', { report: { labels: ['A','B'], values: [1,2] } });
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.directive(BarChart)).componentInstance.barColors()).toEqual(['#112233','#445566']);
    expect(fixture.debugElement.query(By.directive(PieChart)).componentInstance.sliceColors()).toEqual(['rgb(1, 2, 3)','#445566']);
    expect(fixture.debugElement.query(By.directive(LineChart)).componentInstance.lineColor()).toBe('#abcdef');
    const migrated = migrateDashboardConfig(legacy);
    expect(migrated.config?.widgets).toMatchObject([
      {barColors:['#112233','#445566']}, {sliceColors:['rgb(1, 2, 3)','#445566']}, {seriesColors:['#abcdef','#123456']}
    ]);
    expect(legacy.widgets[0].barColors).toBe(' #112233, , #445566 ');
  });

  it('renders all six charts with bound data, configured colors, and responsive placement', () => {
    fixture.componentRef.setInput('config', {
      ...config,
      layout: { columns: 3 },
      widgets: [
        {
          id: 'licenses-bar',
          type: 'bar-chart',
          title: 'Bar',
          binding: { labels: 'report.labels', values: 'report.values' },
          barColors: ['#dc2626', '#16a34a'],
          layout: { columnSpan: 2 },
          selection: { filterKey: 'district' },
        },
        {
          id: 'licenses-horizontal',
          type: 'horizontal-bar-chart',
          title: 'Horizontal',
          binding: { labels: 'report.labels', values: 'report.values' },
          barColors: '#2563eb',
        },
        {
          id: 'licenses-line',
          type: 'line-chart',
          title: 'Line',
          binding: { labels: 'report.labels', values: 'report.values' },
          lineColor: '#7c3aed',
        },
        {
          id: 'licenses-area',
          type: 'area-chart',
          title: 'Area',
          binding: { labels: 'report.labels', values: 'report.values' },
          lineColor: '#16a34a',
          fillColor: 'rgba(22, 163, 74, 0.2)',
        },
        {
          id: 'licenses-pie',
          type: 'pie-chart',
          title: 'Pie',
          binding: { labels: 'report.labels', values: 'report.values' },
          sliceColors: ['#f59e0b', '#ef4444'],
        },
        {
          id: 'licenses-doughnut',
          type: 'doughnut-chart',
          title: 'Doughnut',
          binding: { labels: 'report.labels', values: 'report.values' },
          sliceColors: ['#8b5cf6', '#06b6d4'],
        },
      ],
    });
    fixture.componentRef.setInput('data', {
      report: { labels: ['North', 'South'], values: [12, 8] },
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('uds-bar-chart')).not.toBeNull();
    expect(element.querySelector('uds-horizontal-bar-chart')).not.toBeNull();
    expect(element.querySelector('uds-line-chart')).not.toBeNull();
    expect(element.querySelector('uds-area-chart')).not.toBeNull();
    expect(element.querySelector('uds-pie-chart')).not.toBeNull();
    expect(element.querySelector('uds-doughnut-chart')).not.toBeNull();
    expect(chartMocks.instances).toHaveLength(6);

    const bar = fixture.debugElement.query(By.directive(BarChart)).componentInstance as BarChart;
    const horizontal = fixture.debugElement.query(
      By.directive(HorizontalBarChart),
    ).componentInstance as HorizontalBarChart;
    const line = fixture.debugElement.query(By.directive(LineChart)).componentInstance as LineChart;
    const area = fixture.debugElement.query(By.directive(AreaChart)).componentInstance as AreaChart;
    const pie = fixture.debugElement.query(By.directive(PieChart)).componentInstance as PieChart;
    const doughnut = fixture.debugElement.query(
      By.directive(DoughnutChart),
    ).componentInstance as DoughnutChart;

    expect(bar.title()).toBe('Bar');
    expect(bar.labels()).toEqual(['North', 'South']);
    expect(bar.values()).toEqual([12, 8]);
    expect(bar.barColors()).toEqual(['#dc2626', '#16a34a']);
    expect(horizontal.title()).toBe('Horizontal');
    expect(horizontal.labels()).toEqual(['North', 'South']);
    expect(horizontal.values()).toEqual([12, 8]);
    expect(horizontal.barColors()).toBe('#2563eb');
    expect(line.title()).toBe('Line');
    expect(line.labels()).toEqual(['North', 'South']);
    expect(line.values()).toEqual([12, 8]);
    expect(line.lineColor()).toBe('#7c3aed');
    expect(area.title()).toBe('Area');
    expect(area.labels()).toEqual(['North', 'South']);
    expect(area.values()).toEqual([12, 8]);
    expect(area.lineColor()).toBe('#16a34a');
    expect(area.fillColor()).toBe('rgba(22, 163, 74, 0.2)');
    expect(pie.title()).toBe('Pie');
    expect(pie.labels()).toEqual(['North', 'South']);
    expect(pie.values()).toEqual([12, 8]);
    expect(pie.sliceColors()).toEqual(['#f59e0b', '#ef4444']);
    expect(doughnut.title()).toBe('Doughnut');
    expect(doughnut.labels()).toEqual(['North', 'South']);
    expect(doughnut.values()).toEqual([12, 8]);
    expect(doughnut.sliceColors()).toEqual(['#8b5cf6', '#06b6d4']);
    expect(
      element.querySelector<HTMLElement>('.dashboard-renderer__widget')?.style.gridColumn,
    ).toBe('span 2');
  });

  it('updates local bar highlights and emits renderer selection events', () => {
    fixture.componentRef.setInput('config', {
      ...config,
      widgets: [
        {
          id: 'licenses-bar',
          type: 'bar-chart',
          title: 'Bar',
          binding: { labels: 'report.labels', values: 'report.values' },
        },
        {
          id: 'licenses-horizontal',
          type: 'horizontal-bar-chart',
          title: 'Horizontal',
          binding: { labels: 'report.labels', values: 'report.values' },
        },
      ],
    });
    fixture.componentRef.setInput('data', {
      report: { labels: ['North', 'South'], values: [12, 8] },
    });
    fixture.detectChanges();

    const bar = fixture.debugElement.query(By.directive(BarChart)).componentInstance as BarChart;
    const horizontal = fixture.debugElement.query(
      By.directive(HorizontalBarChart),
    ).componentInstance as HorizontalBarChart;
    const selections: DashboardRendererSelection[] = [];
    fixture.componentInstance.widgetSelection.subscribe((selection) =>
      selections.push(selection),
    );

    bar.selectionChange.emit('South');
    horizontal.selectionChange.emit('North');
    fixture.detectChanges();

    expect(bar.selectedLabel()).toBe('South');
    expect(horizontal.selectedLabel()).toBe('North');
    expect(
      fixture.debugElement
        .query(By.directive(BarChart))
        .nativeElement.querySelector('.bar-chart__legend-button--selected'),
    ).not.toBeNull();
    expect(
      fixture.debugElement
        .query(By.directive(HorizontalBarChart))
        .nativeElement.querySelector('.horizontal-bar-chart__legend-button--selected'),
    ).not.toBeNull();
    expect(selections).toEqual([
      { widgetId: 'licenses-bar', label: 'South' },
      { widgetId: 'licenses-horizontal', label: 'North' },
    ]);
  });

  it('synchronizes mapped chart and table selection with external filters', () => {
    fixture.componentRef.setInput('config', {
      ...config,
      widgets: [
        {
          id: 'district-chart',
          type: 'bar-chart',
          title: 'Districts',
          binding: { labels: 'districts.name', values: 'districts.licenses' },
          selection: {
            filterKey: 'district',
            labelField: 'name',
            valueField: 'code',
          },
        },
        {
          id: 'district-table',
          type: 'data-table',
          binding: { rows: 'districts' },
          columns: [
            { key: 'name', label: 'District' },
            { key: 'code', label: 'Code' },
          ],
          rowSelectionKey: 'name',
          selection: {
            filterKey: 'district',
            labelField: 'name',
            valueField: 'code',
          },
        },
      ],
    });
    fixture.componentRef.setInput('data', {
      districts: [
        { name: 'Bhopal', code: 444, licenses: 1200 },
        { name: 'Indore', code: 439, licenses: 980 },
      ],
    });
    fixture.componentRef.setInput('filterValues', {
      district: '439',
      applicationDate: { startDate: '2026-03-01', endDate: '2026-03-31' },
    });
    fixture.detectChanges();

    const bar = fixture.debugElement.query(By.directive(BarChart)).componentInstance as BarChart;
    const table = fixture.debugElement.query(By.directive(DataTable))
      .componentInstance as DataTable;

    expect(bar.selectedLabel()).toBe('Indore');
    expect(table.selectedRowKey()).toBe('Indore');
    expect(
      fixture.nativeElement.querySelector('.data-table__row--selected')?.textContent,
    ).toContain('Indore');
  });

  it('emits mapped chart and table selections while preserving other filter values', () => {
    fixture.componentRef.setInput('config', {
      ...config,
      widgets: [
        {
          id: 'district-chart',
          type: 'bar-chart',
          title: 'Districts',
          binding: { labels: 'districts.name', values: 'districts.licenses' },
          selection: {
            filterKey: 'district',
            labelField: 'name',
            valueField: 'code',
          },
        },
        {
          id: 'district-table',
          type: 'data-table',
          binding: { rows: 'districts' },
          columns: [
            { key: 'name', label: 'District' },
            { key: 'code', label: 'Code' },
          ],
          rowSelectionKey: 'name',
          selection: {
            filterKey: 'district',
            labelField: 'name',
            valueField: 'code',
          },
        },
      ],
    });
    fixture.componentRef.setInput('data', {
      districts: [
        { name: 'Bhopal', code: 444, licenses: 1200 },
        { name: 'Indore', code: 439, licenses: 980 },
      ],
    });
    const dateRange = { startDate: '2026-03-01', endDate: '2026-03-31' };
    fixture.componentRef.setInput('filterValues', {
      district: '439',
      applicationDate: dateRange,
    });
    fixture.detectChanges();

    const filterChanges: DashboardFilterValues[] = [];
    fixture.componentInstance.filterValuesChange.subscribe((values) => filterChanges.push(values));

    const chartClick = chartMocks.instances[0]?.options?.['onClick'];
    expect(typeof chartClick).toBe('function');
    if (typeof chartClick !== 'function') {
      throw new Error('Bar chart click handler was not initialized.');
    }
    chartClick({}, [{ index: 0 }]);
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector('uds-data-table tbody tr')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();

    expect(filterChanges).toEqual([
      { district: '444', applicationDate: dateRange },
      { district: '444', applicationDate: dateRange },
    ]);
  });

  it('shows widget-level errors for missing, mismatched, invalid, and negative chart data', () => {
    fixture.componentRef.setInput('config', {
      ...config,
      widgets: [
        {
          id: 'missing-labels',
          type: 'bar-chart',
          title: 'Missing labels',
          binding: { labels: 'missing.labels', values: 'report.values' },
        },
        {
          id: 'mismatched',
          type: 'line-chart',
          title: 'Mismatched',
          binding: { labels: 'report.labels', values: 'report.shortValues' },
        },
        {
          id: 'invalid-labels',
          type: 'area-chart',
          title: 'Invalid labels',
          binding: { labels: 'report.badLabels', values: 'report.values' },
        },
        {
          id: 'negative-pie',
          type: 'pie-chart',
          title: 'Negative pie',
          binding: { labels: 'report.labels', values: 'report.negativeValues' },
        },
        {
          id: 'invalid-doughnut',
          type: 'doughnut-chart',
          title: 'Invalid doughnut',
          binding: { labels: 'report.labels', values: 'report.nonFiniteValues' },
        },
      ],
    });
    fixture.componentRef.setInput('data', {
      report: {
        labels: ['North', 'South'],
        values: [12, 8],
        shortValues: [12],
        badLabels: [1, 'South'],
        negativeValues: [-1, 8],
        nonFiniteValues: [12, Number.NaN],
      },
    });
    fixture.detectChanges();

    const errors = (fixture.nativeElement as HTMLElement).querySelectorAll('[role="alert"]');
    expect(errors).toHaveLength(5);
    expect(errors[0].textContent).toContain('Data path "missing.labels" was not found.');
    expect(errors[1].textContent).toContain('Line chart labels and values must have the same');
    expect(errors[2].textContent).toContain('Area chart labels must resolve to an array of strings');
    expect(errors[3].textContent).toContain('Pie chart values must be non-negative numbers');
    expect(errors[4].textContent).toContain(
      'Doughnut chart values must resolve to an array of finite numbers',
    );
    expect(chartMocks.instances).toHaveLength(0);
  });

  it('renders scatter, radar, heatmap, and treemap with resolved bindings and configured inputs', () => {
    fixture.componentRef.setInput('config', {
      ...config,
      layout: { columns: 3 },
      widgets: [
        {
          id: 'scatter',
          type: 'scatter-plot',
          title: 'Scatter',
          binding: { datasets: 'visual.scatterDatasets' },
          layout: { columnSpan: 2 },
        },
        {
          id: 'radar',
          type: 'radar-chart',
          title: 'Radar',
          binding: { labels: 'visual.labels', datasets: 'visual.radarDatasets' },
        },
        {
          id: 'heatmap',
          type: 'heatmap',
          title: 'Heatmap',
          binding: {
            rows: 'visual.rows',
            columns: 'visual.columns',
            values: 'visual.heatmapValues',
          },
          colors: ['#ffffff', '#2563eb'],
        },
        {
          id: 'treemap',
          type: 'treemap',
          title: 'Treemap',
          binding: { data: 'visual.treemapItems' },
          groups: ['department', 'district'],
          valueKey: 'count',
          colors: ['#16a34a', '#7c3aed'],
        },
      ],
    });
    fixture.componentRef.setInput('data', {
      visual: {
        scatterDatasets: [
          { label: 'Applications', color: '#2563eb', points: [{ x: 10, y: 20 }] },
        ],
        labels: ['Applications', 'Approvals'],
        radarDatasets: [
          { label: 'Bhopal', color: '#16a34a', values: [80, 65] },
        ],
        rows: ['Bhopal', 'Indore'],
        columns: ['January', 'February'],
        heatmapValues: [
          [10, null],
          [20, 30],
        ],
        treemapItems: [
          { department: 'Licensing', district: 'Bhopal', count: 40 },
          { department: 'Licensing', district: 'Indore', count: 30 },
        ],
      },
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('uds-scatter-plot')).not.toBeNull();
    expect(element.querySelector('uds-radar-chart')).not.toBeNull();
    expect(element.querySelector('uds-heatmap')).not.toBeNull();
    expect(element.querySelector('uds-treemap')).not.toBeNull();
    expect(chartMocks.instances).toHaveLength(4);

    const scatter = fixture.debugElement.query(
      By.directive(ScatterPlot),
    ).componentInstance as ScatterPlot;
    const radar = fixture.debugElement.query(By.directive(RadarChart)).componentInstance as RadarChart;
    const heatmap = fixture.debugElement.query(By.directive(Heatmap)).componentInstance as Heatmap;
    const treemap = fixture.debugElement.query(By.directive(Treemap)).componentInstance as Treemap;

    expect(scatter.title()).toBe('Scatter');
    expect(scatter.datasets()).toEqual([
      { label: 'Applications', color: '#2563eb', points: [{ x: 10, y: 20 }] },
    ]);
    expect(radar.title()).toBe('Radar');
    expect(radar.labels()).toEqual(['Applications', 'Approvals']);
    expect(radar.datasets()).toEqual([
      { label: 'Bhopal', color: '#16a34a', values: [80, 65] },
    ]);
    expect(heatmap.title()).toBe('Heatmap');
    expect(heatmap.rows()).toEqual(['Bhopal', 'Indore']);
    expect(heatmap.columns()).toEqual(['January', 'February']);
    expect(heatmap.values()).toEqual([
      [10, null],
      [20, 30],
    ]);
    expect(heatmap.colors()).toEqual(['#ffffff', '#2563eb']);
    expect(treemap.title()).toBe('Treemap');
    expect(treemap.data()).toEqual([
      { department: 'Licensing', district: 'Bhopal', count: 40 },
      { department: 'Licensing', district: 'Indore', count: 30 },
    ]);
    expect(treemap.groups()).toEqual(['department', 'district']);
    expect(treemap.valueKey()).toBe('count');
    expect(treemap.colors()).toEqual(['#16a34a', '#7c3aed']);
    expect(
      element.querySelector<HTMLElement>('.dashboard-renderer__widget')?.style.gridColumn,
    ).toBe('span 2');
  });

  it('keeps valid widgets rendering when another visualization has a missing binding', () => {
    fixture.componentRef.setInput('config', {
      ...config,
      widgets: [
        {
          id: 'missing-scatter',
          type: 'scatter-plot',
          title: 'Missing Scatter Data',
          binding: { datasets: 'visual.missingDatasets' },
        },
        {
          id: 'valid-treemap',
          type: 'treemap',
          title: 'Valid Treemap',
          binding: { data: 'visual.treemapItems' },
          groups: ['department'],
          valueKey: 'count',
        },
      ],
    });
    fixture.componentRef.setInput('data', {
      visual: {
        treemapItems: [{ department: 'Licensing', count: 12 }],
      },
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Data path "visual.missingDatasets" was not found.',
    );
    expect(element.querySelector('uds-scatter-plot')).toBeNull();
    expect(element.querySelector('uds-treemap')).not.toBeNull();
    expect(chartMocks.instances).toHaveLength(1);
  });

  it('shows widget-level errors for malformed scatter, radar, heatmap, and treemap data', () => {
    fixture.componentRef.setInput('config', {
      ...config,
      widgets: [
        {
          id: 'invalid-scatter',
          type: 'scatter-plot',
          title: 'Invalid Scatter',
          binding: { datasets: 'visual.scatterDatasets' },
        },
        {
          id: 'invalid-radar',
          type: 'radar-chart',
          title: 'Invalid Radar',
          binding: { labels: 'visual.labels', datasets: 'visual.radarDatasets' },
        },
        {
          id: 'invalid-heatmap',
          type: 'heatmap',
          title: 'Invalid Heatmap',
          binding: {
            rows: 'visual.rows',
            columns: 'visual.columns',
            values: 'visual.heatmapValues',
          },
        },
        {
          id: 'invalid-treemap',
          type: 'treemap',
          title: 'Invalid Treemap',
          binding: { data: 'visual.treemapItems' },
          groups: ['department'],
          valueKey: 'count',
        },
        {
          id: 'valid-statistic',
          type: 'statistic-card',
          title: 'Still available',
          binding: { value: 'summary.total' },
        },
      ],
    });
    fixture.componentRef.setInput('data', {
      visual: {
        scatterDatasets: [
          { label: 'Applications', color: '#2563eb', points: [{ x: Number.NaN, y: 20 }] },
        ],
        labels: ['Applications', 'Approvals'],
        radarDatasets: [{ label: 'Bhopal', color: '#16a34a', values: [80] }],
        rows: ['Bhopal', 'Indore'],
        columns: ['January', 'February'],
        heatmapValues: [[10, 20]],
        treemapItems: [{ department: 'Licensing', count: -1 }],
      },
      summary: { total: 25 },
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const errors = element.querySelectorAll('[role="alert"]');
    expect(errors).toHaveLength(4);
    expect(errors[0].textContent).toContain('finite x and y coordinates');
    expect(errors[1].textContent).toContain('finite values matching the label count');
    expect(errors[2].textContent).toContain('matrix matching the row and column labels');
    expect(errors[3].textContent).toContain('finite non-negative values');
    expect(element.querySelector('uds-statistic-card')?.textContent).toContain('25');
    expect(chartMocks.instances).toHaveLength(0);
  });

  it('passes valid empty datasets through to each visualization empty state', () => {
    fixture.componentRef.setInput('config', {
      ...config,
      widgets: [
        {
          id: 'empty-scatter',
          type: 'scatter-plot',
          title: 'Empty Scatter',
          binding: { datasets: 'visual.scatterDatasets' },
        },
        {
          id: 'empty-radar',
          type: 'radar-chart',
          title: 'Empty Radar',
          binding: { labels: 'visual.labels', datasets: 'visual.radarDatasets' },
        },
        {
          id: 'empty-heatmap',
          type: 'heatmap',
          title: 'Empty Heatmap',
          binding: { rows: 'visual.rows', columns: 'visual.columns', values: 'visual.values' },
        },
        {
          id: 'empty-treemap',
          type: 'treemap',
          title: 'Empty Treemap',
          binding: { data: 'visual.treemapItems' },
          groups: ['department'],
          valueKey: 'count',
        },
      ],
    });
    fixture.componentRef.setInput('data', {
      visual: {
        scatterDatasets: [],
        labels: [],
        radarDatasets: [],
        rows: [],
        columns: [],
        values: [],
        treemapItems: [],
      },
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.scatter-plot__empty')).not.toBeNull();
    expect(element.querySelector('.radar-chart__empty')).not.toBeNull();
    expect(element.querySelector('.heatmap__empty')).not.toBeNull();
    expect(element.querySelector('.treemap__empty')).not.toBeNull();
    expect(chartMocks.instances).toHaveLength(4);
  });

  it('applies configured responsive columns and widget placements, then disconnects its observer', () => {
    let observer: MockResizeObserver | undefined;
    class MockResizeObserver {
      private readonly callback: ResizeObserverCallback;
      readonly observe = vi.fn();
      readonly disconnect = vi.fn();

      constructor(callback: ResizeObserverCallback) {
        this.callback = callback;
        observer = this;
      }

      trigger(width: number): void {
        const entry = { contentRect: { width, height: 400 } } as ResizeObserverEntry;
        this.callback([entry], this as unknown as ResizeObserver);
      }
    }
    vi.stubGlobal('ResizeObserver', MockResizeObserver);

    fixture.componentRef.setInput('config', {
      ...config,
      layout: {
        columns: 2,
        gap: '1.5rem',
        breakpoints: {
          small: { minWidth: 320, columns: 1 },
          medium: { minWidth: 600, columns: 3 },
        },
      },
      widgets: [
        {
          ...config.widgets[0],
          layout: {
            columnSpan: 1,
            responsive: {
              medium: { column: 2, columnSpan: 2 },
            },
          },
        },
      ],
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const grid = element.querySelector<HTMLElement>('.dashboard-renderer__grid');
    const widget = element.querySelector<HTMLElement>('.dashboard-renderer__widget');
    expect(grid?.style.gridTemplateColumns).toContain('repeat(2');
    expect(grid?.style.gap).toBe('1.5rem');

    observer?.trigger(400);
    fixture.detectChanges();
    expect(grid?.style.gridTemplateColumns).toContain('repeat(1');

    observer?.trigger(800);
    fixture.detectChanges();
    expect(grid?.style.gridTemplateColumns).toContain('repeat(3');
    expect(widget?.style.gridColumn).toBe('2 / span 2');

    fixture.destroy();
    expect(observer?.disconnect).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
