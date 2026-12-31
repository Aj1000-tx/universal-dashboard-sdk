import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { ChartConfiguration, TooltipItem, TooltipModel } from 'chart.js';
import { vi } from 'vitest';
import { DoughnutChart } from './doughnut-chart';

interface MockChartInstance {
  type: ChartConfiguration<'doughnut', number[], string>['type'];
  data: ChartConfiguration<'doughnut', number[], string>['data'];
  options: ChartConfiguration<'doughnut', number[], string>['options'];
  updateCalls: number;
  destroyCalls: number;
  hiddenIndices: Set<number>;
  update(): void;
  destroy(): void;
  toggleDataVisibility(index: number): void;
}

const chartMocks = vi.hoisted(() => ({
  instances: [] as MockChartInstance[],
}));

vi.mock('chart.js/auto', () => ({
  default: class {
    type: ChartConfiguration<'doughnut', number[], string>['type'];
    data: ChartConfiguration<'doughnut', number[], string>['data'];
    options: ChartConfiguration<'doughnut', number[], string>['options'];
    updateCalls = 0;
    destroyCalls = 0;
    hiddenIndices = new Set<number>();

    constructor(
      _canvas: HTMLCanvasElement,
      config: ChartConfiguration<'doughnut', number[], string>,
    ) {
      this.type = config.type;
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

    toggleDataVisibility(index: number): void {
      if (this.hiddenIndices.has(index)) {
        this.hiddenIndices.delete(index);
      } else {
        this.hiddenIndices.add(index);
      }
    }
  },
}));

describe('DoughnutChart', () => {
  let fixture: ComponentFixture<DoughnutChart>;

  beforeEach(async () => {
    chartMocks.instances.length = 0;
    await TestBed.configureTestingModule({
      imports: [DoughnutChart],
    }).compileComponents();

    fixture = TestBed.createComponent(DoughnutChart);
    fixture.componentRef.setInput('title', 'Applications by Status');
    fixture.componentRef.setInput('labels', ['Approved', 'Pending', 'Rejected']);
    fixture.componentRef.setInput('values', [25, 75, 0]);
  });

  it('creates a responsive Chart.js doughnut chart with the supplied data and colors', () => {
    fixture.componentRef.setInput('sliceColors', ['#dc2626', '#16a34a', '#2563eb']);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const chart = chartMocks.instances[0];
    const legendSlices = element.querySelectorAll<SVGPathElement>('.doughnut-chart__slice');

    expect(chart.type).toBe('doughnut');
    expect(element.querySelector('figcaption')?.textContent).toContain('Applications by Status');
    expect(element.querySelector('canvas')).not.toBeNull();
    expect(legendSlices[0].getAttribute('fill')).toBe('#dc2626');
    expect(legendSlices[1].getAttribute('fill')).toBe('#16a34a');
    expect(legendSlices[2].getAttribute('fill')).toBe('#2563eb');
    expect(chart.data.labels).toEqual(['Approved', 'Pending', 'Rejected']);
    expect(chart.data.datasets[0].data).toEqual([25, 75, 0]);
    expect(chart.data.datasets[0].backgroundColor).toEqual(['#dc2626', '#16a34a', '#2563eb']);
    expect(chart.options?.responsive).toBe(true);
    expect(chart.options?.plugins?.legend).toMatchObject({display:true,position:'bottom',labels:{boxWidth:12,padding:10}});
  });

  it('uses inherited dashboard colors for the chart legend and tooltip', () => {
    const host = fixture.nativeElement as HTMLElement;
    host.style.setProperty('--uds-dashboard-text', '#112233');
    host.style.setProperty('--uds-dashboard-surface', '#334455');
    host.style.setProperty('--uds-dashboard-border', '#445566');
    fixture.detectChanges();

    const chart = chartMocks.instances[0];
    expect(chart.options?.color).toBe('#112233');
    expect(chart.options?.plugins?.legend?.labels?.color).toBe('#112233');
    expect(chart.options?.plugins?.tooltip?.backgroundColor).toBe('#334455');
    expect(chart.options?.plugins?.tooltip?.borderColor).toBe('#445566');
    expect(chart.data.datasets[0].backgroundColor).toEqual([
      '#2563eb',
      '#16a34a',
      '#f59e0b',
    ]);
  });

  it('shows exact values and percentages based on currently visible segments', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const chart = chartMocks.instances[0];
    const tooltip = chart.options?.plugins?.tooltip;
    const labelCallback = tooltip?.callbacks?.label;
    const approvedValue = { label: 'Approved', raw: 25 } as TooltipItem<'doughnut'>;

    expect(
      labelCallback?.call({ opacity: 1 } as TooltipModel<'doughnut'>, approvedValue),
    ).toBe('Approved: 25 (25.0%)');

    element.querySelector<HTMLButtonElement>('.doughnut-chart__legend-button')?.click();
    fixture.detectChanges();

    const pendingValue = { label: 'Pending', raw: 75 } as TooltipItem<'doughnut'>;
    expect(
      labelCallback?.call({ opacity: 1 } as TooltipModel<'doughnut'>, pendingValue),
    ).toBe('Pending: 75 (100.0%)');
    expect(chart.hiddenIndices.has(0)).toBe(true);
    expect(chart.updateCalls).toBe(1);
  });

  it('toggles segment visibility from the accessible HTML legend', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const button = element.querySelector<HTMLButtonElement>('.doughnut-chart__legend-button');
    const chart = chartMocks.instances[0];
    expect(element.querySelector('ul')?.getAttribute('aria-label')).toBe('Chart legend');
    expect(button?.getAttribute('aria-pressed')).toBe('true');

    button?.click();
    fixture.detectChanges();

    expect(button?.getAttribute('aria-pressed')).toBe('false');
    expect(chart.hiddenIndices.has(0)).toBe(true);

    button?.click();
    fixture.detectChanges();

    expect(button?.getAttribute('aria-pressed')).toBe('true');
    expect(chart.hiddenIndices.has(0)).toBe(false);
  });

  it('updates chart data and colors without recreating the chart', () => {
    fixture.detectChanges();
    const chart = chartMocks.instances[0];

    fixture.componentRef.setInput('title', 'Updated Application Status');
    fixture.componentRef.setInput('labels', ['Complete', 'In Progress']);
    fixture.componentRef.setInput('values', [50, 25]);
    fixture.componentRef.setInput('sliceColors', ['#f00', '#0f0']);
    fixture.detectChanges();

    expect(chartMocks.instances).toHaveLength(1);
    expect(chart.data.labels).toEqual(['Complete', 'In Progress']);
    expect(chart.data.datasets[0].label).toBe('Updated Application Status');
    expect(chart.data.datasets[0].data).toEqual([50, 25]);
    expect(chart.data.datasets[0].backgroundColor).toEqual(['#f00', '#0f0']);
    expect(chart.updateCalls).toBe(1);
  });

  it('shows an empty state and zero-percent tooltip when the total is zero', () => {
    fixture.componentRef.setInput('values', [0, 0, 0]);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const chart = chartMocks.instances[0];
    const labelCallback = chart.options?.plugins?.tooltip?.callbacks?.label;

    expect(element.querySelector('.doughnut-chart__empty')?.textContent).toContain(
      'No data available yet.',
    );
    expect(
      element.querySelector('canvas')?.classList.contains('doughnut-chart__canvas--empty'),
    ).toBe(true);
    expect(
      labelCallback?.call(
        { opacity: 1 } as TooltipModel<'doughnut'>,
        { label: 'Approved', raw: 0 } as TooltipItem<'doughnut'>,
      ),
    ).toBe('Approved: 0 (0.0%)');
  });

  it('destroys the Chart.js instance when the component is destroyed', () => {
    fixture.detectChanges();
    const chart = chartMocks.instances[0];

    fixture.destroy();

    expect(chart.destroyCalls).toBe(1);
  });
});
