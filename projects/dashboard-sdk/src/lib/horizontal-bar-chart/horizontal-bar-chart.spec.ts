import { ComponentFixture, TestBed } from '@angular/core/testing';
import type {
  ActiveElement,
  Chart,
  ChartConfiguration,
  ChartEvent,
  TooltipItem,
  TooltipModel,
} from 'chart.js';
import { vi } from 'vitest';
import { HorizontalBarChart } from './horizontal-bar-chart';

interface MockChartInstance {
  data: ChartConfiguration<'bar', number[], string>['data'];
  options: ChartConfiguration<'bar', number[], string>['options'];
  updateCalls: number;
  destroyCalls: number;
  update(): void;
  destroy(): void;
}

const chartMocks = vi.hoisted(() => ({
  instances: [] as MockChartInstance[],
}));

vi.mock('chart.js/auto', () => ({
  default: class {
    data: ChartConfiguration<'bar', number[], string>['data'];
    options: ChartConfiguration<'bar', number[], string>['options'];
    updateCalls = 0;
    destroyCalls = 0;

    constructor(
      _canvas: HTMLCanvasElement,
      config: ChartConfiguration<'bar', number[], string>,
    ) {
      this.data = config.data;
      this.options = config.options;
      chartMocks.instances.push(this);
    }

    update(): void {
      this.updateCalls += 1;
    }

    destroy(): void {
      this.destroyCalls += 1;
    }
  },
}));

