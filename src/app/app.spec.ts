import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
// @ts-expect-error Vitest runs in Node; the browser application omits Node typings.
import { readFileSync } from 'node:fs';
// @ts-expect-error Vitest runs in Node; the browser application omits Node typings.
import { resolve } from 'node:path';
import {
  BarChart,
  DataTable as DataTableComponent,
  DistrictMap,
  type DashboardData,
  type DistrictMapGeoJson,
} from 'dashboard-sdk';
import { vi } from 'vitest';
import { App } from './app';
import { routes } from './app.routes';

interface MockDistrictFeatureLayer {
  districtId: string;
  handlers: Record<string, () => void>;
  on(event: string, handler: () => void): void;
  off(): void;
  bindTooltip(content: HTMLElement): void;
  unbindTooltip(): void;
  setStyle(style: object): void;
}

interface MockDistrictGeoJsonLayer {
  features: MockDistrictFeatureLayer[];
  addTo(map: unknown): MockDistrictGeoJsonLayer;
  eachLayer(callback: (layer: MockDistrictFeatureLayer) => void): void;
  setStyle(style: (feature: { properties: Record<string, unknown> }) => object): void;
  getBounds(): { isValid(): boolean };
  resetStyle(layer: MockDistrictFeatureLayer): void;
  off(): void;
  remove(): void;
}

const chartMocks = vi.hoisted(() => ({
  instances: [] as Array<{
    data: { labels?: unknown[]; datasets: Array<Record<string, unknown>> };
    updateCalls: number;
    update(): void;
    destroy(): void;
    toggleDataVisibility(index: number): void;
  }>,
}));

const districtMapMocks = vi.hoisted(() => ({
  layers: [] as Array<{
    features: Array<{ districtId: string; handlers: Record<string, () => void> }>;
  }>,
}));

const nodeGlobals = globalThis as typeof globalThis & { process: { cwd(): string } };
const districtGeoJsonFixture = JSON.parse(
  readFileSync(resolve(nodeGlobals.process.cwd(), 'public', 'madhya-pradesh.geojson'), 'utf8'),
) as DistrictMapGeoJson;
const dashboardDataFixture = JSON.parse(
  readFileSync(resolve(nodeGlobals.process.cwd(), 'public', 'dashboard-data.json'), 'utf8'),
) as DashboardData;

vi.mock('chart.js/auto', () => ({
  default: class {
    static register(..._components: unknown[]): void {}

    data: { labels?: unknown[]; datasets: Array<Record<string, unknown>> };
    updateCalls = 0;

    constructor(_canvas: HTMLCanvasElement, config: unknown) {
      this.data = (config as {
        data: { labels?: unknown[]; datasets: Array<Record<string, unknown>> };
      }).data;
      chartMocks.instances.push(this);
    }

    update(): void {
      this.updateCalls += 1;
    }

    destroy(): void {}

    toggleDataVisibility(_index: number): void {}
  },
}));

vi.mock('leaflet', () => ({
  map: vi.fn(() => ({
    fitBounds: vi.fn(),
    invalidateSize: vi.fn(),
    off: vi.fn(),
    remove: vi.fn(),
  })),
  geoJSON: vi.fn(
    (
      collection: { features: Array<{ properties: Record<string, unknown> }> },
      options: {
        onEachFeature: (
          feature: { properties: Record<string, unknown> },
          layer: MockDistrictFeatureLayer,
        ) => void;
      },
    ) => {
      const features: MockDistrictFeatureLayer[] = collection.features.map((feature) => {
        const layer: MockDistrictFeatureLayer = {
          districtId: String(feature.properties['dt_code']),
          handlers: {},
          on(event, handler) {
            this.handlers[event] = handler;
          },
          off: vi.fn(),
          bindTooltip: vi.fn(),
          unbindTooltip: vi.fn(),
          setStyle: vi.fn(),
        };
        options.onEachFeature(feature, layer);
        return layer;
      });

      const geoJsonLayer: MockDistrictGeoJsonLayer = {
        features,
        addTo: vi.fn(() => geoJsonLayer),
        eachLayer(callback) {
          features.forEach(callback);
        },
        setStyle: vi.fn(),
        getBounds: () => ({ isValid: () => true }),
        resetStyle: vi.fn(),
        off: vi.fn(),
        remove: vi.fn(),
      };
      districtMapMocks.layers.push(geoJsonLayer);
      return geoJsonLayer;
    },
  ),
}));

