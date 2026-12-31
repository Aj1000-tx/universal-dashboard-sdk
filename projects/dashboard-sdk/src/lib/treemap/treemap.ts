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
import { TreemapController, TreemapElement } from 'chartjs-chart-treemap';
import type { TreemapDataPoint } from 'chartjs-chart-treemap';

Chart.register(TreemapController, TreemapElement);

export interface TreemapItem {
  [key: string]: string | number;
}

const DEFAULT_COLORS = ['#1d4ed8', '#059669', '#d97706', '#be123c', '#6d28d9'];

@Component({
  selector: 'uds-treemap',
  standalone: true,
  templateUrl: './treemap.html',
  styleUrls: ['./treemap.css', '../chart-fit.css'],
})
export class Treemap implements AfterViewInit, OnChanges, OnDestroy {
  readonly title = input.required<string>();
  readonly data = input.required<TreemapItem[]>();
  readonly groups = input.required<string[]>();
  readonly valueKey = input.required<string>();
  readonly colors = input<string[]>(DEFAULT_COLORS);

  readonly chartData = computed(() => {
    const data = this.data().map((item) => ({ ...item }));
    const groups = [...this.groups()];
    const valueKey = this.valueKey();
    const colors = [...this.colors()];

    if (groups.length === 0 || groups.some((group) => group.trim().length === 0)) {
      throw new Error('Treemap must have at least one non-empty group key.');
    }

    if (new Set(groups).size !== groups.length) {
      throw new Error('Treemap group keys must be unique.');
    }

    if (valueKey.trim().length === 0 || groups.includes(valueKey)) {
      throw new Error('Treemap valueKey must be non-empty and distinct from group keys.');
    }

    if (colors.length === 0) {
      throw new Error('Treemap colors must contain at least one color.');
    }

    const items = data.map((item) => {
      for (const group of groups) {
        const groupValue = item[group];
        if (
          groupValue === undefined ||
          (typeof groupValue !== 'string' && typeof groupValue !== 'number') ||
          (typeof groupValue === 'number' && !Number.isFinite(groupValue))
        ) {
          throw new Error(`Treemap item is missing a valid group value for "${group}".`);
        }
      }

      const value = item[valueKey];
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        throw new Error(`Treemap item values for "${valueKey}" must be finite non-negative numbers.`);
      }

      return {
        item,
        value,
        label: groups.map((group) => String(item[group])).join(' / '),
      };
    });

    const total = items.reduce((sum, item) => sum + item.value, 0);

    if (!Number.isFinite(total)) {
      throw new Error('Treemap total must be a finite number.');
    }

    return {
      data,
      groups,
      valueKey,
      colors,
      items,
      hasData: items.some((item) => item.value > 0),
    };
  });

  @ViewChild('chartCanvas', { static: true })
  private chartCanvas!: ElementRef<HTMLCanvasElement>;

  private chart?: Chart<'treemap', TreemapItem[], string>;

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
    const theme = this.getChartTheme();

    this.chart = new Chart<'treemap', TreemapItem[], string>(this.chartCanvas.nativeElement, {
      type: 'treemap',
      data: {
        datasets: [this.createDataset()],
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
                const node = context.parsed as TreemapDataPoint;
                return `${node.g ?? this.title()}: ${node.v}`;
              },
            },
          },
        },
      },
    });
  }

  private updateChart(): void {
    if (!this.chart) {
      return;
    }

    this.chart.data.datasets = [this.createDataset()];
    this.applyChartTheme();
    this.chart.update();
    this.fit.schedule();
  }

  private createDataset(): ChartConfiguration<
    'treemap',
    TreemapItem[],
    string
  >['data']['datasets'][number] {
    const { data, groups, valueKey, colors } = this.chartData();
    return {
      label: this.title(),
      data,
      key: valueKey,
      groups,
      backgroundColor: (context) => colors[(context.raw.l ?? 0) % colors.length] ?? colors[0]!,
      borderColor: this.getChartTheme().surface,
      borderWidth: 1,
      spacing: 2,
      labels: {
        display: true,
        formatter: (context) => context.raw.g ?? '',
        overflow: 'ellipsis',
        color: '#ffffff',
      },
      captions: {
        display: true,
        formatter: (context) => context.raw.g ?? '',
        color: '#ffffff',
        font: { size: 12, weight: 'bold' },
        padding: 4,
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
  }
}
