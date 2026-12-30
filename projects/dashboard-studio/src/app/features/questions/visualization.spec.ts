import { validateDashboardConfig } from 'dashboard-sdk';
import { numeric, questionData, questionId, types, visualization, type Result } from './visualization';

const id = 'a'.repeat(32);
const result: Result = {
  columns: [{ name: 'district', type: 'text' }, { name: 'total', type: 'number' }],
  rows: [{ district: 'North', total: '123.45' }], scope: 'database',
};

describe('Question bindings', () => {
  it('supports all seven visualizations without embedding rows in configuration', () => {
    for (const type of types) {
      const widget = visualization(result, id, type, 'Sales', 0, 1)!;
      expect(questionId(widget)).toBe(id);
      expect(validateDashboardConfig({ title: 'Test', widgets: [widget] }).valid).toBe(true);
      expect(JSON.stringify(widget)).not.toContain('North');
    }
    expect(questionData(result)).toMatchObject({
      labels0: ['North'], values1: [123.45], scalar1: 123.45,
      rows: [{ c0: 'North', c1: '123.45' }],
    });
  });

  it('rejects incompatible numbers, categories, card sizes and pie values', () => {
    const multiple = { ...result, rows: [...result.rows, ...result.rows] };
    expect(visualization(multiple, id, 'statistic-card', '', 0, 1)).toBeNull();
    expect(visualization(result, id, 'line-chart', '', 1, 1)).toBeNull();
    expect(visualization(result, id, 'bar-chart', '', 1, 0)).toBeNull();
    for (const total of [-1, 0, null, 'NaN']) {
      const invalid = { ...result, rows: [{ district: 'North', total }] };
      expect(visualization(invalid, id, 'pie-chart', '', 0, 1)).toBeNull();
    }
    expect(numeric({ ...result, rows: [] }, 1)).toBe(false);
  });
});
