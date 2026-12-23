import { describe, expect, it } from 'vitest';
import {
  DASHBOARD_CONFIG_EXTENSION_MAX_DEPTH,
  DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES,
  DASHBOARD_CONFIG_SCHEMA_VERSION,
  type DashboardConfig,
  type DashboardData,
  type DashboardWidget,
} from './dashboard-config';

const widgetConfigurations: DashboardWidget[] = [
  {
    id: 'licenses-total',
    type: 'statistic-card',
    title: 'Total Licenses',
    binding: { value: 'summary.totalLicenses' },
  },
  {
    id: 'licenses-bar',
    type: 'bar-chart',
    title: 'Licenses by District',
    binding: { labels: 'districts.name', values: 'districts.totalLicenses' },
    selection: { filterKey: 'districtId', valueField: 'id', labelField: 'name' },
  },
  {
    id: 'licenses-horizontal',
    type: 'horizontal-bar-chart',
    title: 'Horizontal Licenses by District',
    binding: { labels: 'districts.name', values: 'districts.totalLicenses' },
  },
  {
    id: 'licenses-area',
    type: 'area-chart',
    title: 'Monthly Licenses',
    binding: { labels: 'monthly.labels', values: 'monthly.values' },
  },
  {
    id: 'licenses-line',
    type: 'line-chart',
    title: 'Monthly Trend',
    binding: { labels: 'monthly.labels', values: 'monthly.values' },
  },
  {
    id: 'license-status-pie',
    type: 'pie-chart',
    title: 'License Status',
    binding: { labels: 'status.labels', values: 'status.values' },
  },
  {
    id: 'license-status-doughnut',
    type: 'doughnut-chart',
    title: 'License Status Breakdown',
    binding: { labels: 'status.labels', values: 'status.values' },
  },
  {
    id: 'application-scatter',
    type: 'scatter-plot',
    title: 'Applications',
    binding: { datasets: 'applications.scatterDatasets' },
  },
  {
    id: 'district-radar',
    type: 'radar-chart',
    title: 'District Performance',
    binding: { labels: 'radar.labels', datasets: 'radar.datasets' },
  },
  {
    id: 'district-heatmap',
    type: 'heatmap',
    title: 'Monthly Applications by District',
    binding: {
      rows: 'heatmap.rows',
      columns: 'heatmap.columns',
      values: 'heatmap.values',
    },
  },
  {
    id: 'license-treemap',
    type: 'treemap',
    title: 'Licenses by Division',
    binding: { data: 'districts' },
    groups: ['division', 'name'],
    valueKey: 'totalLicenses',
  },
  {
    id: 'district-table',
    type: 'data-table',
    title: 'District Details',
    binding: { rows: 'districts' },
    columns: [{ key: 'name', label: 'District' }],
    rowSelectionKey: 'id',
    selection: { filterKey: 'districtId', valueField: 'id' },
  },
  {
    id: 'district-map',
    type: 'district-map',
    title: 'District Map',
    binding: { geoJson: 'map.geoJson', values: 'map.values' },
    districtIdProperty: 'id',
    districtNameProperty: 'name',
    selection: { filterKey: 'districtId' },
  },
];

const dashboardConfig: DashboardConfig = {
  title: 'Licensing Dashboard',
  description: 'Applications and licenses by district',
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
  layout: {
    columns: 12,
    gap: '1rem',
    breakpoints: {
      small: { minWidth: 480, columns: 4 },
      medium: { minWidth: 768, columns: 8 },
      large: { minWidth: 1200, columns: 12 },
    },
  },
  filters: [
    {
      key: 'districtId',
      label: 'District',
      type: 'dropdown',
      options: [{ label: 'Bhopal', value: 'district-bhopal' }],
    },
  ],
  widgets: [
    {
      ...widgetConfigurations[0],
      layout: {
        columnSpan: 3,
        responsive: { small: { columnSpan: 4 }, large: { columnSpan: 3 } },
      },
    },
    ...widgetConfigurations.slice(1),
  ],
};

const dashboardData: DashboardData = {
  summary: { totalLicenses: 1200 },
  districts: [{ id: 'district-bhopal', name: 'Bhopal', totalLicenses: 1200 }],
};

