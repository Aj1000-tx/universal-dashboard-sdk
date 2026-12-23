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
import { BarChart } from './bar-chart';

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

describe('BarChart', () => {
  let fixture: ComponentFixture<BarChart>;

  beforeEach(async () => {
    chartMocks.instances.length = 0;
    await TestBed.configureTestingModule({
      imports: [BarChart],
    }).compileComponents();

    fixture = TestBed.createComponent(BarChart);
    fixture.componentRef.setInput('title', 'Applications by Status');
    fixture.componentRef.setInput('labels', ['Approved', 'Pending']);
    fixture.componentRef.setInput('values', [80, 20]);
  });

  it('renders the title, labels, and exact values in the legend', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('figcaption')?.textContent).toContain('Applications by Status');
    expect(element.textContent).toContain('Approved');
    expect(element.textContent).toContain('Pending');
    expect(element.textContent).toContain('80');
    expect(element.textContent).toContain('20');
  });

  it('applies custom colors to the legend swatches and chart bars', () => {
    fixture.componentRef.setInput('barColors', ['#dc2626', '#16a34a']);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const swatches = element.querySelectorAll<HTMLElement>('.bar-chart__swatch');
    const dataset = chartMocks.instances[0].data.datasets[0];
    expect(swatches[0].style.backgroundColor).toBe('rgb(220, 38, 38)');
    expect(swatches[1].style.backgroundColor).toBe('rgb(22, 163, 74)');
    expect(dataset.backgroundColor).toEqual(['#dc2626', '#16a34a']);
  });

  it('uses a responsive chart and displays exact values in hover tooltips', () => {
    fixture.detectChanges();

    const chart = chartMocks.instances[0];
    const tooltip = chart.options?.plugins?.tooltip;
    const labelCallback = tooltip?.callbacks?.label;

    expect(chart.options?.responsive).toBe(true);
    expect(chart.options?.color).toBe('#666');
    expect(tooltip?.enabled).toBe(true);
    expect(tooltip?.backgroundColor).toBe('rgba(0, 0, 0, 0.8)');
    expect(tooltip?.titleColor).toBe('#fff');
    expect(
      labelCallback?.call(
        { opacity: 1 } as TooltipModel<'bar'>,
        { label: 'Approved', raw: 80 } as TooltipItem<'bar'>,
      ),
    ).toBe('Approved: 80');
  });

  it('uses inherited dashboard colors for chart text, grid, tooltip, and selection accents', () => {
    const host = fixture.nativeElement as HTMLElement;
    host.style.setProperty('--uds-dashboard-text', '#112233');
    host.style.setProperty('--uds-dashboard-muted-text', '#223344');
    host.style.setProperty('--uds-dashboard-surface', '#334455');
    host.style.setProperty('--uds-dashboard-border', '#445566');
    host.style.setProperty('--uds-dashboard-primary', '#556677');
    fixture.detectChanges();

    const chart = chartMocks.instances[0];
    expect(chart.options?.color).toBe('#112233');
    expect(chart.options?.scales?.['y']?.ticks?.color).toBe('#223344');
    expect(chart.options?.scales?.['y']?.grid?.color).toBe('#445566');
    expect(chart.options?.plugins?.tooltip?.backgroundColor).toBe('#334455');
    expect(chart.options?.plugins?.tooltip?.titleColor).toBe('#112233');
    expect(chart.data.datasets[0].backgroundColor).toEqual(['#2563eb', '#2563eb']);

    host.style.setProperty('--uds-dashboard-text', '#667788');
    fixture.componentRef.setInput('values', [81, 21]);
    fixture.detectChanges();
    expect(chart.options?.color).toBe('#667788');
  });

  it('toggles an individual bar when its legend item is clicked', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const button = element.querySelector<HTMLButtonElement>('.bar-chart__legend-button');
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

    expect(emittedLabels).toEqual(['Pending']);

    fixture.componentRef.setInput('selectedLabel', 'Pending');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const buttons = element.querySelectorAll<HTMLButtonElement>('.bar-chart__legend-button');
    expect(buttons[1].classList.contains('bar-chart__legend-button--selected')).toBe(true);
    expect(buttons[1].getAttribute('aria-current')).toBe('true');
    expect(chart.data.datasets[0].borderWidth).toEqual([1, 3]);
  });

  it('destroys the Chart.js instance when the component is destroyed', () => {
    fixture.detectChanges();
    const chart = chartMocks.instances[0];

    fixture.destroy();

    expect(chart.destroyCalls).toBe(1);
  });
});