describe('App', () => {
  let httpTestingController: HttpTestingController;

  beforeEach(async () => {
    chartMocks.instances.length = 0;
    districtMapMocks.layers.length = 0;
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    })
      .compileComponents();
    httpTestingController = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTestingController.verify();
  });

  async function createLoadedFixture(initialUrl?: string) {
    if (initialUrl) {
      await TestBed.inject(Router).navigateByUrl(initialUrl);
    }

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    httpTestingController.expectOne('/dashboard-data.json').flush(dashboardDataFixture);
    httpTestingController.expectOne('/madhya-pradesh.geojson').flush(districtGeoJsonFixture);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render title', async () => {
    const fixture = await createLoadedFixture();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Universal Dashboard SDK');
  });

  it('should render all three statistic cards with their values', async () => {
    const fixture = await createLoadedFixture();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelectorAll('uds-statistic-card').length).toBe(3);
    expect(compiled.querySelectorAll('uds-dashboard-renderer')).toHaveLength(2);
    expect(compiled.textContent).toContain('Total Licenses');
    expect(compiled.textContent).toContain('6348');
    expect(compiled.textContent).toContain('Pending Applications');
    expect(compiled.textContent).toContain('120');
    expect(compiled.textContent).toContain('Approved Applications');
    expect(compiled.textContent).toContain('5900');
  });

  it('should show dashboard loading state while the API request is pending', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('.dashboard-data-status[role="status"]')?.textContent,
    ).toContain('Loading dashboard data');

    httpTestingController.expectOne('/dashboard-data.json').flush(dashboardDataFixture);
    httpTestingController.expectOne('/madhya-pradesh.geojson').flush(districtGeoJsonFixture);
    fixture.detectChanges();
  });

  it('should render the sample district license chart', async () => {
    const fixture = await createLoadedFixture();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('uds-bar-chart')).not.toBeNull();
    expect(compiled.textContent).toContain('Sample Licenses by District');
    expect(compiled.textContent).toContain('Bhopal');
    expect(compiled.textContent).toContain('1200');
    expect(compiled.textContent).toContain('Indore');
    expect(compiled.textContent).toContain('980');
    expect(compiled.textContent).toContain('Jabalpur');
    expect(compiled.textContent).toContain('760');
    expect(compiled.textContent).toContain('Raisen');
    expect(compiled.textContent).toContain('460');
  });

  it('should map license values to the GeoJSON district codes and show no-data districts', async () => {
    const fixture = await createLoadedFixture();

    const compiled = fixture.nativeElement as HTMLElement;
    const districtMap = fixture.debugElement.query(By.directive(DistrictMap))
      .componentInstance as DistrictMap;
    const districts = districtMap.districts();
    const licensedDistricts = districts.filter((district) => district.value !== null);

    expect(compiled.querySelectorAll('uds-district-map')).toHaveLength(1);
    expect(compiled.querySelector('.statistics-renderer uds-district-map')).not.toBeNull();
    expect(districts).toHaveLength(52);
    expect(
      Object.fromEntries(licensedDistricts.map(({ name, value }) => [name, value])),
    ).toEqual({
      Bhopal: 1200,
      Indore: 980,
      Jabalpur: 760,
      Raisen: 460,
      Seoni: 350,
    });
    expect(
      Object.fromEntries(licensedDistricts.map(({ name, id }) => [name, id])),
    ).toEqual({
      Bhopal: '444',
      Indore: '439',
      Jabalpur: '451',
      Raisen: '446',
      Seoni: '456',
    });
    expect(districts.filter((district) => district.value === null)).toHaveLength(47);
    expect(districts.find((district) => district.name === 'Hoshangabad')?.value).toBeNull();
    expect(compiled.textContent).not.toContain('Synthetic test geometry');
  });

  it('should show a loading state while requesting the GeoJSON asset', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.district-map-status[role="status"]')?.textContent)
      .toContain('Loading district boundaries');
    httpTestingController.expectOne('/dashboard-data.json').flush(dashboardDataFixture);
    httpTestingController.expectOne('/madhya-pradesh.geojson').flush(districtGeoJsonFixture);
    fixture.detectChanges();
  });

  it('should show a clear error state when the GeoJSON request fails', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    httpTestingController.expectOne('/dashboard-data.json').flush(dashboardDataFixture);
    httpTestingController.expectOne('/madhya-pradesh.geojson').flush(null, {
      status: 404,
      statusText: 'Not Found',
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      'District boundaries could not be loaded',
    );
    expect(fixture.nativeElement.querySelector('uds-district-map')).toBeNull();
  });

  it('should display an API error and retry the initial data request', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const initialRequest = httpTestingController.expectOne('/dashboard-data.json');
    httpTestingController.expectOne('/madhya-pradesh.geojson').flush(districtGeoJsonFixture);
    initialRequest.flush(null, { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.dashboard-data-status [role="alert"]')?.textContent).toContain(
      'HTTP 503',
    );
    compiled.querySelector<HTMLButtonElement>('.dashboard-data-retry')?.click();
    fixture.detectChanges();

    const retryRequest = httpTestingController.expectOne('/dashboard-data.json');
    retryRequest.flush(dashboardDataFixture);
    fixture.detectChanges();
    expect(compiled.querySelectorAll('uds-dashboard-renderer')).toHaveLength(2);
  });

  it('preserves selected filters while retrying a failed dashboard data refresh', async () => {
    const fixture = await createLoadedFixture();
    const app = fixture.componentInstance;
    const compiled = fixture.nativeElement as HTMLElement;
    const dropdown = compiled.querySelector<HTMLSelectElement>('uds-dashboard-filters select')!;
    const dateInputs = compiled.querySelectorAll<HTMLInputElement>(
      'uds-dashboard-filters input[type="date"]',
    );

    dropdown.value = 'Indore';
    dropdown.dispatchEvent(new Event('change'));
    dateInputs[0].value = '2026-02-01';
    dateInputs[0].dispatchEvent(new Event('change'));
    dateInputs[1].value = '2026-02-28';
    dateInputs[1].dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const filters = app.dashboardFilterValues();

    app.loadDashboardData();
    fixture.detectChanges();
    const failedRefresh = httpTestingController.expectOne('/dashboard-data.json');
    expect(compiled.querySelector('.dashboard-data-status[role="status"]')?.textContent).toContain(
      'Loading dashboard data',
    );
    expect(compiled.querySelectorAll('uds-dashboard-renderer')).toHaveLength(2);
    failedRefresh.flush(null, { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();

    expect(compiled.querySelector('.dashboard-data-status [role="alert"]')?.textContent).toContain(
      'HTTP 503',
    );
    expect(app.dashboardFilterValues()).toEqual(filters);
    expect(dropdown.value).toBe('Indore');
    expect(dateInputs[0].value).toBe('2026-02-01');
    expect(dateInputs[1].value).toBe('2026-02-28');

    compiled.querySelector<HTMLButtonElement>('.dashboard-data-retry')?.click();
    fixture.detectChanges();
    const retryRequest = httpTestingController.expectOne('/dashboard-data.json');
    expect(app.dashboardFilterValues()).toEqual(filters);
    retryRequest.flush(dashboardDataFixture);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(dropdown.value).toBe('Indore');
    expect(dateInputs[0].value).toBe('2026-02-01');
    expect(dateInputs[1].value).toBe('2026-02-28');
  });

  it('should render the monthly license applications line chart', async () => {
    const fixture = await createLoadedFixture();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('uds-line-chart')).not.toBeNull();
    expect(compiled.textContent).toContain('Monthly License Applications');
    expect(compiled.textContent).toContain('January');
    expect(compiled.textContent).toContain('120');
    expect(compiled.textContent).toContain('February');
    expect(compiled.textContent).toContain('150');
    expect(compiled.textContent).toContain('March');
    expect(compiled.textContent).toContain('135');
    expect(compiled.textContent).toContain('April');
    expect(compiled.textContent).toContain('180');
    expect(compiled.textContent).toContain('May');
    expect(compiled.textContent).toContain('210');
    expect(compiled.textContent).toContain('June');
    expect(compiled.textContent).toContain('195');
  });

  it('should render the license status pie chart with custom colors', async () => {
    const fixture = await createLoadedFixture();

    const compiled = fixture.nativeElement as HTMLElement;
    const chart = compiled.querySelector('uds-pie-chart');
    const slices = compiled.querySelectorAll<SVGPathElement>('uds-pie-chart .pie-chart__slice');

    expect(chart).not.toBeNull();
    expect(compiled.textContent).toContain('License Status Distribution');
    expect(compiled.textContent).toContain('Approved');
    expect(compiled.textContent).toContain('5900');
    expect(compiled.textContent).toContain('Pending');
    expect(compiled.textContent).toContain('120');
    expect(compiled.textContent).toContain('Rejected');
    expect(compiled.textContent).toContain('328');
    expect(slices[0].getAttribute('fill')).toBe('#16a34a');
    expect(slices[1].getAttribute('fill')).toBe('#f59e0b');
    expect(slices[2].getAttribute('fill')).toBe('#dc2626');
  });

  it('should render the district license details table and approved sample rows', async () => {
    const fixture = await createLoadedFixture();

    const compiled = fixture.nativeElement as HTMLElement;
    const table = compiled.querySelector('uds-data-table');
    const tableRows = Array.from(
      compiled.querySelectorAll('uds-data-table tbody tr'),
      (row) =>
        Array.from(row.querySelectorAll('td'), (cell) => cell.textContent?.trim() ?? ''),
    );

    expect(compiled.textContent).toContain('District License Details');
    expect(table).not.toBeNull();
    expect(table?.textContent).toContain('District');
    expect(table?.textContent).toContain('Total Licenses');
    expect(table?.textContent).toContain('Approved');
    expect(table?.textContent).toContain('Pending');
    expect(tableRows).toEqual([
      ['Bhopal', '1200', '1080', '80'],
      ['Indore', '980', '900', '50'],
      ['Jabalpur', '760', '700', '40'],
      ['Raisen', '460', '410', '30'],
      ['Seoni', '350', '310', '25'],
    ]);
  });

  it('should capture and display selected dashboard filter values', async () => {
    const fixture = await createLoadedFixture();

    const compiled = fixture.nativeElement as HTMLElement;
    const dropdown = compiled.querySelector<HTMLSelectElement>('uds-dashboard-filters select');
    expect(compiled.querySelectorAll('uds-dashboard-filters')).toHaveLength(1);
    const dateInputs = compiled.querySelectorAll<HTMLInputElement>(
      'uds-dashboard-filters input[type="date"]',
    );

    expect(dropdown).not.toBeNull();
    expect(dropdown?.textContent).toContain('Bhopal');
    expect(dropdown?.textContent).toContain('Indore');
    expect(dropdown?.textContent).toContain('Jabalpur');
    expect(dropdown?.textContent).toContain('Raisen');
    expect(dropdown?.textContent).toContain('Seoni');
    expect(dateInputs.length).toBe(2);

    dropdown!.value = 'Indore';
    dropdown!.dispatchEvent(new Event('change'));
    dateInputs[0].value = '2026-01-01';
    dateInputs[0].dispatchEvent(new Event('change'));
    dateInputs[1].value = '2026-01-31';
    dateInputs[1].dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(compiled.querySelector('.selected-filters')?.textContent).toContain(
      'District: Indore',
    );
    expect(compiled.querySelector('.selected-filters')?.textContent).toContain(
      'Application date: 2026-01-01 to 2026-01-31',
    );
    expect(
      Array.from(
        compiled.querySelectorAll('.statistics-renderer .statistic-card__value'),
        (value) => value.textContent?.trim(),
      ),
    ).toEqual(['980', '50', '900']);
    expect(compiled.querySelector('.line-chart__empty')?.textContent).toContain(
      'No data available yet.',
    );
    expect(compiled.querySelector('.pie-chart__empty')?.textContent).toContain(
      'No data available yet.',
    );
    expect(
      (fixture.debugElement.query(By.directive(DistrictMap)).componentInstance as DistrictMap)
        .selectedDistrictId(),
    ).toBe('439');
    expect(compiled.querySelector('.bar-chart__legend-button--selected')?.textContent).toContain(
      'Indore',
    );
    expect(
      compiled.querySelector('uds-data-table .data-table__row--selected')?.textContent,
    ).toContain('Indore');
  });

  it('restores validated filter values from URL query parameters on initial load', async () => {
    const fixture = await createLoadedFixture(
      '/?dashboardDistrict=Indore&dashboardDateStart=2026-01-01&dashboardDateEnd=2026-01-31',
    );
    const app = fixture.componentInstance;
    const compiled = fixture.nativeElement as HTMLElement;

    expect(app.dashboardFilterValues()).toEqual({
      district: 'Indore',
      applicationDate: { startDate: '2026-01-01', endDate: '2026-01-31' },
    });
    expect(compiled.querySelector<HTMLSelectElement>('uds-dashboard-filters select')?.value).toBe(
      'Indore',
    );
    expect(
      (fixture.debugElement.query(By.directive(DistrictMap)).componentInstance as DistrictMap)
        .selectedDistrictId(),
    ).toBe('439');
    expect(compiled.querySelector('.bar-chart__legend-button--selected')?.textContent).toContain(
      'Indore',
    );
    expect(
      compiled.querySelector('uds-data-table .data-table__row--selected')?.textContent,
    ).toContain('Indore');
  });

  it('removes invalid dashboard query values while preserving unrelated parameters', async () => {
    const fixture = await createLoadedFixture(
      '/?dashboardDistrict=Unknown&dashboardDateStart=2026-02-31&campaign=summer',
    );
    const router = TestBed.inject(Router);

    expect(fixture.componentInstance.dashboardFilterValues()).toEqual({
      district: null,
      applicationDate: { startDate: null, endDate: null },
    });
    const queryParams = router.parseUrl(router.url).queryParams;
    expect(queryParams['campaign']).toBe('summer');
    expect(queryParams['dashboardDistrict']).toBeUndefined();
    expect(queryParams['dashboardDateStart']).toBeUndefined();
  });

  it('updates filter query parameters and restores previous and next router URLs', async () => {
    const fixture = await createLoadedFixture('/?campaign=summer');
    const compiled = fixture.nativeElement as HTMLElement;
    const router = TestBed.inject(Router);
    const dropdown = compiled.querySelector<HTMLSelectElement>('uds-dashboard-filters select')!;
    const dateInputs = compiled.querySelectorAll<HTMLInputElement>(
      'uds-dashboard-filters input[type="date"]',
    );

    dropdown.value = 'Indore';
    dropdown.dispatchEvent(new Event('change'));
    dateInputs[0].value = '2026-03-01';
    dateInputs[0].dispatchEvent(new Event('change'));
    dateInputs[1].value = '2026-03-31';
    dateInputs[1].dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();
    const indoreUrl = router.url;
    expect(router.parseUrl(indoreUrl).queryParams).toMatchObject({
      campaign: 'summer',
      dashboardDistrict: 'Indore',
      dashboardDateStart: '2026-03-01',
      dashboardDateEnd: '2026-03-31',
    });

    dropdown.value = 'Bhopal';
    dropdown.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(router.parseUrl(router.url).queryParams['dashboardDistrict']).toBe('Bhopal');
    const bhopalUrl = router.url;

    await router.navigateByUrl(indoreUrl);
    fixture.detectChanges();
    expect(router.parseUrl(router.url).queryParams['dashboardDistrict']).toBe('Indore');
    expect(dropdown.value).toBe('Indore');
    expect(dateInputs[0].value).toBe('2026-03-01');
    expect(dateInputs[1].value).toBe('2026-03-31');

    await router.navigateByUrl(bhopalUrl);
    fixture.detectChanges();
    expect(router.parseUrl(router.url).queryParams['dashboardDistrict']).toBe('Bhopal');
    expect(dropdown.value).toBe('Bhopal');
    expect(dateInputs[0].value).toBe('2026-03-01');
    expect(dateInputs[1].value).toBe('2026-03-31');
  });

  it('should synchronize a map click with the dropdown, cards, chart and table', async () => {
    const fixture = await createLoadedFixture();

    const compiled = fixture.nativeElement as HTMLElement;
    const dropdown = compiled.querySelector<HTMLSelectElement>('uds-dashboard-filters select')!;
    const dateInputs = compiled.querySelectorAll<HTMLInputElement>(
      'uds-dashboard-filters input[type="date"]',
    );
    const districtMap = fixture.debugElement.query(By.directive(DistrictMap))
      .componentInstance as DistrictMap;

    dateInputs[0].value = '2026-06-01';
    dateInputs[0].dispatchEvent(new Event('change'));
    dateInputs[1].value = '2026-06-30';
    dateInputs[1].dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const indoreFeature = districtMapMocks.layers[0].features.find(
      (feature) => feature.districtId === '439',
    );
    expect(indoreFeature).toBeDefined();
    indoreFeature!.handlers['click']();
    fixture.detectChanges();

    expect(dropdown.value).toBe('Indore');
    expect(dateInputs[0].value).toBe('2026-06-01');
    expect(dateInputs[1].value).toBe('2026-06-30');
    expect(compiled.querySelector('.selected-filters')?.textContent).toContain('District: Indore');
    expect(
      Array.from(
        compiled.querySelectorAll('.statistics-renderer .statistic-card__value'),
        (value) => value.textContent?.trim(),
      ),
    ).toEqual(['980', '50', '900']);
    expect(compiled.querySelector('.bar-chart__legend-button--selected')?.textContent).toContain(
      'Indore',
    );
    expect(
      compiled.querySelector('uds-data-table .data-table__row--selected')?.textContent,
    ).toContain('Indore');
    expect(districtMap.selectedDistrictId()).toBe('439');
  });

  it('should synchronize selections from the Bar Chart and Data Table', async () => {
    const fixture = await createLoadedFixture();

    const compiled = fixture.nativeElement as HTMLElement;
    const barChart = fixture.debugElement.query(By.directive(BarChart))
      .componentInstance as BarChart;
    const dataTable = fixture.debugElement.query(By.directive(DataTableComponent))
      .componentInstance as DataTableComponent;
    const dropdown = compiled.querySelector<HTMLSelectElement>('uds-dashboard-filters select')!;
    const dateInputs = compiled.querySelectorAll<HTMLInputElement>(
      'uds-dashboard-filters input[type="date"]',
    );

    dateInputs[0].value = '2026-04-01';
    dateInputs[0].dispatchEvent(new Event('change'));
    dateInputs[1].value = '2026-04-30';
    dateInputs[1].dispatchEvent(new Event('change'));
    fixture.detectChanges();

    barChart.selectionChange.emit('Bhopal');
    fixture.detectChanges();

    expect(dropdown.value).toBe('Bhopal');
    expect(dateInputs[0].value).toBe('2026-04-01');
    expect(dateInputs[1].value).toBe('2026-04-30');
    expect(compiled.textContent).toContain('Total Licenses');
    expect(compiled.querySelector('.statistics-renderer')?.textContent).toContain('1200');
    expect(compiled.querySelector('.bar-chart__legend-button--selected')?.textContent).toContain(
      'Bhopal',
    );
    expect(
      compiled.querySelector('uds-data-table .data-table__row--selected')?.textContent,
    ).toContain('Bhopal');
    expect(
      (fixture.debugElement.query(By.directive(DistrictMap)).componentInstance as DistrictMap)
        .selectedDistrictId(),
    ).toBe('444');

    dataTable.rowSelected.emit({
      district: 'Jabalpur',
      totalLicenses: 760,
      approved: 700,
      pending: 40,
    });
    fixture.detectChanges();

    expect(dropdown.value).toBe('Jabalpur');
    expect(dateInputs[0].value).toBe('2026-04-01');
    expect(dateInputs[1].value).toBe('2026-04-30');
    expect(compiled.querySelector('.statistics-renderer')?.textContent).toContain('760');
    expect(compiled.querySelector('.statistics-renderer')?.textContent).toContain('40');
    expect(compiled.querySelector('.statistics-renderer')?.textContent).toContain('700');
    expect(compiled.querySelectorAll('uds-data-table tbody tr').length).toBe(5);
    expect(compiled.querySelector('.bar-chart__legend-button--selected')?.textContent).toContain(
      'Jabalpur',
    );
    expect(
      compiled.querySelector('uds-data-table .data-table__row--selected')?.textContent,
    ).toContain('Jabalpur');
    expect(
      (fixture.debugElement.query(By.directive(DistrictMap)).componentInstance as DistrictMap)
        .selectedDistrictId(),
    ).toBe('451');
  });

  it('should clear district and date selections and restore statewide data', async () => {
    const fixture = await createLoadedFixture('/?campaign=summer');

    const compiled = fixture.nativeElement as HTMLElement;
    const router = TestBed.inject(Router);
    const dropdown = compiled.querySelector<HTMLSelectElement>('uds-dashboard-filters select')!;
    const dates = compiled.querySelectorAll<HTMLInputElement>(
      'uds-dashboard-filters input[type="date"]',
    );

    const bhopalFeature = districtMapMocks.layers[0].features.find(
      (feature) => feature.districtId === '444',
    );
    expect(bhopalFeature).toBeDefined();
    bhopalFeature!.handlers['click']();
    fixture.detectChanges();
    dates[0].value = '2026-01-01';
    dates[0].dispatchEvent(new Event('change'));
    dates[1].value = '2026-01-31';
    dates[1].dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(router.parseUrl(router.url).queryParams).toMatchObject({
      campaign: 'summer',
      dashboardDistrict: 'Bhopal',
      dashboardDateStart: '2026-01-01',
      dashboardDateEnd: '2026-01-31',
    });

    compiled.querySelector<HTMLButtonElement>('.dashboard-filters__clear')?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(dropdown.value).toBe('');
    expect(dates[0].value).toBe('');
    expect(dates[1].value).toBe('');
    expect(compiled.querySelector('.selected-filters')?.textContent).toContain('District: All');
    expect(compiled.querySelector('.statistics-renderer')?.textContent).toContain('6348');
    expect(compiled.querySelector('.statistics-renderer')?.textContent).toContain('120');
    expect(compiled.querySelector('.statistics-renderer')?.textContent).toContain('5900');
    expect(compiled.querySelector('.line-chart__data-summary')?.textContent).toContain(
      'January: 120',
    );
    expect(compiled.querySelector('.pie-chart__legend')?.textContent).toContain('Approved');
    expect(compiled.querySelector('.bar-chart__legend-button--selected')).toBeNull();
    expect(compiled.querySelector('uds-data-table .data-table__row--selected')).toBeNull();
    expect(
      (fixture.debugElement.query(By.directive(DistrictMap)).componentInstance as DistrictMap)
        .selectedDistrictId(),
    ).toBeNull();
    const queryParams = router.parseUrl(router.url).queryParams;
    expect(queryParams['campaign']).toBe('summer');
    expect(queryParams['dashboardDistrict']).toBeUndefined();
    expect(queryParams['dashboardDateStart']).toBeUndefined();
    expect(queryParams['dashboardDateEnd']).toBeUndefined();
  });
});
