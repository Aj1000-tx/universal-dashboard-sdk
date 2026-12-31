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

export interface ScatterPlotPoint {
  x: number;
  y: number;
}

export interface ScatterPlotDataset {
  label: string;
  color: string;
  points: ScatterPlotPoint[];
}

@Component({
  selector: 'uds-scatter-plot',
  standalone: true,
  templateUrl: './scatter-plot.html',
  styleUrls: ['./scatter-plot.css', '../chart-fit.css'],
})
export class ScatterPlot implements AfterViewInit, OnChanges, OnDestroy {
  readonly title = input.required<string>();
  readonly datasets = input.required<ScatterPlotDataset[]>();
  readonly hiddenDatasets = signal<Set<number>>(new Set());

  readonly chartData = computed(() => {
    const datasets = this.datasets().map((dataset) => ({
      ...dataset,
      points: dataset.points.map((point) => ({ ...point })),
    }));

    for (const dataset of datasets) {
      for (const point of dataset.points) {
        if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
          throw new Error('Scatter plot coordinates must be finite numbers.');
        }
      }
    }

    const hiddenDatasets = this.hiddenDatasets();

    return {
      datasets: datasets.map((dataset, index) => ({
        ...dataset,
        visible: !hiddenDatasets.has(index),
      })),
      hasData: datasets.some((dataset) => dataset.points.length > 0),
    };
  });

  @ViewChild('chartCanvas', { static: true })
  private chartCanvas!: ElementRef<HTMLCanvasElement>;

  private chart?: Chart<'scatter'>;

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
    const datasets = this.chartData().datasets;
    const theme = this.getChartTheme();

    this.chart = new Chart(this.chartCanvas.nativeElement, {
      type: 'scatter',
      data: {
        datasets: datasets.map(({ label, color, points }) => ({
          label,
          data: points,
          backgroundColor: color,
          borderColor: color,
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
                `${context.dataset.label ?? ''}: x=${context.parsed.x}, y=${context.parsed.y}`,
            },
          },
        },
        scales: {
          x: {
            type: 'linear',
            position: 'bottom',
            grid: { color: theme.border },
            ticks: { color: theme.mutedText },
          },
          y: {
            type: 'linear',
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

    const datasets = this.chartData().datasets;
    this.chart.data.datasets = datasets.map(({ label, color, points }) => ({
      label,
      data: points,
      backgroundColor: color,
      borderColor: color,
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
    }
  }
}
