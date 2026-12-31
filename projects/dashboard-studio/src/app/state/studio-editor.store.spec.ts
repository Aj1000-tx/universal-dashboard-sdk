import { TestBed } from '@angular/core/testing';
import { validateDashboardConfig } from 'dashboard-sdk';
import { StudioEditorStore, SUPPORTED_WIDGET_TYPES } from './studio-editor.store';

describe('StudioEditorStore (Checkpoint 2)', () => {
  let store: StudioEditorStore;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = TestBed.inject(StudioEditorStore);
  });

  it('normalizes legacy colors before history and export', () => {
    store.applyImportedConfig({...store.config(), widgets:[{
      id:'bar', type:'bar-chart', title:'Bars', binding:{labels:'l',values:'v'}, barColors:'#123456, #abcdef'
    }]});
    expect(store.updateWidgetColors('bar', {barColors:['#123456','#ff0000','#00ff00']})).toBe(true);
    store.undo();
    expect(store.config().widgets[0]).toMatchObject({barColors:['#123456','#abcdef']});
    store.redo();
    expect(JSON.parse(JSON.stringify(store.config())).widgets[0].barColors).toEqual(['#123456','#ff0000','#00ff00']);
  });

  it('creates a default v1 dashboard config', () => {
    expect(store.config().schemaVersion).toBe(1);
    expect(store.config().title).toBe('Untitled dashboard');
    expect(store.config().widgets).toEqual([]);
    expect(store.selectedWidgetId()).toBeNull();
    expect(store.dirty()).toBe(false);
    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(false);
  });

  it('adds a placed widget and grid defaults in one history entry', () => {
    const source = store.config();
    const placement = { column: 2, row: 2, columnSpan: 1, rowSpan: 2 };
    const edit = { source, target: 'base', item: { type: 'statistic-card' }, placement } as const;
    expect(store.applyCanvasEdit({ ...edit, placement: { ...placement, columnSpan: 12 } })).toBe(false);
    expect(store.canUndo()).toBe(false);
    expect(store.applyCanvasEdit(edit)).toBe(true);
    expect(store.applyCanvasEdit(edit)).toBe(false);
    expect(store.widgets()[0].layout).toEqual(placement);
    const after = store.config();
    store.undo();
    expect(store.config()).toEqual(source);
    expect(store.canUndo()).toBe(false);
    store.redo();
    expect(store.config()).toEqual(after);
    const copy = store.duplicateWidget(store.widgets()[0].id)!;
    expect(copy.layout).toEqual({ columnSpan: 1, rowSpan: 2 });
    expect(store.widgets()[0].layout).toEqual(placement);
  });

  it('commits a resize and displaced neighbors as one history entry', () => {
    const a = store.addWidget('statistic-card')!;
    const b = store.addWidget('bar-chart')!;
    store.updateDashboardLayout({ columns: 12, rowHeight: 66 });
    const source = store.config();
    const placement = { column: 1, row: 1, columnSpan: 6, rowSpan: 3 };
    const pushed = { ...placement, row: 4, rowSpan: 5 };
    expect(store.applyCanvasEdit({ source, item: { id: a.id }, target: 'base', placement,
      neighbors: [{ id: b.id, placement: pushed }] })).toBe(true);
    expect(store.widgets().map(w => w.layout)).toEqual([placement, pushed]);
    store.undo();
    expect(store.config()).toEqual(source);
    store.redo();
    expect(store.widgets().map(w => w.layout)).toEqual([placement, pushed]);
  });

  it('edits only the active placement and preserves styling and sibling overrides', () => {
    const { id } = store.addWidget('statistic-card')!;
    store.setWidgetStyle({ padding: 17 });
    store.updateDashboardLayout({ columns: 8, rowHeight: 100, breakpoints: { small: { minWidth: 0, columns: 2 } } });
    store.updateWidgetLayout(id, 'base', { column: 3 });
    store.updateWidgetLayout(id, 'large', { column: 5 });
    const source = store.config();
    const placement = { column: 1, columnSpan: 2, row: 3, rowSpan: 2 };
    expect(store.applyCanvasEdit({ source, placement, target: 'small', item: { id } })).toBe(true);
    expect(store.widgets()[0]).toMatchObject({
      style: { padding: 17 },
      layout: { column: 3, responsive: { large: { column: 5 }, small: placement } },
    });
    expect(validateDashboardConfig(JSON.parse(JSON.stringify(store.config()))).valid).toBe(true);
    store.undo();
    expect(store.config()).toEqual(source);
  });

  it('adds a widget from the palette and selects it', () => {
    const widget = store.addWidget('statistic-card');
    expect(widget).not.toBeNull();
    expect(store.config().widgets.length).toBe(1);
    expect(store.config().widgets[0].id).toBe(widget!.id);
    expect(store.config().widgets[0].type).toBe('statistic-card');
    expect(store.selectedWidgetId()).toBe(widget!.id);
    expect(store.selectedWidget()?.id).toBe(widget!.id);
    expect(store.dirty()).toBe(true);
  });

  it('creates type-correct default configs for supported widget types', () => {
    for (const type of SUPPORTED_WIDGET_TYPES) {
      const local = TestBed.inject(StudioEditorStore);
      // fresh store per type by resetting
      local.newDashboard();
      const widget = local.addWidget(type);
      expect(widget, type).not.toBeNull();
      expect(widget!.type).toBe(type);
      expect(widget!.id.trim().length).toBeGreaterThan(0);
      if (widget!.type === 'statistic-card') expect(widget!.binding.value).toBeTruthy();
      if (widget!.type === 'bar-chart') expect(widget!.binding.labels).toBeTruthy();
      if (widget!.type === 'line-chart') expect(widget!.binding.values).toBeTruthy();
      if (widget!.type === 'data-table') expect(widget!.columns.length).toBeGreaterThan(0);
      if (widget!.type === 'district-map') expect(widget!.binding.geoJson).toBeTruthy();
    }
  });

  it('selects, removes, duplicates and reorders widgets', () => {
    const a = store.addWidget('statistic-card')!;
    const b = store.addWidget('bar-chart')!;
    const c = store.addWidget('line-chart')!;

    store.selectWidget(a.id);
    expect(store.selectedWidgetId()).toBe(a.id);

    store.moveWidgetDown(a.id);
    expect(store.config().widgets.map((w) => w.id)).toEqual([b.id, a.id, c.id]);
    store.moveWidgetUp(a.id);
    expect(store.config().widgets.map((w) => w.id)).toEqual([a.id, b.id, c.id]);

    store.selectWidget(b.id);
    const copy = store.duplicateWidget(b.id);
    expect(copy).not.toBeNull();
    expect(copy!.id).not.toBe(b.id);
    expect(store.config().widgets.map((w) => w.id)).toEqual([a.id, b.id, copy!.id, c.id]);
    expect(store.selectedWidgetId()).toBe(copy!.id);

    store.removeWidget(b.id);
    expect(store.config().widgets.some((w) => w.id === b.id)).toBe(false);
    expect(store.selectedWidgetId()).toBe(copy!.id);
  });

  it('keeps IDs unique when adding/duplicating/updating', () => {
    const a = store.addWidget('statistic-card')!;
    const b = store.addWidget('statistic-card')!;
    expect(a.id).not.toBe(b.id);

    const dup = store.duplicateWidget(a.id)!;
    const ids = store.config().widgets.map((w) => w.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(dup.id).not.toBe(a.id);

    // attempt to set duplicate id is rejected (no-op)
    store.selectWidget(dup.id);
    const before = store.config();
    const changed = store.updateSelectedWidget({ id: a.id });
    expect(changed).toBe(false);
    expect(store.config()).toBe(before);
    expect(store.config().widgets.find((w) => w.id === a.id)).toBeTruthy();

    // valid id change works
    store.selectWidget(a.id);
    expect(store.updateSelectedWidget({ id: 'renamed-id' })).toBe(true);
    expect(store.selectedWidgetId()).toBe('renamed-id');
    expect(store.config().widgets.some((w) => w.id === 'renamed-id')).toBe(true);
  });

  it('updates selected widget properties and ignores no-op updates', () => {
    const w = store.addWidget('statistic-card')!;
    const before = store.config();
    store.updateSelectedWidget({ title: w.title }); // no-op
    expect(store.config()).toBe(before);
    expect(store.canUndo()).toBe(true); // only add

    store.updateSelectedWidget({ title: 'Total licenses' });
    expect(store.selectedWidget()?.title).toBe('Total licenses');
    store.updateSelectedWidget({ visible: false });
    expect(store.selectedWidget()?.visible).toBe(false);
  });

  it('supports undo/redo and restores selection sensibly', () => {
    const a = store.addWidget('statistic-card')!;
    store.updateSelectedWidget({ title: 'After' });
    expect(store.selectedWidget()?.title).toBe('After');

    store.undo();
    expect(store.selectedWidget()?.title).toBe(a.title);
    expect(store.selectedWidgetId()).toBe(a.id);
    expect(store.canRedo()).toBe(true);

    store.redo();
    expect(store.selectedWidget()?.title).toBe('After');
    expect(store.selectedWidgetId()).toBe(a.id);

    // undo add removes widget and clears selection
    store.undo();
    store.undo();
    expect(store.config().widgets.length).toBe(0);
    expect(store.selectedWidgetId()).toBeNull();
  });

  it('clears redo history after a new edit and bounds history to 50', () => {
    store.addWidget('statistic-card')!;
    store.updateSelectedWidget({ title: 'V1' });
    store.undo();
    expect(store.canRedo()).toBe(true);
    store.updateSelectedWidget({ title: 'V2-branch' });
    expect(store.canRedo()).toBe(false);

    const local = TestBed.inject(StudioEditorStore);
    local.newDashboard();
    for (let i = 0; i < 60; i++) {
      local.addWidget('statistic-card');
    }
    // bounded: only 50 undos possible
    let undoCount = 0;
    while (local.canUndo()) {
      local.undo();
      undoCount++;
      if (undoCount > 60) break;
    }
    expect(undoCount).toBe(50);
    expect(local.config().widgets.length).toBe(10); // 60 adds, 50 undone
  });

  it('does not create history entries for invalid/no-op operations', () => {
    store.addWidget('statistic-card')!;
    const historyBefore = store.canUndo();
    expect(historyBefore).toBe(true);
    const snapshot = store.config();

    store.removeWidget('missing');
    store.moveWidgetUp('missing');
    store.duplicateWidget('missing');
    store.selectWidget('missing'); // selection-only, no config change
    store.updateSelectedWidget({ id: '   ' }); // invalid

    // only selection change is allowed but config/history unchanged; undo still goes to before-add
    expect(store.config().widgets.length).toBe(1);
    store.undo();
    expect(store.config().widgets.length).toBe(0);
  });
});

