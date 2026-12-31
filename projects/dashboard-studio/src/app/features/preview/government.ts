import type {
  DashboardConfig,
  DashboardWidget,
  DashboardWidgetStyle,
  DashboardFilterValues,
} from 'dashboard-sdk';
import { DEFAULT_PREVIEW_DATA } from './default-preview-data';

const base = {
  backgroundColor: '#FFFFFF',
  textColor: '#0F172A',
  borderColor: '#E8EDF3',
  borderWidth: 1,
  borderRadius: 12,
  padding: 24,
  titleFontSize: 15,
};
export const presets: Record<string, DashboardWidgetStyle> = {
  'NIC / Gov Official Card': { ...base, accentColor: '#0F294A' },
  'Tricolor Accent KPI': { ...base, accentColor: '#FF9933' },
  'Elevated Executive Tile': { ...base, borderWidth: 0, shadow: 'medium' },
  'Compact High-Density Data': { ...base, padding: 6, fontSize: 12, titleFontSize: 13, shadow: 'none' },
};
const colors = ['#1E3A8A', '#0D9488', '#D97706', '#15803D', '#4F46E5', '#64748B'];
const source = DEFAULT_PREVIEW_DATA['categories'] as { labels: string[]; values: number[] };
const trend = DEFAULT_PREVIEW_DATA['series'] as typeof source;
const map = DEFAULT_PREVIEW_DATA['districtMap'] as {
  geoJson: { features: { properties: { name: string } }[] };
};
const statuses = DEFAULT_PREVIEW_DATA['breakdown'] as typeof source;
// Split the existing category totals across periods with the preview trend as weights.
const records = source.labels.flatMap((district, i) => {
  let remaining = source.values[i];
  return trend.labels.map((month, j) => {
    const total =
      j === trend.labels.length - 1
        ? remaining
        : Math.round((source.values[i] * trend.values[j]) / trend.values.reduce((a, b) => a + b));
    remaining -= total;
    const completed = Math.round((total * statuses.values[0]) / 100);
    return {
      district,
      month,
      department: ['Health', 'Education', 'Transport', 'Housing'][i],
      region: map.geoJson.features[i % 2].properties.name,
      total,
      completed,
      pending: total - completed,
      sanctioned: total * 100,
      utilized: completed * 100,
    };
  });
});
export function sample(values: DashboardFilterValues) {
  const rows = records.filter((row) => !values['district'] || row.district === values['district']);
  const sum = (key: 'total' | 'pending' | 'sanctioned' | 'utilized' | 'completed') =>
    rows.reduce((a, r) => a + r[key], 0);
  const grouped = (
    field: 'month' | 'district' | 'department',
    key: 'total' | 'pending' | 'utilized' | 'sanctioned',
  ) => {
    const labels = [...new Set(rows.map((row) => row[field]))];
    return {
      labels,
      values: labels.map((label) => rows.reduce((n, row) => (row[field] === label ? n + row[key] : n), 0)),
    };
  };
  const regions = Object.fromEntries(
    map.geoJson.features.map((f, i) => [
      'D' + (i + 1),
      rows.reduce((n, r) => (r.region === f.properties.name ? n + r.pending : n), 0),
    ]),
  );
  return {
    rows,
    total: sum('total'),
    pending: sum('pending'),
    completed: sum('completed'),
    rate: Math.round((100 * sum('completed')) / (sum('total') || 1)),
    sanctioned: sum('sanctioned'),
    utilized: sum('utilized'),
    district: grouped('district', 'total'),
    month: grouped('month', 'total'),
    backlog: grouped('month', 'pending'),
    department: grouped('department', 'utilized'),
    allocation: grouped('department', 'sanctioned'),
    geoJson: map.geoJson,
    regions,
  };
}
export const titles = [
  'State / District Executive Overview',
  'Scheme & Budget Utilization Monitor',
  'Citizen Service Delivery & SLA Tracker',
  'Blank Clean Grid',
];
export function template(index: number): DashboardConfig {
  const widgets: DashboardWidget[] = [];
  const grid = (column: number, row: number, columnSpan: number, rowSpan: number) => ({
    column,
    row,
    columnSpan,
    rowSpan,
  });
  const metrics =
    index === 0
      ? ['total', 'completed', 'pending', 'rate']
      : index === 1
        ? ['sanctioned', 'utilized']
        : index === 2
          ? ['rate', 'pending']
          : [];
  const names: Record<string, string> = {
    total: 'Applications',
    completed: 'Completed',
    pending: 'Pending cases',
    rate: 'Completion (%)',
    sanctioned: 'Sanctioned (INR)',
    utilized: 'Utilized (INR)',
  };
  metrics.forEach((id, i) =>
    widgets.push({
      id,
      type: 'statistic-card',
      title: names[id],
      binding: { value: 'gov.' + id },
      style: { ...base, accentColor: ['#FF9933', '#000080', '#138808', '#0F294A'][i] },
      layout: grid(1 + (i * 12) / metrics.length, 1, 12 / metrics.length, 2),
    }),
  );
  function chart(
    id: string,
    title: string,
    type: 'bar-chart' | 'line-chart' | 'doughnut-chart',
    column: number,
  ) {
    const binding = { labels: 'gov.' + id + '.labels', values: 'gov.' + id + '.values' };
    const common = { title, id, binding, layout: grid(column, 3, 6, 5), style: base };
    if (type === 'bar-chart') widgets.push({ ...common, type, barColors: colors });
    else if (type === 'line-chart') widgets.push({ ...common, type, lineColor: colors[1] });
    else widgets.push({ ...common, type, sliceColors: colors });
  }
  if (index === 0) {
    chart('district', 'Applications by district', 'bar-chart', 1);
    chart('month', 'Monthly applications', 'line-chart', 7);
  } else if (index === 1) {
    chart('department', 'Utilization by department', 'doughnut-chart', 1);
    chart('allocation', 'Sanctioned vs utilized', 'bar-chart', 7);
  } else if (index === 2) {
    widgets.push({
      id: 'region',
      type: 'district-map',
      title: 'Pending by region',
      layout: grid(1, 3, 6, 5),
      binding: { geoJson: 'gov.geoJson', values: 'gov.regions' },
      style: base,
    });
    chart('backlog', 'Monthly backlog', 'line-chart', 7);
  }
  if (index !== 3)
    widgets.push({
      id: 'records',
      type: 'data-table',
      title: ['District details', 'Audit log', 'Pending cases'][index],
      binding: { rows: 'gov.rows' },
      layout: grid(1, 8, 12, 5),
      style: base,
      columns: (index === 1
        ? ['month', 'district', 'department', 'sanctioned', 'utilized']
        : ['district', 'month', 'total', 'completed', 'pending']
      ).map((key) => ({ key, label: key[0].toUpperCase() + key.slice(1), sortable: true })),
    });
  return {
    schemaVersion: 1,
    title: titles[index],
    widgets,
    layout: { columns: 12, rowHeight: 68, gap: '20px' },
    ...(index === 3
      ? {}
      : {
          description: 'Illustrative records derived from Studio preview data',
          filters: [
            {
              key: 'district',
              type: 'dropdown',
              label: 'District',
              options: source.labels.map((value) => ({ label: value, value })),
            },
          ],
        }),
  };
}

