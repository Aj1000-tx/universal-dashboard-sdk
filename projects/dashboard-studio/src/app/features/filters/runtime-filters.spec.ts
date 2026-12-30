import type { DashboardFilter, DashboardWidget } from 'dashboard-sdk';
import { runtimeFilters } from '../questions/live-questions';

describe('live filter mappings', () => {
  const definitions: DashboardFilter[] = [
    { key: 'district', type: 'text', label: 'District', required: true },
    { key: 'range', type: 'date-range', label: 'Dates' },
  ];
  const widget: DashboardWidget = {
    id: 'table', title: 'Sales', type: 'data-table', binding: { rows: 'data' },
    columns: [{ key: 'sales', label: 'Sales' }],
    filterMappings: [
      { filterKey: 'district', target: 'query', field: 'district', op: 'eq' },
      { filterKey: 'range', target: 'field', field: 'date', op: 'gte', filterField: 'startDate' },
      { filterKey: 'range', target: 'field', field: 'date', op: 'lte', filterField: 'endDate' },
    ],
  };

  it('blocks missing required inputs and reversed ranges', () => {
    expect(runtimeFilters(widget, definitions, {}).error).toContain('District');
    expect(runtimeFilters(widget, definitions, {
      district: 'East', range: { startDate: '2026-12-02', endDate: '2026-12-01' },
    }).error).toBeTruthy();
  });

  it('passes only connected values and skips optional blank bounds', () => {
    expect(runtimeFilters(widget, definitions, {
      district: 'East', range: { startDate: '2026-12-02', endDate: null }, unrelated: 'unused',
    })).toEqual({
      parameters: { district: 'East' },
      filters: [{ column: 'date', op: 'gte', value: '2026-12-02' }],
    });
  });
});
