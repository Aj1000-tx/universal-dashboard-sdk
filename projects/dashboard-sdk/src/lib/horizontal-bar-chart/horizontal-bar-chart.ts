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
  output,
  signal,
} from '@angular/core';
import Chart from 'chart.js/auto';

interface HorizontalBarChartItem {
  label: string;
  value: number;
  color: string;
  visible: boolean;
  selected: boolean;
}

@Component({
  selector: 'uds-horizontal-bar-chart',
  standalone: true,
  templateUrl: './horizontal-bar-chart.html',
  styleUrls: ['./horizontal-bar-chart.css','../chart-fit.css'],
})
export class HorizontalBarChart implements AfterViewInit, OnChanges, OnDestroy {
  readonly title = input.required<string>();
  readonly labels = input.required<string[]>();
  readonly values = input.required<number[]>();
  readonly barColors = input<string | string[]>('#2563eb');
  readonly selectedLabel = input<string | null>(null);
  readonly selectionChange = output<string>();
  readonly hiddenBars = signal<Set<number>>(new Set());

  @ViewChild('chartCanvas', { static: true })
  private chartCanvas!: ElementRef<HTMLCanvasElement>;

  private chart?: Chart<'bar', number[], string>;

  readonly chartData = computed(() => {
    const labels = this.labels();
    const values = this.values();

    if (labels.length !== values.length) {
      throw new Error('Horizontal bar chart labels and values must have the same number of items.');
    }

    const colors = this.barColors();
    const hiddenBars = this.hiddenBars();
    const selectedLabel = this.selectedLabel();
    const bars: HorizontalBarChartItem[] = values.map((value, index) => {
      const label = labels[index];

      if (label === undefined) {
        throw new Error(
          'Horizontal bar chart labels and values must have the same number of items.',
        );
      }

      return {
        label,
        value,
        color: typeof colors === 'string' ? colors : (colors[index % colors.length] ?? '#2563eb'),
        visible: !hiddenBars.has(index),
        selected: label === selectedLabel,
      };
    });

    return { bars };
  });

  readonly hasData = computed(() => this.chartData().bars.length > 0);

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

  toggleBar(index: number): void {
    const hiddenBars = new Set(this.hiddenBars());

    if (hiddenBars.has(index)) {
      hiddenBars.delete(index);
    } else {
      hiddenBars.add(index);
    }

    this.hiddenBars.set(hiddenBars);
    this.updateChart();
  }

  private createChart(): void {
    const colors = this.getVisibleColors();
    const theme = this.getChartTheme();

    this.chart = new Chart(this.chartCanvas.nativeElement, {
      type: 'bar',
      data: {
        labels: [...this.labels()],
        datasets: [
          {
            label: this.title(),
            data: [...this.values()],
            backgroundColor: colors,
            borderRadius: 5,
            borderColor: colors,
            borderWidth: this.getBorderWidths(),
          },
        ],
      },
      options: {
        indexAxis: 'y',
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
            mode: 'nearest',
            intersect: false,
            callbacks: {
              label: (context) => `${context.label}: ${context.raw}`,
            },
          },
        },
        scales: {
          x: {
            beginAtZero: true,
            grid: { color: theme.border },
            ticks: { color: theme.mutedText },
          },
          y: {
            grid: { color: theme.border },
            ticks: { autoSkip: false, color: theme.mutedText },
          },
        },
        onClick: (_event, elements) => {
          const element = elements[0];
          const label = element ? this.labels()[element.index] : undefined;

          if (label !== undefined) {
            this.selectionChange.emit(label);
          }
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
      throw new Error('Horizontal bar chart dataset was not initialized.');
    }

    const colors = this.getVisibleColors();
    this.chart.data.labels = [...this.labels()];
    dataset.label = this.title();
    dataset.data = [...this.values()];
    dataset.backgroundColor = colors;
    dataset.borderColor = colors;
    dataset.borderWidth = this.getBorderWidths();
    this.applyChartTheme();
    this.chart.update();
    this.fit.schedule();
  }

  private getBorderWidths(): number[] {
    return this.chartData().bars.map((bar) => (bar.selected ? 3 : 1));
  }

  private getVisibleColors(): string[] {
    return this.chartData().bars.map((bar) => (bar.visible ? bar.color : 'transparent'));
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
