import { TestBed } from '@angular/core/testing';
import type { DashboardWidget } from 'dashboard-sdk';
import { vi } from 'vitest';
import { WidgetColorEditorComponent } from './widget-color-editor.component';

describe('WidgetColorEditorComponent', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<WidgetColorEditorComponent>>;
  let component: WidgetColorEditorComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WidgetColorEditorComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(WidgetColorEditorComponent);
    component = fixture.componentInstance;
  });

  function renderWidget(widget: DashboardWidget): void {
    fixture.componentRef.setInput('widget', widget);
    fixture.detectChanges();
  }

  it('edits individual slices without replacing the other colors',()=>{
    fixture.componentRef.setInput('categories',['A','B','C']);
    renderWidget({type:'pie-chart',id:'pie',title:'Share',binding:{labels:'l',values:'v'},
      sliceColors:['#112233','#334455','#778899']});
    const spy=vi.fn();
    component.colorChange.subscribe(spy);
    const swatches=fixture.nativeElement.querySelectorAll('.swatches input');
    expect(swatches.length).toBe(3);
    swatches[1].value='#ef1234';
    swatches[1].dispatchEvent(new Event('change'));
    expect(spy).toHaveBeenCalledWith({sliceColors:['#112233','#ef1234','#778899']});
  });

  it('exposes only supported color properties for a bar chart', () => {
    const colorSpy = vi.fn();
    component.colorChange.subscribe(colorSpy);
    renderWidget({
      id: 'bars',
      type: 'bar-chart',
      title: 'Bars',
      binding: { labels: 'categories.labels', values: 'categories.values' },
      barColors: ['#2563eb', '#16a34a'],
    });

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('.color-row').length).toBe(1);
    expect(root.querySelector<HTMLInputElement>('input[aria-label="Bar colors (comma-separated)"]')?.value)
      .toBe('#2563eb, #16a34a');

    const input = root.querySelector<HTMLInputElement>('input[aria-label="Bar colors (comma-separated)"]')!;
    input.value = '#111111, #222222';
    input.dispatchEvent(new Event('change'));
    expect(colorSpy).toHaveBeenCalledWith({ barColors: ['#111111', '#222222'] });

    input.value = '';
    input.dispatchEvent(new Event('change'));
    expect(colorSpy).toHaveBeenCalledWith({ barColors: null });
  });

  it('exposes line/fill colors for area charts and palette/noData colors for district maps', () => {
    const colorSpy = vi.fn();
    component.colorChange.subscribe(colorSpy);
    renderWidget({
      id: 'area',
      type: 'area-chart',
      title: 'Area',
      binding: { labels: 'series.labels', values: 'series.values' },
      lineColor: '#123456',
      fillColor: 'rgba(18, 52, 86, 0.2)',
    });

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('.color-row').length).toBe(2);
    expect(root.querySelector<HTMLInputElement>('input[aria-label="Fill color"]')?.value)
      .toBe('rgba(18, 52, 86, 0.2)');

    renderWidget({
      id: 'map',
      type: 'district-map',
      title: 'Map',
      binding: { geoJson: 'districtMap.geoJson', values: 'districtMap.values' },
      noDataColor: '#cbd5e1',
    });
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.color-row').length).toBe(2);
    expect((fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[aria-label="No-data color"]')?.value)
      .toBe('#cbd5e1');

    renderWidget({
      id: 'kpi',
      type: 'statistic-card',
      title: 'KPI',
      binding: { value: 'summary.value' },
    });
    expect(fixture.nativeElement.querySelectorAll('.color-row').length).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('no SDK color properties');
  });
});
