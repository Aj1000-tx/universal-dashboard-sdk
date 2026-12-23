import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { ChartConfiguration, TooltipItem, TooltipModel } from 'chart.js';
import { vi } from 'vitest';
import { LineChart } from './line-chart';

interface MockChartInstance {
  data: ChartConfiguration<'line', number[], string>['data'];
  options: ChartConfiguration<'line', number[], string>['options'];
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
    data: ChartConfiguration<'line', number[], string>['data'];
    options: ChartConfiguration<'line', number[], string>['options'];
    updateCalls = 0;
    destroyCalls = 0;

    constructor(
      _canvas: HTMLCanvasElement,
      config: ChartConfiguration<'line', number[], string>,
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

describe('LineChart', () => {
  let fixture: ComponentFixture<LineChart>;

  beforeEach(async () => {
    chartMocks.instances.length = 0;
    await TestBed.configureTestingModule({
      imports: [LineChart],
    }).compileComponents();

    fixture = TestBed.createComponent(LineChart);
    fixture.componentRef.setInput('title', 'Monthly Applications');
    fixture.componentRef.setInput('labels', ['January', 'February', 'March']);
    fixture.componentRef.setInput('values', [10, 30, 20]);
  });

  it('creates a Chart.js line chart with the supplied labels and values', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const chart = chartMocks.instances[0];

    expect(element.querySelector('figcaption')?.textContent).toContain('Monthly Applications');
    expect(element.querySelector('canvas')).not.toBeNull();
    expect(chart.data.labels).toEqual(['January', 'February', 'March']);
    expect(chart.data.datasets[0].data).toEqual([10, 30, 20]);
  });

  it('uses exact hover values, highlights points, and enables the interactive legend', () => {
    fixture.detectChanges();

    const chart = chartMocks.instances[0];
    const dataset = chart.data.datasets[0];
    const tooltip = chart.options?.plugins?.tooltip;
    const labelCallback = tooltip?.callbacks?.label;

    expect(tooltip?.enabled).toBe(true);
    expect(
      labelCallback?.call(
        { opacity: 1 } as TooltipModel<'line'>,
        { label: 'February', raw: 30 } as TooltipItem<'line'>,
      ),
    ).toBe('February: 30');
    expect(dataset.pointHoverRadius).toBe(9);
    expect(chart.options?.plugins?.legend?.display).toBe(true);
  });

  it('uses inherited dashboard colors for axes, legend, and tooltips', () => {
    const host = fixture.nativeElement as HTMLElement;
    host.style.setProperty('--uds-dashboard-text', '#112233');
    host.style.setProperty('--uds-dashboard-muted-text', '#223344');
    host.style.setProperty('--uds-dashboard-surface', '#334455');
    host.style.setProperty('--uds-dashboard-border', '#445566');
    fixture.detectChanges();

    const chart = chartMocks.instances[0];
    expect(chart.options?.scales?.['x']?.ticks?.color).toBe('#223344');
    expect(chart.options?.scales?.['y']?.grid?.color).toBe('#445566');
    expect(chart.options?.plugins?.legend?.labels?.color).toBe('#112233');
    expect(chart.options?.plugins?.tooltip?.backgroundColor).toBe('#334455');
    expect(chart.options?.plugins?.tooltip?.titleColor).toBe('#112233');
    expect(chart.data.datasets[0].borderColor).toBe('#2563eb');
  });

  it('updates chart data and color when inputs change', () => {
    fixture.detectChanges();
    const chart = chartMocks.instances[0];

    fixture.componentRef.setInput('values', [12, 35, 25]);
    fixture.componentRef.setInput('lineColor', '#dc2626');
    fixture.detectChanges();

    expect(chart.data.datasets[0].data).toEqual([12, 35, 25]);
    expect(chart.data.datasets[0].borderColor).toBe('#dc2626');
    expect(chart.updateCalls).toBe(1);
  });

  it('shows a friendly message when there is no chart data', () => {
    fixture.componentRef.setInput('labels', []);
    fixture.componentRef.setInput('values', []);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.line-chart__empty')?.textContent).toContain(
      'No data available yet.',
    );
    expect(element.querySelector('canvas')?.classList.contains('line-chart__canvas--empty')).toBe(
      true,
    );
  });

  it('destroys the Chart.js instance when the component is destroyed', () => {
    fixture.detectChanges();
    const chart = chartMocks.instances[0];

    fixture.destroy();

    expect(chart.destroyCalls).toBe(1);
  });
});
