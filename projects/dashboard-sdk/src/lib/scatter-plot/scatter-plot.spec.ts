import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { ChartConfiguration, TooltipItem, TooltipModel } from 'chart.js';
import { vi } from 'vitest';
import { ScatterPlot } from './scatter-plot';

interface MockChartInstance {
  data: ChartConfiguration<'scatter'>['data'];
  options: ChartConfiguration<'scatter'>['options'];
  updateCalls: number;
  destroyCalls: number;
  visibility: Map<number, boolean>;
  update(): void;
  destroy(): void;
  setDatasetVisibility(index: number, visible: boolean): void;
}

const chartMocks = vi.hoisted(() => ({
  instances: [] as MockChartInstance[],
}));

vi.mock('chart.js/auto', () => ({
  default: class {
    data: ChartConfiguration<'scatter'>['data'];
    options: ChartConfiguration<'scatter'>['options'];
    updateCalls = 0;
    destroyCalls = 0;
    visibility = new Map<number, boolean>();

    constructor(_canvas: HTMLCanvasElement, config: ChartConfiguration<'scatter'>) {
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

    setDatasetVisibility(index: number, visible: boolean): void {
      this.visibility.set(index, visible);
    }
  },
}));

describe('ScatterPlot', () => {
  let fixture: ComponentFixture<ScatterPlot>;

  beforeEach(async () => {
    chartMocks.instances.length = 0;
    await TestBed.configureTestingModule({
      imports: [ScatterPlot],
    }).compileComponents();

    fixture = TestBed.createComponent(ScatterPlot);
    fixture.componentRef.setInput('title', 'Applications by District');
    fixture.componentRef.setInput('datasets', [
      {
        label: 'Applications',
        color: '#2563eb',
        points: [
          { x: 10, y: 20 },
          { x: 30, y: 45 },
        ],
      },
      {
        label: 'Approvals',
        color: '#16a34a',
        points: [{ x: 15, y: 12 }],
      },
    ]);
  });

  it('creates a responsive native scatter chart with numeric coordinates and axes', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const chart = chartMocks.instances[0];

    expect(element.querySelector('figcaption')?.textContent).toContain(
      'Applications by District',
    );
    expect(chart.data.datasets).toHaveLength(2);
    expect(chart.data.datasets[0].label).toBe('Applications');
    expect(chart.data.datasets[0].data).toEqual([
      { x: 10, y: 20 },
      { x: 30, y: 45 },
    ]);
    expect(chart.data.datasets[0].backgroundColor).toBe('#2563eb');
    expect(chart.data.datasets[1].borderColor).toBe('#16a34a');
    expect(chart.options?.responsive).toBe(true);
    expect(chart.options?.scales?.['x']?.type).toBe('linear');
    expect(chart.options?.scales?.['y']?.type).toBe('linear');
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
    expect(chart.data.datasets[0].backgroundColor).toBe('#2563eb');
  });

  it('shows exact X and Y coordinates in tooltips', () => {
    fixture.detectChanges();

    const chart = chartMocks.instances[0];
    const labelCallback = chart.options?.plugins?.tooltip?.callbacks?.label;
    const tooltipItem = {
      dataset: { label: 'Applications' },
      parsed: { x: 10.25, y: 20.5 },
    } as TooltipItem<'scatter'>;

    expect(
      labelCallback?.call({ opacity: 1 } as TooltipModel<'scatter'>, tooltipItem),
    ).toBe('Applications: x=10.25, y=20.5');
  });

  it('toggles dataset visibility from the accessible legend', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const button = element.querySelector<HTMLButtonElement>('.scatter-plot__legend-button');
    const chart = chartMocks.instances[0];

    expect(element.querySelector('ul')?.getAttribute('aria-label')).toBe('Chart legend');
    expect(button?.getAttribute('aria-pressed')).toBe('true');

    button?.click();
    fixture.detectChanges();

    expect(button?.getAttribute('aria-pressed')).toBe('false');
    expect(chart.visibility.get(0)).toBe(false);
    expect(chart.updateCalls).toBe(1);

    button?.click();
    fixture.detectChanges();

    expect(button?.getAttribute('aria-pressed')).toBe('true');
    expect(chart.visibility.get(0)).toBe(true);
    expect(chart.updateCalls).toBe(2);
  });

  it('updates datasets and title without recreating the chart', () => {
    fixture.detectChanges();
    const chart = chartMocks.instances[0];

    fixture.componentRef.setInput('title', 'Updated Scatter Plot');
    fixture.componentRef.setInput('datasets', [
      {
        label: 'Revised data',
        color: '#dc2626',
        points: [{ x: 4, y: 8 }],
      },
    ]);
    fixture.detectChanges();

    expect(chartMocks.instances).toHaveLength(1);
    expect(chart.data.datasets).toHaveLength(1);
    expect(chart.data.datasets[0].label).toBe('Revised data');
    expect(chart.data.datasets[0].data).toEqual([{ x: 4, y: 8 }]);
    expect(chart.data.datasets[0].backgroundColor).toBe('#dc2626');
    expect(chart.updateCalls).toBe(1);
  });

  it('shows an empty state when all datasets contain no points', () => {
    fixture.componentRef.setInput('datasets', [
      { label: 'Empty series', color: '#2563eb', points: [] },
    ]);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.scatter-plot__empty')?.textContent).toContain(
      'No data available yet.',
    );
    expect(
      element.querySelector('canvas')?.classList.contains('scatter-plot__canvas--empty'),
    ).toBe(true);
  });

  it('destroys the Chart.js instance when the component is destroyed', () => {
    fixture.detectChanges();
    const chart = chartMocks.instances[0];

    fixture.destroy();

    expect(chart.destroyCalls).toBe(1);
  });
});
