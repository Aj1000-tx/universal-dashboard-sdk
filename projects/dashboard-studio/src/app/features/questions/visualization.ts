import type { DashboardData, DashboardWidget } from 'dashboard-sdk';

export interface Result {
  connection?: string;
  dataset?: string;
  question?: string;
  columns: { name: string; type: string }[];
  rows: Record<string, string | number | boolean | null>[];
  scope: 'database' | 'bounded-api';
  input_rows?: number;
  sql?: string;
}

export const types = ['statistic-card', 'bar-chart', 'horizontal-bar-chart', 'line-chart',
  'area-chart', 'pie-chart', 'doughnut-chart', 'data-table'] as const;
export type Visualization = typeof types[number];

export function questionId(widget: DashboardWidget): string | undefined {
  return Object.entries(widget.binding ?? {}).filter(([key]) => key !== 'sqlQuery').map(([,path]) =>
    typeof path === 'string' ? /^q([a-f0-9]{32}(?:_[a-f0-9]{32})?)\./.exec(path)?.[1] : undefined).find(Boolean);
}

// Keep environment-specific snapshot provenance out of saved and exported JSON.
export function labelSnapshot(widget: DashboardWidget): DashboardWidget {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="card-mode"]');
  if (!meta?.content || !meta.dataset['question'] ||
      questionId(widget)?.split('_')[0] !== meta.dataset['question']) return widget;
  return { ...widget, title: (widget.title || 'Metabase') + ' | ' + meta.content };
}

export function numeric(result: Result, index: number): boolean {
  const column = result.columns[index];
  return column?.type === 'number' && result.rows.length > 0 && result.rows.every(row => {
    const value = row[column.name];
    return (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') &&
      Number.isFinite(Number(value));
  });
}

export function questionData(result: Result): DashboardData {
  const data: DashboardData = {
    rows: result.rows.map(row => Object.fromEntries(result.columns.map((c, i) => ['c' + i, row[c.name]]))),
  };
  result.columns.forEach((column, index) => {
    const values = result.rows.map(row => row[column.name]);
    data['labels' + index] = values.map(value => String(value ?? '(null)'));
    if (numeric(result, index)) {
      data['multi' + index] = data['values' + index] = values.map(Number);
      if (values.length === 1) data['scalar' + index] = Number(values[0]);
    }
  });
  return data;
}

export function visualization(result: Result, id: string, type: Visualization, title: string,
                              label: number, value: number, multi = false): DashboardWidget | null {
  const prefix = 'q' + id + '.';
  const base = { id: 'preview', title: title.trim() || 'Question result' };
  if (type === 'data-table') {
    return { ...base, type, binding: { rows: prefix + 'rows' },
      columns: result.columns.map((c, i) => ({ key: 'c' + i, label: c.name, sortable: true })) };
  }
  if (!numeric(result, value)) return null;
  if (type === 'statistic-card') {
    return result.rows.length === 1 ? { ...base, type, binding: { value: prefix + 'scalar' + value } } : null;
  }
  if (!result.columns[label] || label === value) return null;
  if (type === 'pie-chart' || type === 'doughnut-chart') {
    const numbers = result.rows.map(row => Number(row[result.columns[value].name]));
    if (numbers.some(n => n < 0) || !numbers.some(n => n > 0)) return null;
  }
  return { ...base, type, binding: { labels: prefix + 'labels' + label, values: prefix + (multi ? 'multi' : 'values') + value } };
}

export function chartMeasures(widget: DashboardWidget, result:Result) {
  if (!('labels' in widget.binding && 'values' in widget.binding)) return [];
  const primary = /[.]multi(\d+)$/.exec(widget.binding.values);
  if (!primary) return [];
  const label = widget.binding.labels;
  return result.columns.map((column,i)=>({column,i})).filter(({i})=>
    !label.endsWith('.labels'+i) && numeric(result,i)).sort((a,b)=>Number(b.i===+primary[1])-Number(a.i===+primary[1]))
    .map(({column})=>({label:column.name,values:result.rows.map(row=>Number(row[column.name]))}))
    .filter(m=>!['pie-chart','doughnut-chart'].includes(widget.type) || (m.values.every(n=>n>=0)&&m.values.some(n=>n>0)));
}
