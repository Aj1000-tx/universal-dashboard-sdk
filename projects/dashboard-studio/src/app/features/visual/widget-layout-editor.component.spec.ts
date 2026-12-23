import { TestBed } from '@angular/core/testing';
import type { DashboardBarChartWidget } from 'dashboard-sdk';
import { vi } from 'vitest';
import { WidgetLayoutEditorComponent } from './widget-layout-editor.component';

const WIDGET: DashboardBarChartWidget = {
  id: 'bars-1',
  type: 'bar-chart',
  title: 'Bars',
  binding: { labels: 'categories.labels', values: 'categories.values' },
  layout: {
    column: 2,
    row: 1,
    columnSpan: 4,
    rowSpan: 2,
    responsive: { small: { columnSpan: 1 } },
  },
};

describe('WidgetLayoutEditorComponent', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<WidgetLayoutEditorComponent>>;
  let component: WidgetLayoutEditorComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WidgetLayoutEditorComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(WidgetLayoutEditorComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('widget', WIDGET);
    fixture.detectChanges();
  });

  it('shows base placement and emits positive integer updates', () => {
    const changeSpy = vi.fn();
    component.layoutChange.subscribe(changeSpy);

    const root = fixture.nativeElement as HTMLElement;
    const columnSpanInput = root.querySelector<HTMLInputElement>('input[aria-label="Column span"]')!;
    expect(columnSpanInput.value).toBe('4');

    columnSpanInput.value = '6';
    columnSpanInput.dispatchEvent(new Event('change'));
    expect(changeSpy).toHaveBeenCalledWith({
      widgetId: 'bars-1',
      target: 'base',
      placement: { columnSpan: 6 },
    });

    columnSpanInput.value = '0';
    columnSpanInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(changeSpy).toHaveBeenCalledTimes(1);
    expect(root.textContent).toContain('positive whole numbers');
  });

  it('switches to responsive breakpoint targets and emits scoped overrides', () => {
    const changeSpy = vi.fn();
    component.layoutChange.subscribe(changeSpy);

    const root = fixture.nativeElement as HTMLElement;
    Array.from(root.querySelectorAll<HTMLButtonElement>('.target-buttons .choice-btn'))
      .find((button) => button.textContent?.trim() === 'small')!.click();
    fixture.detectChanges();

    expect(root.querySelector<HTMLInputElement>('input[aria-label="Column span"]')?.value).toBe('1');
    expect(root.querySelector<HTMLInputElement>('input[aria-label="Column start"]')?.placeholder).toBe('Inherited: 2');

    const rowSpanInput = root.querySelector<HTMLInputElement>('input[aria-label="Row span"]')!;
    rowSpanInput.value = '3';
    rowSpanInput.dispatchEvent(new Event('change'));
    expect(changeSpy).toHaveBeenCalledWith({
      widgetId: 'bars-1',
      target: 'small',
      placement: { rowSpan: 3 },
    });

    Array.from(root.querySelectorAll<HTMLButtonElement>('button'))
      .find((button) => button.textContent?.includes('Clear small override'))!.click();
    expect(changeSpy).toHaveBeenCalledWith({
      widgetId: 'bars-1',
      target: 'small',
      placement: null,
    });
  });
});
