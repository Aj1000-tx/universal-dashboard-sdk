import { ChartFit } from '../chart-fit';
import {
  AfterViewInit,
  Component,
  ElementRef,
  OnChanges,
  OnDestroy,
  ViewChild,
  computed,
  input,
} from '@angular/core';
import Chart from 'chart.js/auto';

@Component({
  selector: 'uds-area-chart',
  standalone: true,
  templateUrl: './area-chart.html',
  styleUrls: ['./area-chart.css','../chart-fit.css'],
})
export class AreaChart implements AfterViewInit, OnChanges, OnDestroy {
  readonly title = input.required<string>();
  readonly labels = input.required<string[]>();
  readonly values = input.required<number[]>();
  readonly lineColor = input<string>('#2563eb');
  readonly fillColor = input<string>('rgba(37, 99, 235, 0.2)');

  readonly chartData = computed(() => {
    const labels = this.labels();
    const values = this.values();

    if (labels.length !== values.length) {
      throw new Error('Area chart labels and values must have the same number of items.');
    }

    return { labels: [...labels], values: [...values] };
  });

  readonly hasData = computed(() => this.chartData().values.length > 0);

  @ViewChild('chartCanvas', { static: true })
  private chartCanvas!: ElementRef<HTMLCanvasElement>;

  private chart?: Chart<'line', number[], string>;

  private readonly fit = new ChartFit(() => this.chart?.resize?.(), () => this.chart?.update('none'));

  ngAfterViewInit(): void {
    this.createChart();
    this.fit.mount(this.chartCanvas.nativeElement);
  }

  ngOnChanges(): void {
    this.updateChart();
  }

  ngOnDestroy(): void {
    this.fit.destroy();
    this.chart?.destroy();
    this.chart = undefined;
  }

  private createChart(): void {
    const { labels, values } = this.chartData();
    const lineColor = this.lineColor();
    const fillColor = this.fillColor();
    const theme = this.getChartTheme();

    this.chart = new Chart(this.chartCanvas.nativeElement, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: this.title(),
            data: values,
            fill: true,
            borderColor: lineColor,
            backgroundColor: fillColor,
            pointBackgroundColor: lineColor,
            pointHoverBackgroundColor: lineColor,
            pointBorderColor: theme.surface,
            pointRadius: 4,
            pointHoverRadius: 9,
            pointHitRadius: 12,
            pointHoverBorderWidth: 3,
            tension: 0.25,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        color: theme.text,
        borderColor: theme.border,
        plugins: {
          legend: {
            display: true,
            position: 'top',
            labels: { color: theme.text },
          },
          tooltip: {
            enabled: true,
            backgroundColor: theme.tooltipBackground,
            titleColor: theme.tooltipText,
            bodyColor: theme.tooltipText,
            borderColor: theme.border,
            borderWidth: 1,
            mode: 'nearest',
            intersect: true,
            callbacks: {
              label: (context) => `${context.label}: ${context.raw}`,
            },
          },
        },
        scales: {
          x: {
            grid: { color: theme.border },
            ticks: { color: theme.mutedText },
          },
          y: {
            beginAtZero: true,
            grid: { color: theme.border },
            ticks: { color: theme.mutedText },
          },
        },
      },
    });
  }

  private updateChart(): void {
    if (!this.chart) {
      return;
    }

    const dataset = this.chart.data.datasets[0];

    if (!dataset) {
      throw new Error('Area chart dataset was not initialized.');
    }

    const { labels, values } = this.chartData();
    const lineColor = this.lineColor();

    this.chart.data.labels = labels;
    dataset.label = this.title();
    dataset.data = values;
    dataset.borderColor = lineColor;
    dataset.backgroundColor = this.fillColor();
    dataset.pointBackgroundColor = lineColor;
    dataset.pointHoverBackgroundColor = lineColor;
    dataset.pointBorderColor = this.getChartTheme().surface;
    this.applyChartTheme();
    this.chart.update();
    this.fit.schedule();
  }

  private getChartTheme() {
    const canvas = this.chartCanvas.nativeElement;
    const styles = canvas.ownerDocument.defaultView?.getComputedStyle(canvas);
    const read = (token: string, fallback: string) =>
      styles?.getPropertyValue(token).trim() || fallback;

    return {
      text: read('--uds-dashboard-text', '#666'),
      mutedText: read('--uds-dashboard-muted-text', '#666'),
      surface: read('--uds-dashboard-surface', '#fff'),
      tooltipBackground: read('--uds-dashboard-surface', 'rgba(0, 0, 0, 0.8)'),
      tooltipText: read('--uds-dashboard-text', '#fff'),
      border: read('--uds-dashboard-border', 'rgba(0, 0, 0, 0.1)'),
    };
  }

  private applyChartTheme(): void {
    const chart = this.chart;
    if (!chart || !chart.options) return;

    const theme = this.getChartTheme();
    chart.options.color = theme.text;
    chart.options.borderColor = theme.border;

    const plugins = chart.options.plugins;
    if (plugins && typeof plugins === 'object') {
      const tooltip = plugins.tooltip;
      if (tooltip && typeof tooltip === 'object') {
        Object.assign(tooltip, {
          backgroundColor: theme.tooltipBackground,
          titleColor: theme.tooltipText,
          bodyColor: theme.tooltipText,
          borderColor: theme.border,
          borderWidth: 1,
        });
      }

      const legend = plugins.legend;
      if (legend && typeof legend === 'object') {
        Object.assign(legend.labels ?? {}, { color: theme.text });
      }
    }

    for (const scale of Object.values(chart.options.scales ?? {})) {
      if (!scale || typeof scale !== 'object') continue;
      Object.assign(scale.ticks ?? {}, { color: theme.mutedText });
      Object.assign(scale.grid ?? {}, { color: theme.border });
    }
  }
}