export function connectedTemplate(index:number, catalog:Record<string,string>): DashboardConfig {
  const config=template(index);
  if(!config.widgets.length) return config;
  config.description='Executive services | PostgreSQL: 80 applications. REST table: first 40 cases before filters.';
  config.filters=[{type:'dropdown', key:'district', label:'District',
    options:['North','South','East','West','Central'].map(value=>({label:value,value}))}];
  for(const widget of config.widgets){
    const key=widget.id==='records'?['services','audit','cases'][index]:widget.id;
    const id=catalog[key];
    if(typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id)) return template(index);
    const prefix='q'+id+'.';
    widget.filterMappings=[{filterKey:'district',field:'district',target:'field',op:'eq'}];
    if(widget.type==='statistic-card') widget.binding={value:prefix+'scalar0'};
    else if(widget.type==='district-map') widget.binding={geoJson:prefix+'geoJson',values:prefix+'regions'};
    else if(widget.type==='data-table'){
      widget.binding={rows:prefix+'rows'};
      widget.columns=widget.columns.map((column,i)=>({...column,key:'c'+i}));
      widget.title+=' | REST sample';
    } else if('labels' in widget.binding && 'values' in widget.binding){
      widget.binding={labels:prefix+'labels0',values:prefix+(key==='allocation'?'multi1':'values1')};
      if(widget.type==='bar-chart' && key==='district') widget.selection={filterKey:'district'};
    }
  }
  return config;
}
