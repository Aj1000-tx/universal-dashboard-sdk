import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { ChartConfiguration, TooltipItem, TooltipModel } from 'chart.js';
import type { MatrixDataPoint } from 'chartjs-chart-matrix';
import { vi } from 'vitest';
import { Heatmap } from './heatmap';

type TestHeatmapCell = MatrixDataPoint & { x: string; y: string; v: number };

interface MockChartInstance {
  data: ChartConfiguration<'matrix', TestHeatmapCell[], string>['data'];
  options: ChartConfiguration<'matrix', TestHeatmapCell[], string>['options'];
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
    static register(..._items: unknown[]): void {}

    data: ChartConfiguration<'matrix', TestHeatmapCell[], string>['data'];
    options: ChartConfiguration<'matrix', TestHeatmapCell[], string>['options'];
    updateCalls = 0;
    destroyCalls = 0;

    constructor(
      _canvas: HTMLCanvasElement,
      config: ChartConfiguration<'matrix', TestHeatmapCell[], string>,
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

describe('Heatmap', () => {
  let fixture: ComponentFixture<Heatmap>;

  beforeEach(async () => {
    chartMocks.instances.length = 0;
    await TestBed.configureTestingModule({
      imports: [Heatmap],
    }).compileComponents();

    fixture = TestBed.createComponent(Heatmap);
    fixture.componentRef.setInput('title', 'Applications by District and Month');
    fixture.componentRef.setInput('rows', ['Bhopal', 'Indore']);
    fixture.componentRef.setInput('columns', ['January', 'February']);
    fixture.componentRef.setInput('values', [
      [10, 20],
      [30, null],
    ]);
  });

  it('creates a responsive matrix chart with labeled cells and a color scale', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const chart = chartMocks.instances[0];

    expect(element.querySelector('figcaption')?.textContent).toContain(
      'Applications by District and Month',
    );
    expect(chart.data.datasets).toHaveLength(1);
    expect(chart.data.datasets[0].data).toEqual([
      { x: 0, y: 0, v: 10 },
      { x: 1, y: 0, v: 20 },
      { x: 0, y: 1, v: 30 },
    ]);
    expect(chart.options?.responsive).toBe(true);
    expect(chart.options?.scales?.['x']?.type).toBe('linear');
    expect(chart.options?.scales?.['y']?.type).toBe('linear');
    expect(element.querySelector('[aria-label^="Heatmap value color scale"]')).not.toBeNull();
  });

  it('uses inherited dashboard colors for axes and tooltips without changing the heatmap palette', () => {
    const host = fixture.nativeElement as HTMLElement;
    host.style.setProperty('--uds-dashboard-text', '#112233');
    host.style.setProperty('--uds-dashboard-muted-text', '#223344');
    host.style.setProperty('--uds-dashboard-surface', '#334455');
    host.style.setProperty('--uds-dashboard-border', '#445566');
    fixture.detectChanges();

    const chart = chartMocks.instances[0];
    expect(chart.options?.scales?.['x']?.ticks?.color).toBe('#223344');
    expect(chart.options?.scales?.['y']?.ticks?.color).toBe('#223344');
    expect(chart.options?.plugins?.tooltip?.backgroundColor).toBe('#334455');
    expect(chart.options?.plugins?.tooltip?.titleColor).toBe('#112233');
    expect(chart.data.datasets[0].borderColor).toBe('#334455');
  });

  it('maps numeric values to the configured palette and shows exact tooltip coordinates', () => {
    fixture.componentRef.setInput('colors', ['#000000', '#ffffff']);
    fixture.detectChanges();

    const chart = chartMocks.instances[0];
    const color = chart.data.datasets[0].backgroundColor;
    const colorCallback = typeof color === 'function' ? color : undefined;
    const tooltipCallback = chart.options?.plugins?.tooltip?.callbacks?.label;
    const tooltipItem = {
      dataIndex: 1,
      raw: { x: 1, y: 0, v: 20 },
    } as TooltipItem<'matrix'>;

    expect(colorCallback).toBeDefined();
    expect(
      colorCallback?.({ dataIndex: 0 } as Parameters<NonNullable<typeof colorCallback>>[0], {}),
    ).toBe('#000000');
    expect(
      colorCallback?.({ dataIndex: 2 } as Parameters<NonNullable<typeof colorCallback>>[0], {}),
    ).toBe('#ffffff');
    expect(
      tooltipCallback?.call({ opacity: 1 } as TooltipModel<'matrix'>, tooltipItem),
    ).toBe('Bhopal, February: 20');
  });

  it('updates cells and axis labels without recreating the chart', () => {
    fixture.detectChanges();
    const chart = chartMocks.instances[0];

    fixture.componentRef.setInput('rows', ['South']);
    fixture.componentRef.setInput('columns', ['March', 'April']);
    fixture.componentRef.setInput('values', [[5, 15]]);
    fixture.detectChanges();

    expect(chartMocks.instances).toHaveLength(1);
    expect(chart.data.datasets[0].data).toEqual([
      { x: 0, y: 0, v: 5 },
      { x: 1, y: 0, v: 15 },
    ]);
    expect(chart.updateCalls).toBe(1);
  });

  it('shows an empty state when all cells are missing', () => {
    fixture.componentRef.setInput('values', [
      [null, null],
      [null, null],
    ]);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.heatmap__empty')?.textContent).toContain(
      'No data available yet.',
    );
    expect(element.querySelector('.heatmap__canvas--empty')).not.toBeNull();
    expect(element.querySelector('.heatmap__color-scale')).toBeNull();
  });

  it('rejects a row count that does not match the row labels', () => {
    fixture.componentRef.setInput('values', [[1, 2]]);

    expect(() => fixture.componentInstance.chartData()).toThrow(
      'Heatmap values must have one row per row label.',
    );
  });

  it('rejects row values that do not match the column labels', () => {
    fixture.componentRef.setInput('values', [[1], [2]]);

    expect(() => fixture.componentInstance.chartData()).toThrow(
      'Heatmap row values must match the number of column labels.',
    );
  });

  it('rejects non-finite numeric values', () => {
    fixture.componentRef.setInput('values', [
      [Number.POSITIVE_INFINITY, 2],
      [3, 4],
    ]);

    expect(() => fixture.componentInstance.chartData()).toThrow(
      'Heatmap values must be finite numbers or null.',
    );
  });

  it('destroys the Chart.js instance when the component is destroyed', () => {
    fixture.detectChanges();
    const chart = chartMocks.instances[0];

    fixture.destroy();

    expect(chart.destroyCalls).toBe(1);
  });
});