describe('DashboardConfig types', () => {
  it('accepts every supported widget type with its specific configuration', () => {
    expect(dashboardConfig.widgets.map((widget) => widget.type)).toEqual([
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
    ]);
  });

  it('keeps configuration JSON-serializable and host data separate', () => {
    expect(JSON.parse(JSON.stringify(dashboardConfig))).toEqual(dashboardConfig);
    expect(dashboardData['districts']).toEqual([
      { id: 'district-bhopal', name: 'Bhopal', totalLicenses: 1200 },
    ]);
  });

  it('accepts light and dark themes with optional serializable color tokens', () => {
    const lightConfig: DashboardConfig = {
      title: 'Light Dashboard',
      theme: { mode: 'light' },
      widgets: [],
    };
    const darkConfig: DashboardConfig = {
      title: 'Dark Dashboard',
      theme: { mode: 'dark', colors: { primary: '#69a7ff' } },
      widgets: [],
    };

    expect(JSON.parse(JSON.stringify(lightConfig))).toEqual(lightConfig);
    expect(JSON.parse(JSON.stringify(darkConfig))).toEqual(darkConfig);
    expect(dashboardConfig.theme?.colors).toEqual({
      background: '#101820',
      surface: '#1b2733',
      text: '#f5f7fa',
      mutedText: '#b8c2cc',
      border: '#3a4652',
      primary: '#69a7ff',
      error: '#ff8b8b',
    });
  });

  it('keeps dataSources and dataMappings optional and JSON-serializable', () => {
    const multiSourceConfig: DashboardConfig = {
      title: 'Multi-Source Licensing Dashboard',
      dataSources: [
        {
          id: 'summary',
          request: { url: '/api/summary', method: 'GET', responsePath: 'result' },
        },
        {
          id: 'districts',
          request: {
            url: '/api/districts/query',
            method: 'POST',
            body: { activeOnly: true },
          },
        },
      ],
      dataMappings: [
        {
          targetPath: 'summary.totalLicenses',
          sourceId: 'summary',
          sourcePath: 'totals.licenses',
        },
        {
          targetPath: 'districts',
          sourceId: 'districts',
          sourcePath: 'items',
        },
      ],
      widgets: [],
    };

    expect(dashboardConfig.dataSources).toBeUndefined();
    expect(dashboardConfig.dataMappings).toBeUndefined();
    expect(JSON.parse(JSON.stringify(multiSourceConfig))).toEqual(multiSourceConfig);
  });

  it('keeps filterBindings optional and JSON-serializable on dataSources', () => {
    const configWithFilterBindings: DashboardConfig = {
      title: 'Filtered Multi-Source Dashboard',
      filters: [
        {
          key: 'district',
          label: 'District',
          type: 'dropdown',
          options: [{ label: 'Bhopal', value: 'Bhopal' }],
        },
        {
          key: 'applicationDate',
          label: 'Application Date',
          type: 'date-range',
        },
      ],
      dataSources: [
        {
          id: 'summary',
          request: { url: '/api/summary', method: 'GET' },
          filterBindings: [
            { filterKey: 'district', target: 'query', paramName: 'district' },
            {
              filterKey: 'applicationDate',
              filterField: 'startDate',
              target: 'query',
              paramName: 'from',
            },
            {
              filterKey: 'applicationDate',
              filterField: 'endDate',
              target: 'query',
              paramName: 'to',
            },
          ],
        },
        {
          id: 'districts',
          request: { url: '/api/districts/query', method: 'POST', body: { activeOnly: true } },
          filterBindings: [
            { filterKey: 'district', target: 'body', paramName: 'filters.district' },
          ],
        },
      ],
      widgets: [],
    };

    expect(JSON.parse(JSON.stringify(configWithFilterBindings))).toEqual(
      configWithFilterBindings,
    );
  });
});

describe('DashboardConfig v1 contract', () => {
  it('exposes the documented v1 contract constants', () => {
    expect(DASHBOARD_CONFIG_SCHEMA_VERSION).toBe(1);
    expect(DASHBOARD_CONFIG_EXTENSION_MAX_DEPTH).toBe(8);
    expect(DASHBOARD_CONFIG_EXTENSION_MAX_SERIALIZED_BYTES).toBe(65536);
  });

  it('serializes schemaVersion and namespaced root/widget extensions', () => {
    const config: DashboardConfig = {
      schemaVersion: DASHBOARD_CONFIG_SCHEMA_VERSION,
      title: 'Versioned dashboard',
      widgets: [
        {
          id: 'stat',
          type: 'statistic-card',
          title: 'Total',
          binding: { value: 'summary.total' },
          extensions: {
            'com.example.studio': {
              pinned: true,
              nested: { labels: ['a', 'b'], metadata: { source: 'editor' } },
            },
          },
        },
      ],
      extensions: {
        'com.example.studio': { canvasZoom: 1, grid: { snap: true } },
        'com.example.vendor': null,
      },
    };

    expect(JSON.parse(JSON.stringify(config))).toEqual(config);
  });

  it('keeps unversioned configs assignable without schemaVersion or extensions', () => {
    const legacy: DashboardConfig = {
      title: 'Legacy dashboard',
      widgets: [
        {
          id: 'stat',
          type: 'statistic-card',
          title: 'Total',
          binding: { value: 'summary.total' },
        },
      ],
    };

    expect(legacy.schemaVersion).toBeUndefined();
    expect(legacy.extensions).toBeUndefined();
    expect(legacy.widgets[0].extensions).toBeUndefined();
    expect(JSON.parse(JSON.stringify(legacy))).toEqual(legacy);
  });
});