describe('HorizontalBarChart', () => {
  let fixture: ComponentFixture<HorizontalBarChart>;

  beforeEach(async () => {
    chartMocks.instances.length = 0;
    await TestBed.configureTestingModule({
      imports: [HorizontalBarChart],
    }).compileComponents();

    fixture = TestBed.createComponent(HorizontalBarChart);
    fixture.componentRef.setInput('title', 'Applications by District');
    fixture.componentRef.setInput('labels', ['Bhopal', 'Indore']);
    fixture.componentRef.setInput('values', [120, 80]);
  });

  it('renders the title, labels, and exact values in an accessible legend', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('figcaption')?.textContent).toContain('Applications by District');
    expect(element.querySelector('ul')?.getAttribute('aria-label')).toBe('Chart legend');
    expect(element.textContent).toContain('Bhopal');
    expect(element.textContent).toContain('Indore');
    expect(element.textContent).toContain('120');
    expect(element.textContent).toContain('80');
  });

  it('applies custom colors to the legend swatches and chart bars', () => {
    fixture.componentRef.setInput('barColors', ['#dc2626', '#16a34a']);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const swatches = element.querySelectorAll<HTMLElement>('.horizontal-bar-chart__swatch');
    const dataset = chartMocks.instances[0].data.datasets[0];
    expect(swatches[0].style.backgroundColor).toBe('rgb(220, 38, 38)');
    expect(swatches[1].style.backgroundColor).toBe('rgb(22, 163, 74)');
    expect(dataset.backgroundColor).toEqual(['#dc2626', '#16a34a']);
  });

  it('uses a responsive horizontal chart and displays exact values in hover tooltips', () => {
    fixture.detectChanges();

    const chart = chartMocks.instances[0];
    const tooltip = chart.options?.plugins?.tooltip;
    const labelCallback = tooltip?.callbacks?.label;

    expect(chart.options?.indexAxis).toBe('y');
    expect(chart.options?.responsive).toBe(true);
    expect(tooltip?.enabled).toBe(true);
    expect(
      labelCallback?.call(
        { opacity: 1 } as TooltipModel<'bar'>,
        { label: 'Bhopal', raw: 120 } as TooltipItem<'bar'>,
      ),
    ).toBe('Bhopal: 120');
  });

  it('uses inherited dashboard colors for horizontal axes and tooltips', () => {
    const host = fixture.nativeElement as HTMLElement;
    host.style.setProperty('--uds-dashboard-text', '#112233');
    host.style.setProperty('--uds-dashboard-muted-text', '#223344');
    host.style.setProperty('--uds-dashboard-surface', '#334455');
    host.style.setProperty('--uds-dashboard-border', '#445566');
    fixture.detectChanges();

    const chart = chartMocks.instances[0];
    expect(chart.options?.color).toBe('#112233');
    expect(chart.options?.scales?.['x']?.ticks?.color).toBe('#223344');
    expect(chart.options?.scales?.['y']?.grid?.color).toBe('#445566');
    expect(chart.options?.plugins?.tooltip?.backgroundColor).toBe('#334455');
    expect(chart.options?.plugins?.tooltip?.bodyColor).toBe('#112233');
    expect(chart.data.datasets[0].backgroundColor).toEqual(['#2563eb', '#2563eb']);
  });

  it('updates the existing chart instance when inputs change', () => {
    fixture.detectChanges();

    fixture.componentRef.setInput('title', 'Updated Applications');
    fixture.componentRef.setInput('labels', ['Raisen']);
    fixture.componentRef.setInput('values', [42]);
    fixture.detectChanges();

    const chart = chartMocks.instances[0];
    expect(chartMocks.instances).toHaveLength(1);
    expect(chart.data.labels).toEqual(['Raisen']);
    expect(chart.data.datasets[0].label).toBe('Updated Applications');
    expect(chart.data.datasets[0].data).toEqual([42]);
    expect(chart.updateCalls).toBe(1);
  });

  it('toggles an individual bar when its legend item is clicked', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const button = element.querySelector<HTMLButtonElement>(
      '.horizontal-bar-chart__legend-button',
    );
    const chart = chartMocks.instances[0];
    expect(button?.getAttribute('aria-pressed')).toBe('true');

    button?.click();
    fixture.detectChanges();

    expect(button?.getAttribute('aria-pressed')).toBe('false');
    expect(chart.data.datasets[0].backgroundColor).toEqual(['transparent', '#2563eb']);
    expect(chart.updateCalls).toBe(1);

    button?.click();
    fixture.detectChanges();

    expect(button?.getAttribute('aria-pressed')).toBe('true');
    expect(chart.data.datasets[0].backgroundColor).toEqual(['#2563eb', '#2563eb']);
    expect(chart.updateCalls).toBe(2);
  });

  it('emits the clicked bar label and highlights the selected bar', () => {
    fixture.detectChanges();

    const component = fixture.componentInstance;
    const emittedLabels: string[] = [];
    component.selectionChange.subscribe((label) => emittedLabels.push(label));
    const chart = chartMocks.instances[0];
    const onClick = chart.options?.onClick;

    onClick?.(
      {} as ChartEvent,
      [{ element: {} as ActiveElement['element'], datasetIndex: 0, index: 1 }],
      chart as unknown as Chart<'bar', number[], string>,
    );

    expect(emittedLabels).toEqual(['Indore']);

    fixture.componentRef.setInput('selectedLabel', 'Indore');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const buttons = element.querySelectorAll<HTMLButtonElement>(
      '.horizontal-bar-chart__legend-button',
    );
    expect(buttons[1].classList.contains('horizontal-bar-chart__legend-button--selected')).toBe(
      true,
    );
    expect(buttons[1].getAttribute('aria-current')).toBe('true');
    expect(chart.data.datasets[0].borderWidth).toEqual([1, 3]);
  });

  it('shows an empty state without hiding the chart canvas from its lifecycle', () => {
    fixture.componentRef.setInput('labels', []);
    fixture.componentRef.setInput('values', []);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role="status"]')?.textContent).toContain('No data available yet.');
    expect(element.querySelector('canvas')).not.toBeNull();
    expect(element.querySelector('canvas')?.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelector('.horizontal-bar-chart__legend')).toBeNull();
    expect(chartMocks.instances[0].data.datasets[0].data).toEqual([]);
  });

  it('destroys the Chart.js instance when the component is destroyed', () => {
    fixture.detectChanges();
    const chart = chartMocks.instances[0];

    fixture.destroy();

    expect(chart.destroyCalls).toBe(1);
  });
});
