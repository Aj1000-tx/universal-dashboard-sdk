import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { ChartConfiguration, TooltipItem, TooltipModel } from 'chart.js';
import { vi } from 'vitest';
import { AreaChart } from './area-chart';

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

describe('AreaChart', () => {
  let fixture: ComponentFixture<AreaChart>;

  beforeEach(async () => {
    chartMocks.instances.length = 0;
    await TestBed.configureTestingModule({
      imports: [AreaChart],
    }).compileComponents();

    fixture = TestBed.createComponent(AreaChart);
    fixture.componentRef.setInput('title', 'Monthly Applications');
    fixture.componentRef.setInput('labels', ['January', 'February', 'March']);
    fixture.componentRef.setInput('values', [10, 30, 20]);
  });

  it('creates a filled Chart.js line chart with the supplied labels and values', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const chart = chartMocks.instances[0];

    expect(element.querySelector('figcaption')?.textContent).toContain('Monthly Applications');
    expect(element.querySelector('canvas')).not.toBeNull();
    expect(chart.data.labels).toEqual(['January', 'February', 'March']);
    expect(chart.data.datasets[0].data).toEqual([10, 30, 20]);
    expect(chart.data.datasets[0].fill).toBe(true);
    expect(chart.options?.responsive).toBe(true);
  });

  it('uses the configured line and fill colors, exact tooltip values, and an interactive legend', () => {
    fixture.componentRef.setInput('lineColor', '#dc2626');
    fixture.componentRef.setInput('fillColor', 'rgba(220, 38, 38, 0.25)');
    fixture.detectChanges();

    const chart = chartMocks.instances[0];
    const dataset = chart.data.datasets[0];
    const tooltip = chart.options?.plugins?.tooltip;
    const labelCallback = tooltip?.callbacks?.label;
    const legend = chart.options?.plugins?.legend;

    expect(dataset.borderColor).toBe('#dc2626');
    expect(dataset.backgroundColor).toBe('rgba(220, 38, 38, 0.25)');
    expect(tooltip?.enabled).toBe(true);
    expect(
      labelCallback?.call(
        { opacity: 1 } as TooltipModel<'line'>,
        { label: 'February', raw: 30 } as TooltipItem<'line'>,
      ),
    ).toBe('February: 30');
    expect(legend?.display).toBe(true);
    expect(legend?.position).toBe('top');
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
    expect(chart.options?.plugins?.tooltip?.bodyColor).toBe('#112233');
    expect(chart.data.datasets[0].borderColor).toBe('#2563eb');
  });

  it('updates the existing chart instance when inputs change', () => {
    fixture.detectChanges();
    const chart = chartMocks.instances[0];

    fixture.componentRef.setInput('title', 'Updated Applications');
    fixture.componentRef.setInput('labels', ['April', 'May']);
    fixture.componentRef.setInput('values', [15, 25]);
    fixture.componentRef.setInput('lineColor', '#16a34a');
    fixture.componentRef.setInput('fillColor', 'rgba(22, 163, 74, 0.2)');
    fixture.detectChanges();

    expect(chartMocks.instances).toHaveLength(1);
    expect(chart.data.labels).toEqual(['April', 'May']);
    expect(chart.data.datasets[0].label).toBe('Updated Applications');
    expect(chart.data.datasets[0].data).toEqual([15, 25]);
    expect(chart.data.datasets[0].borderColor).toBe('#16a34a');
    expect(chart.data.datasets[0].backgroundColor).toBe('rgba(22, 163, 74, 0.2)');
    expect(chart.updateCalls).toBe(1);
  });

  it('shows a friendly message when there is no chart data', () => {
    fixture.componentRef.setInput('labels', []);
    fixture.componentRef.setInput('values', []);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.area-chart__empty')?.textContent).toContain(
      'No data available yet.',
    );
    expect(element.querySelector('canvas')?.classList.contains('area-chart__canvas--empty')).toBe(
      true,
    );
    expect(element.querySelector('canvas')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('destroys the Chart.js instance when the component is destroyed', () => {
    fixture.detectChanges();
    const chart = chartMocks.instances[0];

    fixture.destroy();

    expect(chart.destroyCalls).toBe(1);
  });
});
