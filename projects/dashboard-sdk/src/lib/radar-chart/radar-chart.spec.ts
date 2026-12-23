import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { ChartConfiguration, TooltipItem, TooltipModel } from 'chart.js';
import { vi } from 'vitest';
import { RadarChart } from './radar-chart';

interface MockChartInstance {
  data: ChartConfiguration<'radar', number[], string>['data'];
  options: ChartConfiguration<'radar', number[], string>['options'];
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
    data: ChartConfiguration<'radar', number[], string>['data'];
    options: ChartConfiguration<'radar', number[], string>['options'];
    updateCalls = 0;
    destroyCalls = 0;
    visibility = new Map<number, boolean>();

    constructor(
      _canvas: HTMLCanvasElement,
      config: ChartConfiguration<'radar', number[], string>,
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

    setDatasetVisibility(index: number, visible: boolean): void {
      this.visibility.set(index, visible);
    }
  },
}));

describe('RadarChart', () => {
  let fixture: ComponentFixture<RadarChart>;

  beforeEach(async () => {
    chartMocks.instances.length = 0;
    await TestBed.configureTestingModule({
      imports: [RadarChart],
    }).compileComponents();

    fixture = TestBed.createComponent(RadarChart);
    fixture.componentRef.setInput('title', 'Department Performance');
    fixture.componentRef.setInput('labels', ['Applications', 'Approvals', 'Processing']);
    fixture.componentRef.setInput('datasets', [
      {
        label: 'District A',
        color: '#2563eb',
        values: [80, 65, 50],
      },
      {
        label: 'District B',
        color: '#16a34a',
        values: [70, 90, 60],
      },
    ]);
  });

  it('creates a responsive native radar chart with the supplied datasets and radial scale', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const chart = chartMocks.instances[0];

    expect(element.querySelector('figcaption')?.textContent).toContain(
      'Department Performance',
    );
    expect(chart.data.labels).toEqual(['Applications', 'Approvals', 'Processing']);
    expect(chart.data.datasets).toHaveLength(2);
    expect(chart.data.datasets[0].label).toBe('District A');
    expect(chart.data.datasets[0].data).toEqual([80, 65, 50]);
    expect(chart.data.datasets[0].borderColor).toBe('#2563eb');
    expect(chart.data.datasets[1].backgroundColor).toBe('#16a34a');
    expect(chart.options?.responsive).toBe(true);
    expect(chart.options?.scales?.['r']?.beginAtZero).toBe(true);
  });

  it('uses inherited dashboard colors for radial labels, grid, and tooltips', () => {
    const host = fixture.nativeElement as HTMLElement;
    host.style.setProperty('--uds-dashboard-text', '#112233');
    host.style.setProperty('--uds-dashboard-muted-text', '#223344');
    host.style.setProperty('--uds-dashboard-surface', '#334455');
    host.style.setProperty('--uds-dashboard-border', '#445566');
    fixture.detectChanges();

    const chart = chartMocks.instances[0];
    expect(chart.options?.scales?.['r']?.pointLabels?.color).toBe('#223344');
    expect(chart.options?.scales?.['r']?.grid?.color).toBe('#445566');
    expect(chart.options?.plugins?.legend?.labels?.color).toBe('#112233');
    expect(chart.options?.plugins?.tooltip?.backgroundColor).toBe('#334455');
    expect(chart.data.datasets[0].backgroundColor).toBe('#2563eb');
  });

  it('shows exact category values in tooltips', () => {
    fixture.detectChanges();

    const chart = chartMocks.instances[0];
    const labelCallback = chart.options?.plugins?.tooltip?.callbacks?.label;
    const tooltipItem = {
      dataset: { label: 'District A' },
      label: 'Applications',
      raw: 80,
    } as TooltipItem<'radar'>;

    expect(
      labelCallback?.call({ opacity: 1 } as TooltipModel<'radar'>, tooltipItem),
    ).toBe('District A: Applications: 80');
  });

  it('toggles dataset visibility from the accessible HTML legend', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const button = element.querySelector<HTMLButtonElement>('.radar-chart__legend-button');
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

  it('updates chart inputs without recreating the Chart.js instance', () => {
    fixture.detectChanges();
    const chart = chartMocks.instances[0];

    fixture.componentRef.setInput('title', 'Updated Performance');
    fixture.componentRef.setInput('labels', ['Quality', 'Timeliness']);
    fixture.componentRef.setInput('datasets', [
      {
        label: 'Updated district',
        color: '#dc2626',
        values: [95, 88],
      },
    ]);
    fixture.detectChanges();

    expect(chartMocks.instances).toHaveLength(1);
    expect(chart.data.labels).toEqual(['Quality', 'Timeliness']);
    expect(chart.data.datasets).toHaveLength(1);
    expect(chart.data.datasets[0].label).toBe('Updated district');
    expect(chart.data.datasets[0].data).toEqual([95, 88]);
    expect(chart.data.datasets[0].borderColor).toBe('#dc2626');
    expect(chart.updateCalls).toBe(1);
  });

  it('shows an empty state when category labels or datasets are missing', () => {
    fixture.componentRef.setInput('labels', []);
    fixture.componentRef.setInput('datasets', []);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.radar-chart__empty')?.textContent).toContain(
      'No data available yet.',
    );
    expect(
      element.querySelector('canvas')?.classList.contains('radar-chart__canvas--empty'),
    ).toBe(true);
  });

  it('rejects datasets whose value count does not match the category labels', () => {
    fixture.componentRef.setInput('datasets', [
      { label: 'Invalid district', color: '#2563eb', values: [10] },
    ]);

    expect(() => fixture.componentInstance.chartData()).toThrow(
      'Radar chart dataset values must match the number of category labels.',
    );
  });

  it('rejects non-finite dataset values', () => {
    fixture.componentRef.setInput('datasets', [
      { label: 'Invalid district', color: '#2563eb', values: [Number.NaN, 20, 30] },
    ]);

    expect(() => fixture.componentInstance.chartData()).toThrow(
      'Radar chart values must be finite numbers.',
    );
  });

  it('destroys the Chart.js instance when the component is destroyed', () => {
    fixture.detectChanges();
    const chart = chartMocks.instances[0];

    fixture.destroy();

    expect(chart.destroyCalls).toBe(1);
  });
});
