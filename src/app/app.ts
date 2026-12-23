import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import {
  DashboardDataService,
  DashboardRenderer,
  type DataTableColumn,
  type DataTableRow,
  type DashboardApiRequestConfig,
  type DashboardConfig,
  type DashboardData,
  type DashboardFilter,
  type DashboardFilterValues,
  type DistrictMapGeoJson,
} from 'dashboard-sdk';

interface DistrictLicenseRow extends DataTableRow {
  district: string;
  totalLicenses: number;
  approved: number;
  pending: number;
}

interface DashboardApiSeries {
  labels: string[];
  values: number[];
}

interface DashboardApiStatistics {
  totalLicenses: number;
  pending: number;
  approved: number;
}

interface DashboardApiResponse extends DashboardData {
  districts: DistrictLicenseRow[];
  statewideStatistics: DashboardApiStatistics;
  monthly: DashboardApiSeries;
  licenseStatus: DashboardApiSeries;
}

const dashboardFilterQueryParams = {
  district: 'dashboardDistrict',
  startDate: 'dashboardDateStart',
  endDate: 'dashboardDateEnd',
} as const;

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [DashboardRenderer],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly dashboardDataService = inject(DashboardDataService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);

  readonly dashboardTheme: NonNullable<DashboardConfig['theme']> = {
    mode: 'dark',
    colors: {
      background: '#0f172a',
      surface: '#1e293b',
      text: '#f8fafc',
      mutedText: '#cbd5e1',
      border: '#334155',
      primary: '#60a5fa',
      error: '#fca5a5',
    },
  };

  readonly dashboardDataRequest: DashboardApiRequestConfig = {
    url: '/dashboard-data.json',
    method: 'GET',
  };
  readonly dashboardApiData = signal<DashboardApiResponse | null>(null);
  readonly dashboardDataLoading = signal(true);
  readonly dashboardDataError = signal<string | null>(null);

  readonly districtTableColumns: DataTableColumn[] = [
    { key: 'district', label: 'District' },
    { key: 'totalLicenses', label: 'Total Licenses' },
    { key: 'approved', label: 'Approved' },
    { key: 'pending', label: 'Pending' },
  ];

  readonly districtMapIdByName: Record<string, string> = {
    Bhopal: '444',
    Indore: '439',
    Jabalpur: '451',
    Raisen: '446',
    Seoni: '456',
  };

  readonly districtMapGeoJson = signal<DistrictMapGeoJson | null>(null);
  readonly districtMapLoading = signal(true);
  readonly districtMapError = signal<string | null>(null);
  readonly districtLicenseRows = computed(() => this.dashboardApiData()?.districts ?? []);
  readonly districtMapValues = computed<Record<string, number | null>>(() =>
    Object.fromEntries(
      this.districtLicenseRows().map((row) => [
        this.districtMapIdByName[row.district],
        row.totalLicenses,
      ]),
    ),
  );

  ngOnInit(): void {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        if (this.dashboardApiData()) {
          this.restoreDashboardFilters(params);
        }
      });

    this.loadDashboardData();

    this.http
      .get<DistrictMapGeoJson>('/madhya-pradesh.geojson')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (geoJson) => {
          this.districtMapGeoJson.set(geoJson);
          this.districtMapLoading.set(false);
        },
        error: () => {
          this.districtMapError.set(
            'District boundaries could not be loaded. Check that the GeoJSON asset is available and try again.',
          );
          this.districtMapLoading.set(false);
        },
      });
  }

  loadDashboardData(): void {
    this.dashboardDataLoading.set(true);
    this.dashboardDataError.set(null);

    this.dashboardDataService
      .load(this.dashboardDataRequest)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          if (!this.isDashboardApiResponse(data)) {
            this.dashboardDataError.set(
              'Dashboard data is invalid. Check that districts, statewide statistics, monthly data and license status data are present.',
            );
            this.dashboardDataLoading.set(false);
            return;
          }

          this.dashboardApiData.set(data);
          this.dashboardDataLoading.set(false);
          afterNextRender(
            () => this.restoreDashboardFilters(this.route.snapshot.queryParamMap),
            { injector: this.injector },
          );
        },
        error: (error: unknown) => {
          this.dashboardDataError.set(this.dashboardDataErrorMessage(error));
          this.dashboardDataLoading.set(false);
        },
      });
  }

  readonly dashboardFilters = computed<DashboardFilter[]>(() => [
    {
      key: 'district',
      label: 'District',
      type: 'dropdown',
      options: this.districtLicenseRows().map((row) => ({
        label: row.district,
        value: row.district,
      })),
      placeholder: 'All districts',
    },
    { key: 'applicationDate', label: 'Application date', type: 'date-range' },
  ]);

  readonly dashboardFilterValues = signal<DashboardFilterValues>({
    district: null,
    applicationDate: { startDate: null, endDate: null },
  });

  readonly selectedDistrict = computed(() => {
    const district = this.dashboardFilterValues()['district'];
    return typeof district === 'string' ? district : null;
  });

  readonly selectedDistrictRow = computed(
    () =>
      this.districtLicenseRows().find((row) => row.district === this.selectedDistrict()) ?? null,
  );

  readonly statistics = computed(() => {
    const data = this.dashboardApiData();
    if (!data) {
      return [];
    }

    const row = this.selectedDistrictRow();

    return row
      ? [
          { title: 'Total Licenses', value: row.totalLicenses },
          { title: 'Pending Applications', value: row.pending },
          { title: 'Approved Applications', value: row.approved },
        ]
      : [
          { title: 'Total Licenses', value: data.statewideStatistics.totalLicenses },
          { title: 'Pending Applications', value: data.statewideStatistics.pending },
          { title: 'Approved Applications', value: data.statewideStatistics.approved },
        ];
  });

  readonly monthlyLineColor = '#7c3aed';
  readonly licenseStatusColors = ['#16a34a', '#f59e0b', '#dc2626'];

  readonly statisticsDashboardConfig = computed<DashboardConfig>(() => {
    const widgets: DashboardConfig['widgets'] = [
      {
        id: 'total-licenses',
        type: 'statistic-card',
        title: 'Total Licenses',
        binding: { value: 'statistics.0' },
      },
      {
        id: 'pending-applications',
        type: 'statistic-card',
        title: 'Pending Applications',
        binding: { value: 'statistics.1' },
      },
      {
        id: 'approved-applications',
        type: 'statistic-card',
        title: 'Approved Applications',
        binding: { value: 'statistics.2' },
      },
    ];

    if (this.districtMapGeoJson()) {
      widgets.push({
        id: 'district-map',
        type: 'district-map',
        title: 'District License Values',
        binding: { geoJson: 'districtMap.geoJson', values: 'districtMap.values' },
        districtIdProperty: 'dt_code',
        districtNameProperty: 'district',
        selection: { filterKey: 'district' },
        layout: { columnSpan: 3 },
      });
    }

    widgets.push(
      {
        id: 'district-licenses',
        type: 'bar-chart',
        title: 'Sample Licenses by District',
        binding: { labels: 'districts.district', values: 'districts.totalLicenses' },
        selection: {
          filterKey: 'district',
          labelField: 'district',
          valueField: 'district',
        },
        layout: { columnSpan: 3 },
      },
      {
        id: 'district-license-details',
        type: 'data-table',
        title: 'District License Details',
        binding: { rows: 'districtRows' },
        columns: this.districtTableColumns,
        rowSelectionKey: 'district',
        selection: {
          filterKey: 'district',
          labelField: 'district',
          valueField: 'district',
        },
        layout: { columnSpan: 3 },
      },
    );

    return {
      title: 'Licensing Operations Dashboard',
      theme: this.dashboardTheme,
      filters: this.dashboardFilters(),
      layout: {
        columns: 1,
        gap: '1rem',
        breakpoints: {
          small: { minWidth: 480, columns: 1 },
          medium: { minWidth: 768, columns: 3 },
        },
      },
      widgets,
    };
  });

  readonly chartsDashboardConfig: DashboardConfig = {
    title: 'Licensing Trends & Analytics Dashboard',
    theme: this.dashboardTheme,
    layout: {
      columns: 1,
      gap: '1.5rem',
      breakpoints: {
        medium: { minWidth: 768, columns: 2 },
      },
    },
    widgets: [
      {
        id: 'monthly-applications',
        type: 'line-chart',
        title: 'Monthly License Applications',
        binding: { labels: 'monthly.labels', values: 'monthly.values' },
        lineColor: this.monthlyLineColor,
      },
      {
        id: 'license-status',
        type: 'pie-chart',
        title: 'License Status Distribution',
        binding: { labels: 'licenseStatus.labels', values: 'licenseStatus.values' },
        sliceColors: this.licenseStatusColors,
      },
    ],
  };

  readonly dashboardRendererData = computed<DashboardData>(() => {
    if (!this.dashboardApiData()) {
      return {};
    }

    return {
      statistics: this.statistics().map(({ value }) => value),
      monthly: this.monthlyChartData(),
      licenseStatus: this.licenseStatusChartData(),
      districts: this.districtLicenseRows(),
      districtRows: this.districtLicenseRows(),
      districtMap: {
        geoJson: this.districtMapGeoJson(),
        values: this.districtMapValues(),
      },
    };
  });

  readonly monthlyChartData = computed(() =>
    this.selectedDistrict()
      ? { labels: [], values: [] }
      : this.dashboardApiData()?.monthly ?? { labels: [], values: [] },
  );

  readonly licenseStatusChartData = computed(() =>
    this.selectedDistrict()
      ? { labels: [], values: [] }
      : this.dashboardApiData()?.licenseStatus ?? { labels: [], values: [] },
  );

  onFiltersChange(values: DashboardFilterValues): void {
    this.dashboardFilterValues.set(values);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: this.dashboardQueryParams(values),
      queryParamsHandling: 'merge',
    });
  }

  selectedFilterValue(key: string): string {
    const value = this.dashboardFilterValues()[key];

    if (typeof value === 'string') {
      return value || 'All';
    }

    if (value && typeof value === 'object') {
      return `${value.startDate ?? 'Not set'} to ${value.endDate ?? 'Not set'}`;
    }

    return 'All';
  }

  private isDashboardApiResponse(data: DashboardData): data is DashboardApiResponse {
    const districts = data['districts'];
    const statewideStatistics = data['statewideStatistics'];
    const monthly = data['monthly'];
    const licenseStatus = data['licenseStatus'];

    return (
      Array.isArray(districts) &&
      districts.every((row) => this.isDistrictLicenseRow(row)) &&
      this.isRecord(statewideStatistics) &&
      this.isFiniteNumber(statewideStatistics['totalLicenses']) &&
      this.isFiniteNumber(statewideStatistics['pending']) &&
      this.isFiniteNumber(statewideStatistics['approved']) &&
      this.isDashboardApiSeries(monthly) &&
      this.isDashboardApiSeries(licenseStatus)
    );
  }

  private isDistrictLicenseRow(value: unknown): value is DistrictLicenseRow {
    if (!this.isRecord(value)) {
      return false;
    }

    const district = value['district'];
    return (
      typeof district === 'string' &&
      district.trim().length > 0 &&
      Object.hasOwn(this.districtMapIdByName, district) &&
      this.isFiniteNumber(value['totalLicenses']) &&
      this.isFiniteNumber(value['approved']) &&
      this.isFiniteNumber(value['pending'])
    );
  }

  private isDashboardApiSeries(value: unknown): value is DashboardApiSeries {
    return (
      this.isRecord(value) &&
      Array.isArray(value['labels']) &&
      value['labels'].every((label) => typeof label === 'string') &&
      Array.isArray(value['values']) &&
      value['values'].every((item) => this.isFiniteNumber(item)) &&
      value['labels'].length === value['values'].length
    );
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private isFiniteNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
  }

  private dashboardDataErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      return error.status === 0
        ? 'Dashboard data request failed because of a network error.'
        : `Dashboard data request failed (HTTP ${error.status}).`;
    }

    if (error instanceof Error) {
      return `Dashboard data response is invalid: ${error.message}`;
    }

    return 'Dashboard data could not be loaded.';
  }

  private restoreDashboardFilters(params: ParamMap): void {
    const rawDistrict = params.get(dashboardFilterQueryParams.district);
    const rawStartDate = params.get(dashboardFilterQueryParams.startDate);
    const rawEndDate = params.get(dashboardFilterQueryParams.endDate);
    const district =
      rawDistrict !== null &&
      this.districtLicenseRows().some((row) => row.district === rawDistrict)
        ? rawDistrict
        : null;
    const startDate = this.validDateQueryParam(rawStartDate) ? rawStartDate : null;
    const endDate = this.validDateQueryParam(rawEndDate) ? rawEndDate : null;

    this.dashboardFilterValues.set({
      district,
      applicationDate: { startDate, endDate },
    });

    const invalidParams: Record<string, null> = {};
    if (rawDistrict !== null && district === null) {
      invalidParams[dashboardFilterQueryParams.district] = null;
    }
    if (rawStartDate !== null && startDate === null) {
      invalidParams[dashboardFilterQueryParams.startDate] = null;
    }
    if (rawEndDate !== null && endDate === null) {
      invalidParams[dashboardFilterQueryParams.endDate] = null;
    }
    if (Object.keys(invalidParams).length > 0) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: invalidParams,
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  private dashboardQueryParams(values: DashboardFilterValues): Record<string, string | null> {
    const district = values['district'];
    const dateRange = values['applicationDate'];
    const startDate =
      typeof dateRange === 'object' && dateRange !== null ? dateRange.startDate : null;
    const endDate =
      typeof dateRange === 'object' && dateRange !== null ? dateRange.endDate : null;

    return {
      [dashboardFilterQueryParams.district]:
        typeof district === 'string' && district.length > 0 ? district : null,
      [dashboardFilterQueryParams.startDate]:
        this.validDateQueryParam(startDate) ? startDate : null,
      [dashboardFilterQueryParams.endDate]:
        this.validDateQueryParam(endDate) ? endDate : null,
    };
  }

  private validDateQueryParam(value: string | null): value is string {
    if (value === null || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }

    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }

  private setSelectedDistrict(district: string): void {
    this.dashboardFilterValues.update((values) => ({ ...values, district }));
  }
}
