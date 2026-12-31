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
    const inputs = root.querySelectorAll<HTMLInputElement>('.swatches input');
    expect(Array.from(inputs, el => el.value)).toEqual(['#2563eb', '#16a34a']);
    inputs[1].value = '#222222';
    inputs[1].dispatchEvent(new Event('change'));
    expect(colorSpy).toHaveBeenCalledWith({ barColors: ['#2563eb', '#222222'] });
    root.querySelector<HTMLButtonElement>('.text-btn')!.click();
    expect(colorSpy).toHaveBeenCalledWith({ barColors: null });
  });

  it('preserves sibling inputs and colors across add, edit, reorder and remove', () => {
    renderWidget({ id:'b', type:'horizontal-bar-chart', title:'Bars',
      binding:{labels:'labels',values:'values'}, barColors:' #112233, #334455, ' });
    component.colorChange.subscribe(patch => {
      fixture.componentRef.setInput('widget', {...component.widget(), ...patch});
    });
    const root = fixture.nativeElement as HTMLElement;
    const inputs = () => root.querySelectorAll<HTMLInputElement>('.swatches input');
    const click = (selector:string) => {
      root.querySelector<HTMLButtonElement>(selector)!.click();
      fixture.detectChanges();
    };
    const first = inputs()[0];
    click('.add-color');
    expect(component.paletteColors()).toEqual(['#112233','#334455','#1E3A8A']);
    for (const [index,color] of [[1,'#abcdef'],[2,'#fedcba']] as const) {
      inputs()[index].value = color;
      inputs()[index].dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(inputs()[0]).toBe(first);
    }
    expect(component.paletteColors()).toEqual(['#112233','#abcdef','#fedcba']);
    click('[aria-label="Move color 3 up"]');
    expect(component.paletteColors()).toEqual(['#112233','#fedcba','#abcdef']);
    click('[aria-label="Remove color 2"]');
    expect(component.paletteColors()).toEqual(['#112233','#abcdef']);
    click('[aria-label="Remove color 2"]');
    expect(root.querySelector<HTMLButtonElement>('[aria-label="Remove color 1"]')!.disabled).toBe(true);
    click('.palettes button:nth-child(2)');
    expect(component.paletteColors()).toEqual(component.palettes[1].colors);
  });

  it('retains preset colors even when only one category is visible', () => {
    fixture.componentRef.setInput('categories',['North']);
    renderWidget({ id:'d', type:'doughnut-chart', title:'Share', binding:{labels:'l',values:'v'},
      sliceColors:['#123456','#abcdef','#765432'] });
    expect(fixture.nativeElement.querySelectorAll('.swatches input').length).toBe(3);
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
