import { DoughnutChart } from '../doughnut-chart/doughnut-chart';
import { TestBed } from '@angular/core/testing';
import { DashboardRenderer } from './dashboard-renderer';
import { datasets } from './series';
import { BarChart } from '../bar-chart/bar-chart';
import { it, expect } from 'vitest';

it('applies a single picker color across every category', () => {
  const ref = TestBed.createComponent(BarChart).componentRef;
  ref.setInput('labels', ['A', 'B', 'C']);
  ref.setInput('values', [1, 2, 3]);
  ref.setInput('barColors', ['red']);
  expect(ref.instance.chartData().bars.map((b) => b.color)).toEqual(['red', 'red', 'red']);
});
it('cycles a short palette across all measures', () => {
  const data = datasets(
    {
      type: 'bar-chart',
      title: 'T',
      id: 'a',
      binding: { labels: 'x', values: 'y' },
      barColors: ['red', 'blue'],
    },
    ['A', 'B', 'C'].map((label) => ({ label, values: [1] })),
  );
  expect(data.map((d) => d.backgroundColor)).toEqual(['red', 'blue', 'red']);
});
it('renders the supplied connection and dataset on the KPI', () => {
  const f = TestBed.createComponent(DashboardRenderer);
  f.componentRef.setInput('config', {
    title: 'T',
    widgets: [{ id: 'k', type: 'statistic-card', title: 'K', binding: { value: 'v' } }],
  });
  f.componentRef.setInput('data', { v: 4 });
  f.componentRef.setInput('sources', { k: 'Executive DB / district_sales' });
  f.detectChanges();
  expect(f.nativeElement.querySelector('.source-pill').textContent).toContain(
    'Executive DB / district_sales',
  );
});

it('recolors every doughnut segment after replacing a short palette', () => {
  const ref = TestBed.createComponent(DoughnutChart).componentRef;
  ref.setInput('labels', ['A', 'B', 'C']);
  ref.setInput('values', [1, 2, 3]);
  ref.setInput('sliceColors', ['teal', 'navy']);
  expect(new Set(ref.instance.chartData().legend.map(d=>d.color)).size).toBe(3);
  ref.setInput('sliceColors', ['green']);
  expect(ref.instance.chartData().legend[0].color).toBe('green');
  expect(new Set(ref.instance.chartData().legend.map(d=>d.color)).size).toBe(3);
});
