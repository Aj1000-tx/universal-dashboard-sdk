import { TestBed } from '@angular/core/testing';
import { validateDashboardConfig } from 'dashboard-sdk';
import { StudioEditorStore } from './studio-editor.store';
import { WidgetLayoutEditorComponent } from '../features/visual/widget-layout-editor.component';

describe('presentation layout', () => {
  it('appends beneath the tallest card and reflows a preset in one history entry', () => {
    const store = TestBed.inject(StudioEditorStore);
    const first = store.addWidget('bar-chart')!;
    const second = store.addWidget('line-chart')!;
    expect(first.layout).toEqual({column:1,row:1,columnSpan:6,rowSpan:4});
    expect(second.layout?.row).toBe(5);
    const editor = TestBed.createComponent(WidgetLayoutEditorComponent);
    editor.componentRef.setInput('widget', first);
    editor.componentInstance.layoutChange.subscribe(change => {
      if (change.preset) store.resizePreset(change.widgetId,change.target,...change.preset);
    });
    editor.detectChanges();
    const buttons = Array.from(editor.nativeElement.querySelectorAll('[aria-label="Widget size"] button')) as HTMLButtonElement[];
    expect(buttons.length).toBe(4);
    for(const [index, [columnSpan,rowSpan]] of [[3,3],[4,4],[6,4],[12,6]].entries()){
      buttons[index].click();
      expect(store.widgets()[0].layout).toMatchObject({columnSpan,rowSpan});
    }
    expect(store.widgets()[1].layout?.row).toBe(7);
    store.undo();
    expect(store.widgets()[1].layout?.row).toBe(5);
    store.redo();
    expect(store.widgets()[1].layout?.row).toBe(7);
    expect(store.addWidget('pie-chart')!.layout?.row).toBe(11);
  });

  it('round-trips collection and SQL without replacing the card layout', () => {
    const store = TestBed.inject(StudioEditorStore);
    const w=store.addWidget('statistic-card')!;
    store.setCollection(' Finance ');
    store.bindResult(w.id,w,'SELECT count(*) FROM district_sales');
    const exported=JSON.parse(JSON.stringify(store.config()));
    expect(validateDashboardConfig(exported).valid).toBe(true);
    expect(exported.collection).toBe('Finance');
    expect(exported.widgets[0].layout).toEqual(w.layout);
    expect(exported.widgets[0].binding.sqlQuery).toContain('count');
    store.undo();
    expect(store.widgets()[0].binding.sqlQuery).toBeUndefined();
    store.redo();
    expect(store.config()).toEqual(exported);
  });
});