describe('StudioEditorStore visual edits (Checkpoint 3B-1)', () => {
  let store: StudioEditorStore;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = TestBed.inject(StudioEditorStore);
  });

  it('edits theme mode and all seven color tokens with undo/redo', () => {
    expect(store.setThemeMode('dark')).toBe(true);
    expect(store.config().theme?.mode).toBe('dark');
    expect(store.setThemeMode('dark')).toBe(false);

    const tokens = {
      background: '#0f172a',
      surface: '#1e293b',
      text: '#f8fafc',
      mutedText: '#cbd5e1',
      border: '#334155',
      primary: '#60a5fa',
      error: '#fca5a5',
    } as const;
    for (const [key, value] of Object.entries(tokens) as [keyof typeof tokens, string][]) {
      expect(store.setThemeColor(key, value)).toBe(true);
      expect(store.config().theme?.colors?.[key]).toBe(value);
    }
    expect(validateDashboardConfig(store.config()).valid).toBe(true);

    store.undo();
    expect(store.config().theme?.colors?.error).toBeUndefined();
    store.redo();
    expect(store.config().theme?.colors?.error).toBe('#fca5a5');

    expect(store.resetThemeColors()).toBe(true);
    expect(store.config().theme?.colors).toBeUndefined();
    expect(store.config().theme?.mode).toBe('dark');

    expect(store.setThemeColor('primary', null)).toBe(false);
    expect(store.setThemeColor('primary', '  ')).toBe(false);
    expect(store.setThemeColor('primary', ' #123abc ')).toBe(true);
    expect(store.config().theme?.colors?.primary).toBe('#123abc');
    expect(store.setThemeColor('primary', null)).toBe(true);
    expect(store.config().theme?.colors?.primary).toBeUndefined();
  });

  it('edits dashboard layout columns, gap, and breakpoints', () => {
    expect(store.updateDashboardLayout({ columns: 12, gap: '1.5rem' })).toBe(true);
    expect(store.config().layout).toEqual({ columns: 12, gap: '1.5rem' });
    expect(store.updateDashboardLayout({ columns: 12, gap: '1.5rem' })).toBe(false);
    expect(store.updateDashboardLayout({ columns: 0 })).toBe(false);
    expect(store.updateDashboardLayout({ gap: '   ' })).toBe(false);

    expect(store.updateDashboardLayout({
      breakpoints: {
        small: { minWidth: 0, columns: 1 },
        medium: { minWidth: 600, columns: 6 },
        large: { minWidth: 1024, columns: 12 },
      },
    })).toBe(true);
    expect(store.config().layout?.breakpoints?.medium).toEqual({ minWidth: 600, columns: 6 });
    expect(validateDashboardConfig(store.config()).valid).toBe(true);

    expect(store.updateDashboardLayout({ breakpoints: { medium: null }, columns: null, gap: null })).toBe(true);
    expect(store.config().layout?.breakpoints?.medium).toBeUndefined();
    expect(store.config().layout?.columns).toBeUndefined();
    expect(store.config().layout?.gap).toBeUndefined();

    store.undo();
    expect(store.config().layout?.columns).toBe(12);
    expect(store.config().layout?.breakpoints?.medium?.columns).toBe(6);
  });

  it('edits widget base placement and responsive overrides', () => {
    const widget = store.addWidget('bar-chart')!;
    expect(store.updateWidgetLayout(widget.id, 'base', { column: 2, row: 1, columnSpan: 4, rowSpan: 2 })).toBe(true);
    expect(store.config().widgets[0].layout).toEqual({ column: 2, row: 1, columnSpan: 4, rowSpan: 2 });
    expect(store.updateWidgetLayout(widget.id, 'base', { columnSpan: 4 })).toBe(false);
    expect(store.updateWidgetLayout(widget.id, 'base', { columnSpan: 0 })).toBe(false);

    expect(store.updateWidgetLayout(widget.id, 'small', { column: 1, columnSpan: 1 })).toBe(true);
    expect(store.config().widgets[0].layout?.responsive?.small).toEqual({ column: 1, columnSpan: 1 });
    expect(store.updateWidgetLayout(widget.id, 'small', { row: null })).toBe(false);
    expect(store.updateWidgetLayout(widget.id, 'small', { column: null })).toBe(true);
    expect(store.config().widgets[0].layout?.responsive?.small).toEqual({ columnSpan: 1 });
    expect(validateDashboardConfig(store.config()).valid).toBe(true);

    expect(store.updateWidgetLayout(widget.id, 'small', null)).toBe(true);
    expect(store.config().widgets[0].layout?.responsive).toBeUndefined();
    store.undo();
    expect(store.config().widgets[0].layout?.responsive?.small?.columnSpan).toBe(1);

    expect(store.updateWidgetLayout(widget.id, 'base', null)).toBe(true);
    expect(store.config().widgets[0].layout).toEqual({ responsive: { small: { columnSpan: 1 } } });
  });

  it('edits only SDK-supported color properties for each widget type', () => {
    const bar = store.addWidget('bar-chart')!;
    expect(store.updateWidgetColors(bar.id, { lineColor: '#111111' })).toBe(false);
    expect(store.updateWidgetColors(bar.id, { barColors: ['#aaaaaa', '#bbbbbb'] })).toBe(true);
    expect(store.config().widgets[0]).toMatchObject({ barColors: ['#aaaaaa', '#bbbbbb'] });
    expect(store.updateWidgetColors(bar.id, { barColors: '#cccccc' })).toBe(true);
    expect(store.config().widgets[0]).toMatchObject({ barColors: '#cccccc' });
    expect(store.updateWidgetColors(bar.id, { barColors: [] })).toBe(false);

    const area = store.addWidget('area-chart')!;
    expect(store.updateWidgetColors(area.id, { lineColor: '#123456', fillColor: 'rgba(18, 52, 86, 0.2)' })).toBe(true);
    expect(store.config().widgets[1]).toMatchObject({
      lineColor: '#123456',
      fillColor: 'rgba(18, 52, 86, 0.2)',
    });

    const pie = store.addWidget('pie-chart')!;
    expect(store.updateWidgetColors(pie.id, { sliceColors: ['#1', '#2'] })).toBe(true);
    expect(store.config().widgets[2]).toMatchObject({ sliceColors: ['#1', '#2'] });

    const heatmap = store.addWidget('heatmap')!;
    expect(store.updateWidgetColors(heatmap.id, { colors: ['#000000', '#ffffff'] })).toBe(true);
    expect(store.config().widgets[3]).toMatchObject({ colors: ['#000000', '#ffffff'] });

    const district = store.addWidget('district-map')!;
    expect(store.updateWidgetColors(district.id, { colors: ['#111111'], noDataColor: '#eeeeee' })).toBe(true);
    expect(store.config().widgets[4]).toMatchObject({ colors: ['#111111'], noDataColor: '#eeeeee' });
    expect(store.updateWidgetColors(district.id, { noDataColor: null })).toBe(true);
    expect('noDataColor' in store.config().widgets[4]).toBe(false);
    expect(validateDashboardConfig(store.config()).valid).toBe(true);

    store.undo();
    expect(store.config().widgets[4]).toMatchObject({ noDataColor: '#eeeeee' });
  });

  it('tracks preview breakpoint as Studio-only UI state outside DashboardConfig and history', () => {
    const configBefore = store.config();
    expect(store.previewBreakpoint()).toBe('auto');
    store.setPreviewBreakpoint('small');
    expect(store.previewBreakpoint()).toBe('small');
    expect(store.config()).toBe(configBefore);
    expect(store.canUndo()).toBe(false);
    expect(store.dirty()).toBe(false);
  });
});

it('ranks one saved question without changing a sibling, and preserves layout through selection',()=>{
  const store=TestBed.inject(StudioEditorStore);
  const prefix='q'+'a'.repeat(32);
  const layout={column:1,row:1,rowSpan:3,columnSpan:4};
  store.applyImportedConfig({title:'Rank',widgets:['one','two'].map(id=>({id,title:id,type:'bar-chart',
    binding:{labels:prefix+'.labels0',values:prefix+'.values1'},layout}))});
  const before=JSON.stringify(store.config());
  store.selectWidget('two');
  store.selectWidget('one');
  expect(JSON.stringify(store.config())).toBe(before);
  expect(store.setRanking({limit:5,sortDirection:'desc'})).toBe(true);
  expect(store.widgets()[1].limit).toBeUndefined();
  expect(store.widgets()[0].binding).not.toEqual(store.widgets()[1].binding);
  expect(store.selectedWidget()?.layout).toEqual(layout);
  expect(validateDashboardConfig(JSON.parse(JSON.stringify(store.config()))).valid).toBe(true);
  expect(store.setRanking({limit:201})).toBe(false);
  store.undo();
  expect(JSON.stringify(store.config())).toBe(before);
});
