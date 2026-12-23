import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { ChartConfiguration, TooltipItem, TooltipModel } from 'chart.js';
import type { TreemapDataPoint } from 'chartjs-chart-treemap';
import { vi } from 'vitest';
import { Treemap, TreemapItem } from './treemap';

interface MockChartInstance {
  type: ChartConfiguration<'treemap', TreemapItem[], string>['type'];
  data: ChartConfiguration<'treemap', TreemapItem[], string>['data'];
  options: ChartConfiguration<'treemap', TreemapItem[], string>['options'];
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

    type: ChartConfiguration<'treemap', TreemapItem[], string>['type'];
    data: ChartConfiguration<'treemap', TreemapItem[], string>['data'];
    options: ChartConfiguration<'treemap', TreemapItem[], string>['options'];
    updateCalls = 0;
    destroyCalls = 0;

    constructor(
      _canvas: HTMLCanvasElement,
      config: ChartConfiguration<'treemap', TreemapItem[], string>,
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
  },
}));

describe('Treemap', () => {
  let fixture: ComponentFixture<Treemap>;

  beforeEach(async () => {
    chartMocks.instances.length = 0;
    await TestBed.configureTestingModule({
      imports: [Treemap],
    }).compileComponents();

    fixture = TestBed.createComponent(Treemap);
    fixture.componentRef.setInput('title', 'Applications by Department');
    fixture.componentRef.setInput('data', [
      { department: 'Licensing', district: 'Bhopal', applications: 120 },
      { department: 'Licensing', district: 'Indore', applications: 80 },
      { department: 'E-Services', district: 'Bhopal', applications: 50 },
    ]);
    fixture.componentRef.setInput('groups', ['department', 'district']);
    fixture.componentRef.setInput('valueKey', 'applications');
  });

  it('creates a responsive treemap with hierarchical groups and labels', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const chart = chartMocks.instances[0];
    const dataset = chart.data.datasets[0];

    expect(chart.type).toBe('treemap');
    expect(element.querySelector('figcaption')?.textContent).toContain(
      'Applications by Department',
    );
    expect(dataset.data).toEqual([
      { department: 'Licensing', district: 'Bhopal', applications: 120 },
      { department: 'Licensing', district: 'Indore', applications: 80 },
      { department: 'E-Services', district: 'Bhopal', applications: 50 },
    ]);
    expect(dataset.groups).toEqual(['department', 'district']);
    expect(dataset.key).toBe('applications');
    expect(dataset.labels?.display).toBe(true);
    expect(dataset.captions?.display).toBe(true);
    expect(chart.options?.responsive).toBe(true);
    expect(element.textContent).toContain('Licensing / Bhopal: 120');
  });

  it('uses inherited dashboard colors for chart text and tooltips', () => {
    const host = fixture.nativeElement as HTMLElement;
    host.style.setProperty('--uds-dashboard-text', '#112233');
    host.style.setProperty('--uds-dashboard-surface', '#334455');
    host.style.setProperty('--uds-dashboard-border', '#445566');
    fixture.detectChanges();

    const chart = chartMocks.instances[0];
    const dataset = chart.data.datasets[0];
    expect(chart.options?.color).toBe('#112233');
    expect(chart.options?.plugins?.tooltip?.backgroundColor).toBe('#334455');
    expect(chart.options?.plugins?.tooltip?.titleColor).toBe('#112233');
    expect(dataset.borderColor).toBe('#334455');
  });

  it('shows exact original values in tooltips', () => {
    fixture.detectChanges();

    const chart = chartMocks.instances[0];
    const labelCallback = chart.options?.plugins?.tooltip?.callbacks?.label;
    const tooltipItem = {
      parsed: { g: 'Bhopal', v: 120 } as TreemapDataPoint,
    } as TooltipItem<'treemap'>;

    expect(
      labelCallback?.call({ opacity: 1 } as TooltipModel<'treemap'>, tooltipItem),
    ).toBe('Bhopal: 120');
  });

  it('uses the configured palette based on hierarchy depth', () => {
    fixture.componentRef.setInput('colors', ['#111111', '#eeeeee']);
    fixture.detectChanges();

    const dataset = chartMocks.instances[0].data.datasets[0];
    const colorCallback =
      typeof dataset.backgroundColor === 'function' ? dataset.backgroundColor : undefined;

    expect(colorCallback).toBeDefined();
    expect(
      colorCallback?.(
        { raw: { l: 0 } as TreemapDataPoint } as Parameters<NonNullable<typeof colorCallback>>[0],
        {},
      ),
    ).toBe('#111111');
    expect(
      colorCallback?.(
        { raw: { l: 1 } as TreemapDataPoint } as Parameters<NonNullable<typeof colorCallback>>[0],
        {},
      ),
    ).toBe('#eeeeee');
  });

  it('updates data and grouping without recreating the chart', () => {
    fixture.detectChanges();
    const chart = chartMocks.instances[0];

    fixture.componentRef.setInput('data', [
      { service: 'Payments', district: 'Dewas', count: 40 },
    ]);
    fixture.componentRef.setInput('groups', ['service', 'district']);
    fixture.componentRef.setInput('valueKey', 'count');
    fixture.componentRef.setInput('title', 'Updated Treemap');
    fixture.detectChanges();

    expect(chartMocks.instances).toHaveLength(1);
    expect(chart.data.datasets[0].data).toEqual([
      { service: 'Payments', district: 'Dewas', count: 40 },
    ]);
    expect(chart.data.datasets[0].groups).toEqual(['service', 'district']);
    expect(chart.data.datasets[0].key).toBe('count');
    expect(chart.data.datasets[0].label).toBe('Updated Treemap');
    expect(chart.updateCalls).toBe(1);
  });

  it('shows an empty state for empty data or zero-only values', () => {
    fixture.componentRef.setInput('data', [
      { department: 'Licensing', district: 'Bhopal', applications: 0 },
    ]);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.treemap__empty')?.textContent).toContain(
      'No data available yet.',
    );
    expect(element.querySelector('.treemap__canvas--empty')).not.toBeNull();
  });

  it('rejects empty or repeated grouping keys', () => {
    fixture.componentRef.setInput('groups', []);
    expect(() => fixture.componentInstance.chartData()).toThrow(
      'Treemap must have at least one non-empty group key.',
    );

    fixture.componentRef.setInput('groups', ['department', 'department']);
    expect(() => fixture.componentInstance.chartData()).toThrow(
      'Treemap group keys must be unique.',
    );

    fixture.componentRef.setInput('groups', ['department']);
    fixture.componentRef.setInput('valueKey', 'department');
    expect(() => fixture.componentInstance.chartData()).toThrow(
      'Treemap valueKey must be non-empty and distinct from group keys.',
    );
  });

  it('rejects missing group values and invalid numeric values', () => {
    fixture.componentRef.setInput('data', [{ district: 'Bhopal', applications: 10 }]);
    expect(() => fixture.componentInstance.chartData()).toThrow(
      'Treemap item is missing a valid group value for "department".',
    );

    fixture.componentRef.setInput('data', [
      { department: 'Licensing', district: 'Bhopal', applications: -1 },
    ]);
    expect(() => fixture.componentInstance.chartData()).toThrow(
      'Treemap item values for "applications" must be finite non-negative numbers.',
    );

    fixture.componentRef.setInput('data', [
      { department: 'Licensing', district: 'Bhopal', applications: Number.NaN },
    ]);
    expect(() => fixture.componentInstance.chartData()).toThrow(
      'Treemap item values for "applications" must be finite non-negative numbers.',
    );
  });

  it('destroys the Chart.js instance when the component is destroyed', () => {
    fixture.detectChanges();
    const chart = chartMocks.instances[0];

    fixture.destroy();

    expect(chart.destroyCalls).toBe(1);
  });
});
