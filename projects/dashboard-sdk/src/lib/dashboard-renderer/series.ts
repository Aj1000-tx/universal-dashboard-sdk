import { ChartFit, sliceColors } from '../chart-fit';
import { Component, ElementRef, input, output, viewChild, effect } from '@angular/core';
import Chart, { type ChartDataset } from 'chart.js/auto';
import type { DashboardWidget } from '../dashboard-config/dashboard-config';

export const palette = ['#1E3A8A', '#0D9488', '#D97706', '#15803D', '#4F46E5', '#64748B'];
export interface Measure {
  label: string;
  values: number[];
  color?: string;
}

export function datasets(widget: DashboardWidget, measures: Measure[]): ChartDataset[] {
  const bars = 'barColors' in widget ? widget.barColors : undefined;
  const override =
    bars ??
    ('sliceColors' in widget ? widget.sliceColors : undefined) ??
    (widget.type === 'line-chart' || widget.type === 'area-chart'
      ? (widget.seriesColors ?? widget.lineColor)
      : undefined);
  const circular = widget.type === 'pie-chart' || widget.type === 'doughnut-chart';
  return measures.map(({ label, values, color }, i) => {
    const stroke =
      (typeof override === 'string' ? override : override?.[i % override.length]) ??
      color ??
      palette[i % palette.length];
    const area = widget.type === 'area-chart';
    return {
      label,
      data: values.slice(),
      borderColor: stroke,
      borderWidth: 2,
      borderRadius: 5,
      backgroundColor: circular
        ? sliceColors(widget.sliceColors ?? palette, values.length)
        : area
          ? (widget.fillColor ?? (/^#[a-f0-9]{6}$/i.test(stroke) ? stroke + '33' : stroke))
          : stroke,
      fill: area,
      tension: 0.25,
    };
  });
}

@Component({
  selector: 'uds-series',
  styleUrl: '../chart-fit.css',
  styles:
    'section{padding:var(--uds-widget-padding,14px);background:var(--uds-dashboard-surface);border:var(--uds-widget-borderWidth,1px) solid var(--uds-dashboard-border);border-radius:var(--uds-widget-borderRadius,8px);box-shadow:var(--uds-widget-shadow,none)} div{position:relative;height:240px;flex:1;min-height:100px}',
  template:
    '<section><strong>{{widget().title}}</strong><div class="chart-frame"><canvas #canvas></canvas></div></section>',
})
export class SeriesChart {
  readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  readonly widget = input.required<DashboardWidget>();
  readonly labels = input.required<string[]>();
  readonly measures = input.required<Measure[]>();
  readonly pick = output<string>();
  constructor() {
    effect((cleanup) => {
      const w = this.widget(),
        labels = this.labels();
      const chart = new Chart(this.canvas().nativeElement, {
        type:
          w.type === 'pie-chart'
            ? 'pie'
            : w.type === 'doughnut-chart'
              ? 'doughnut'
              : w.type === 'area-chart' || w.type === 'line-chart'
                ? 'line'
                : 'bar',
        data: { labels, datasets: datasets(w, this.measures()) },
        options: {
          responsive: true,
          ...(w.type === 'pie-chart' || w.type === 'doughnut-chart'
            ? { radius: '82%', cutout: w.type === 'pie-chart' ? 0 : '58%' }
            : {}),
          layout: { padding: 4 },
          plugins: {
            legend: { position: 'bottom', labels: { boxWidth: 12, padding: 10, font: { size: 11 } } },
          },
          maintainAspectRatio: false,
          indexAxis: w.type === 'horizontal-bar-chart' ? 'y' : 'x',
          onClick: (_, hits) => {
            if (hits.length) this.pick.emit(labels[hits[0].index]);
          },
        },
      });
      const fit = new ChartFit(() => chart.resize(), () => chart.update('none'));
      fit.mount(this.canvas().nativeElement);
      cleanup(() => {
        fit.destroy();
        chart.destroy();
      });
    });
  }
}
