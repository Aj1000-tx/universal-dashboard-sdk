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
import type { ChartConfiguration } from 'chart.js';
import Chart from 'chart.js/auto';
import { MatrixController, MatrixElement } from 'chartjs-chart-matrix';
import type { MatrixDataPoint } from 'chartjs-chart-matrix';

Chart.register(MatrixController, MatrixElement);

interface HeatmapCell extends MatrixDataPoint {
  x: number;
  y: number;
  v: number;
}

interface HeatmapColorStop {
  color: string;
  value: number;
}

const DEFAULT_COLORS = ['#eff6ff', '#bfdbfe', '#60a5fa', '#2563eb', '#1e3a8a'];

@Component({
  selector: 'uds-heatmap',
  standalone: true,
  templateUrl: './heatmap.html',
  styleUrls: ['./heatmap.css', '../chart-fit.css'],
})
export class Heatmap implements AfterViewInit, OnChanges, OnDestroy {
  readonly title = input.required<string>();
  readonly rows = input.required<string[]>();
  readonly columns = input.required<string[]>();
  readonly values = input.required<(number | null)[][]>();
  readonly colors = input<string[]>(DEFAULT_COLORS);

  readonly chartData = computed(() => {
    const rows = [...this.rows()];
    const columns = [...this.columns()];
    const values = this.values();
    const colors = [...this.colors()];

    if (values.length !== rows.length) {
      throw new Error('Heatmap values must have one row per row label.');
    }

    if (colors.length === 0) {
      throw new Error('Heatmap colors must contain at least one color.');
    }

    const cells: HeatmapCell[] = [];

    values.forEach((rowValues, rowIndex) => {
      if (rowValues.length !== columns.length) {
        throw new Error('Heatmap row values must match the number of column labels.');
      }

      rowValues.forEach((value, columnIndex) => {
        if (value === null) {
          return;
        }

        if (!Number.isFinite(value)) {
          throw new Error('Heatmap values must be finite numbers or null.');
        }

        cells.push({ x: columnIndex, y: rowIndex, v: value });
      });
    });

    const min = cells.length > 0 ? Math.min(...cells.map((cell) => cell.v)) : null;
    const max = cells.length > 0 ? Math.max(...cells.map((cell) => cell.v)) : null;
    const colorStops: HeatmapColorStop[] = colors.map((color, index) => {
      const ratio = colors.length === 1 ? 0 : index / (colors.length - 1);
      const value = min === null || max === null ? 0 : min + (max - min) * ratio;

      return { color, value };
    });

    return {
      rows,
      columns,
      cells,
      colors,
      min,
      max,
      colorStops,
      hasData: rows.length > 0 && columns.length > 0 && cells.length > 0,
    };
  });

  @ViewChild('chartCanvas', { static: true })
  private chartCanvas!: ElementRef<HTMLCanvasElement>;

  private chart?: Chart<'matrix', HeatmapCell[], string>;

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
    const { rows, columns, cells } = this.chartData();
    const theme = this.getChartTheme();

    this.chart = new Chart<'matrix', HeatmapCell[], string>(this.chartCanvas.nativeElement, {
      type: 'matrix',
      data: {
        datasets: [this.createDataset(cells)],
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
              label: (context) => {
                const cell = this.chartData().cells[context.dataIndex];
                if (!cell) {
                  return '';
                }

                const { rows, columns } = this.chartData();
                return `${rows[cell.y]}, ${columns[cell.x]}: ${cell.v}`;
              },
            },
          },
        },
        scales: this.createScales(rows, columns),
      },
    });
  }

  private updateChart(): void {
    if (!this.chart) {
      return;
    }

    const { rows, columns, cells } = this.chartData();
    this.chart.data.datasets = [this.createDataset(cells)];
    this.chart.options.scales = this.createScales(rows, columns);
    this.applyChartTheme();
    this.chart.update();
    this.fit.schedule();
  }

  private createDataset(
    cells: HeatmapCell[],
  ): ChartConfiguration<'matrix', HeatmapCell[], string>['data']['datasets'][number] {
    return {
      label: this.title(),
      data: cells,
      backgroundColor: (context) => {
        const cell = this.chartData().cells[context.dataIndex];
        return cell ? this.getCellColor(cell.v) : this.chartData().colors[0]!;
      },
      borderColor: this.getChartTheme().surface,
      borderWidth: 1,
      width: ({ chart }) => {
        const chartArea = chart.chartArea;
        return chartArea
          ? Math.max(chartArea.width / Math.max(this.columns().length, 1) - 1, 1)
          : 0;
      },
      height: ({ chart }) => {
        const chartArea = chart.chartArea;
        return chartArea
          ? Math.max(chartArea.height / Math.max(this.rows().length, 1) - 1, 1)
          : 0;
      },
    };
  }

  private createScales(rows: string[], columns: string[]) {
    const theme = this.getChartTheme();

    return {
      x: {
        type: 'linear' as const,
        min: 0,
        max: Math.max(columns.length - 1, 0),
        offset: true,
        grid: { display: false, color: theme.border },
        ticks: {
          stepSize: 1,
          color: theme.mutedText,
          callback: (value: string | number) => {
            const index = Number(value);
            return Number.isInteger(index) ? (columns[index] ?? '') : '';
          },
        },
      },
      y: {
        type: 'linear' as const,
        min: 0,
        max: Math.max(rows.length - 1, 0),
        offset: true,
        reverse: true,
        grid: { display: false, color: theme.border },
        ticks: {
          stepSize: 1,
          color: theme.mutedText,
          callback: (value: string | number) => {
            const index = Number(value);
            return Number.isInteger(index) ? (rows[index] ?? '') : '';
          },
        },
      },
    };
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

  private getCellColor(value: number): string {
    const { colors, min, max } = this.chartData();

    if (min === null || max === null) {
      return colors[0]!;
    }

    const ratio = min === max ? 0.5 : (value - min) / (max - min);
    const index = Math.round(ratio * (colors.length - 1));
    return colors[index] ?? colors[0]!;
  }
}
