import { ChartFit, sliceColors } from '../chart-fit';
import {
  AfterViewInit,
  Component,
  ElementRef,
  OnChanges,
  OnDestroy,
  ViewChild,
  computed,
  input, output,
  signal,
} from '@angular/core';
import Chart from 'chart.js/auto';

interface DoughnutChartItem {
  label: string;
  value: number;
  color: string;
  visible: boolean;
}

const DEFAULT_SLICE_COLORS = ['#2563eb', '#16a34a', '#f59e0b', '#ef4444', '#8b5cf6'];

@Component({
  selector: 'uds-doughnut-chart',
  standalone: true,
  templateUrl: './doughnut-chart.html',
  styleUrls: ['./doughnut-chart.css','../chart-fit.css'],
})
export class DoughnutChart implements AfterViewInit, OnChanges, OnDestroy {
  readonly title = input.required<string>();
  readonly labels = input.required<string[]>();
  readonly values = input.required<number[]>();
  readonly selectionChange = output<string>();
  readonly sliceColors = input<string[]>(DEFAULT_SLICE_COLORS);
  readonly hiddenSlices = signal<Set<number>>(new Set());

  readonly chartData = computed(() => {
    const labels = this.labels();
    const values = this.values();

    if (labels.length !== values.length) {
      throw new Error('Doughnut chart labels and values must have the same number of items.');
    }

    if (values.some((value) => !Number.isFinite(value) || value < 0)) {
      throw new Error('Doughnut chart values must be finite, non-negative numbers.');
    }

    const total = values.reduce((sum, value) => sum + value, 0);

    if (!Number.isFinite(total)) {
      throw new Error('Doughnut chart total must be a finite number.');
    }

    const colors = sliceColors(this.sliceColors(), labels.length);
    const hiddenSlices = this.hiddenSlices();
    const legend: DoughnutChartItem[] = labels.map((label, index) => {
      const value = values[index];

      if (value === undefined) {
        throw new Error('Doughnut chart labels and values must have the same number of items.');
      }

      return {
        label,
        value,
        color: colors[index],
        visible: !hiddenSlices.has(index),
      };
    });

    return { total, legend };
  });

  readonly hasData = computed(() => this.chartData().total > 0);

  @ViewChild('chartCanvas', { static: true })
  private chartCanvas!: ElementRef<HTMLCanvasElement>;

  private chart?: Chart<'doughnut', number[], string>;

  private readonly fit = new ChartFit(() => {
    const chart=this.chart;
    const box=this.chartCanvas.nativeElement.parentElement;
    if (!chart || !box) return;
    const legend=chart.options?.plugins?.legend;
    // Use the keyboard-accessible HTML list when the canvas cannot fit a single legend row.
    const fits = box.clientHeight >= 185 && this.labels().reduce((n,l)=>n+36+l.length*8,0) < box.clientWidth-32;
    box.classList.toggle('native-legend',fits);
    if (legend && legend.display!==fits) {
      legend.display=fits;
      chart.update('none');
    }
    chart.resize?.();
  }, () => this.chart?.update('none'));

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

  toggleSlice(index: number): void {
    const chart = this.chart;

    if (!chart) {
      return;
    }

    chart.toggleDataVisibility(index);

    const hiddenSlices = new Set(this.hiddenSlices());
    if (hiddenSlices.has(index)) {
      hiddenSlices.delete(index);
    } else {
      hiddenSlices.add(index);
    }
    this.hiddenSlices.set(hiddenSlices);
    chart.update();
  }

  private createChart(): void {
    const { legend } = this.chartData();
    const colors = legend.map((item) => item.color);
    const theme = this.getChartTheme();

    this.chart = new Chart(this.chartCanvas.nativeElement, {
      type: 'doughnut',
      data: {
        labels: legend.map((item) => item.label),
        datasets: [
          {
            label: this.title(),
            data: legend.map((item) => item.value),
            backgroundColor: colors,
            hoverBackgroundColor: colors,
            borderColor: theme.surface,
            borderWidth: 1,
            hoverOffset: 12,
            hoverBorderWidth: 3,
          },
        ],
      },
      options: {
        onClick: (_, hits) => {
          if (hits.length) this.selectionChange.emit(this.labels()[hits[0].index]);
        },
        responsive: true,
        radius: '82%',
        cutout: '58%',
        layout: { padding: 4 },
        maintainAspectRatio: false,
        color: theme.text,
        borderColor: theme.border,
        plugins: {
          legend: { display: true, position: 'bottom',
            onClick: (_,item) => { if (item.index!=null) this.toggleSlice(item.index); },
            labels: { boxWidth:12, padding:10, font:{size:11}, color: theme.text } },
          tooltip: {
            enabled: true,
            backgroundColor: theme.tooltipBackground,
            titleColor: theme.tooltipText,
            bodyColor: theme.tooltipText,
            borderColor: theme.border,
            borderWidth: 1,
            callbacks: {
              label: (context) => {
                const value = Number(context.raw);
                const visibleTotal = this.chartData().legend.reduce(
                  (sum, item) => (item.visible ? sum + item.value : sum),
                  0,
                );
                const percentage = visibleTotal === 0 ? 0 : (value / visibleTotal) * 100;

                return `${context.label}: ${value} (${percentage.toFixed(1)}%)`;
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

    const dataset = this.chart.data.datasets[0];

    if (!dataset) {
      throw new Error('Doughnut chart dataset was not initialized.');
    }

    const { legend } = this.chartData();
    const colors = legend.map((item) => item.color);

    this.chart.data.labels = legend.map((item) => item.label);
    dataset.label = this.title();
    dataset.data = legend.map((item) => item.value);
    dataset.backgroundColor = colors;
    dataset.hoverBackgroundColor = colors;
    dataset.borderColor = this.getChartTheme().surface;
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
