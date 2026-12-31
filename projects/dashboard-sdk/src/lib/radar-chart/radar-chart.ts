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
  signal,
} from '@angular/core';
import Chart from 'chart.js/auto';

export interface RadarChartDataset {
  label: string;
  color: string;
  values: number[];
}

@Component({
  selector: 'uds-radar-chart',
  standalone: true,
  templateUrl: './radar-chart.html',
  styleUrls: ['./radar-chart.css', '../chart-fit.css'],
})
export class RadarChart implements AfterViewInit, OnChanges, OnDestroy {
  readonly title = input.required<string>();
  readonly labels = input.required<string[]>();
  readonly datasets = input.required<RadarChartDataset[]>();
  readonly hiddenDatasets = signal<Set<number>>(new Set());

  readonly chartData = computed(() => {
    const labels = [...this.labels()];
    const inputDatasets = this.datasets();

    const datasets = inputDatasets.map((dataset) => {
      if (dataset.values.length !== labels.length) {
        throw new Error('Radar chart dataset values must match the number of category labels.');
      }

      if (dataset.values.some((value) => !Number.isFinite(value))) {
        throw new Error('Radar chart values must be finite numbers.');
      }

      return {
        ...dataset,
        values: [...dataset.values],
      };
    });

    const hiddenDatasets = this.hiddenDatasets();

    return {
      labels,
      datasets: datasets.map((dataset, index) => ({
        ...dataset,
        visible: !hiddenDatasets.has(index),
      })),
      hasData: labels.length > 0 && datasets.length > 0,
    };
  });

  @ViewChild('chartCanvas', { static: true })
  private chartCanvas!: ElementRef<HTMLCanvasElement>;

  private chart?: Chart<'radar', number[], string>;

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

  toggleDataset(index: number): void {
    const chart = this.chart;

    if (!chart || index < 0 || index >= this.datasets().length) {
      return;
    }

    const hiddenDatasets = new Set(this.hiddenDatasets());
    const isVisible = !hiddenDatasets.has(index);

    if (isVisible) {
      hiddenDatasets.add(index);
    } else {
      hiddenDatasets.delete(index);
    }

    this.hiddenDatasets.set(hiddenDatasets);
    chart.setDatasetVisibility(index, !isVisible);
    chart.update();
  }

  private createChart(): void {
    const { labels, datasets } = this.chartData();
    const theme = this.getChartTheme();

    this.chart = new Chart(this.chartCanvas.nativeElement, {
      type: 'radar',
      data: {
        labels,
        datasets: datasets.map(({ label, color, values }) => ({
          label,
          data: values,
          borderColor: color,
          backgroundColor: color,
          pointBackgroundColor: color,
          pointBorderColor: theme.surface,
          fill: false,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        color: theme.text,
        borderColor: theme.border,
        plugins: {
          legend: { display: false, labels: { color: theme.text } },
          tooltip: {
            enabled: true,
            backgroundColor: theme.tooltipBackground,
            titleColor: theme.tooltipText,
            bodyColor: theme.tooltipText,
            borderColor: theme.border,
            borderWidth: 1,
            callbacks: {
              label: (context) =>
                `${context.dataset.label ?? ''}: ${context.label}: ${Number(context.raw)}`,
            },
          },
        },
        scales: {
          r: {
            beginAtZero: true,
            angleLines: { color: theme.border },
            grid: { color: theme.border },
            pointLabels: { color: theme.mutedText },
            ticks: { color: theme.mutedText, backdropColor: theme.surface },
          },
        },
      },
    });
  }

  private updateChart(): void {
    if (!this.chart) {
      return;
    }

    const { labels, datasets } = this.chartData();
    this.chart.data.labels = labels;
    this.chart.data.datasets = datasets.map(({ label, color, values }) => ({
      label,
      data: values,
      borderColor: color,
      backgroundColor: color,
      pointBackgroundColor: color,
      pointBorderColor: this.getChartTheme().surface,
      fill: false,
    }));

    datasets.forEach((dataset, index) => {
      this.chart?.setDatasetVisibility(index, dataset.visible);
    });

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
      Object.assign(scale.pointLabels ?? {}, { color: theme.mutedText });
      Object.assign(scale.angleLines ?? {}, { color: theme.border });
    }
  }
}
