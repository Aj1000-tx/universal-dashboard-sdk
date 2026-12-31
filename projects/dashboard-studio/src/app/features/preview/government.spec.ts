import { connectedTemplate } from './government';
import { chartMeasures, visualization } from '../questions/visualization';
import { TestBed } from '@angular/core/testing';
import { validateDashboardConfig } from 'dashboard-sdk';
import { StudioEditorStore } from '../../state/studio-editor.store';
import { localRows } from '../questions/details';
import { template, sample, presets } from './government';

it('loads all four valid layouts without persisting records', () => {
  const store = TestBed.inject(StudioEditorStore);
  [7, 5, 5, 0].forEach((size, i) => {
    store.applyImportedConfig(template(i));
    expect(store.widgets()).toHaveLength(size);
    expect(validateDashboardConfig(store.config()).issues).toEqual([]);
    expect(JSON.stringify(store.config())).not.toContain('Health');
  });
});
it('applies and undoes each card preset', () => {
  const store = TestBed.inject(StudioEditorStore);
  store.applyImportedConfig(template(0));
  store.selectWidget('district');
  for (const preset of Object.values(presets)) {
    store.setWidgetStyle(preset);
    expect(store.selectedWidget()?.style).toEqual(preset);
    expect(validateDashboardConfig(store.config()).valid).toBe(true);
    store.undo();
  }
});
it('intersects district selection with the clicked department in the detail drawer', () => {
  const data = { gov: sample({ district: 'North' }) };
  const donut = template(1).widgets[2];
  expect(localRows(donut, data, 'Health')).toHaveLength(6);
  expect(localRows(donut, data, 'Transport')).toEqual([]);
  expect(data.gov.total).toBe(320);
});

it('keeps the category separate and primary measure first on a multi-series question', () => {
  const result = {
    scope: 'database' as const,
    columns: [
      { name: 'region', type: 'text' },
      { name: 'open', type: 'number' },
      { name: 'closed', type: 'number' },
    ],
    rows: [{ region: 'West', open: 7, closed: 11 }],
  };
  const widget = visualization(result, 'draft', 'area-chart', 'Cases', 0, 2, true)!;
  expect(chartMeasures(widget, result)).toEqual([
    { label: 'closed', values: [11] },
    { label: 'open', values: [7] },
  ]);
});

it('renders a district slice in the searchable detail drawer', async () => {
  const { Details } = await import('../questions/details');
  const { LiveQuestions } = await import('../questions/live-questions');
  const { provideHttpClient } = await import('@angular/common/http');
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      {
        provide: LiveQuestions,
        useValue: {
          data: () => ({ gov: sample({ district: 'North' }) }),
          sources: () => ({ department: 'Budget' }),
        },
      },
    ],
  });
  const f = TestBed.createComponent(Details);
  f.detectChanges();
  const dialog = f.nativeElement.querySelector('dialog');
  dialog.showModal = () => {};
  const drawer = f.componentInstance;
  await drawer.open({ widget: template(1).widgets[2], label: 'Health' });
  drawer.search.set('Jan');
  f.detectChanges();
  expect(dialog.querySelectorAll('tbody tr')).toHaveLength(1);
  expect(dialog.querySelector('tbody').textContent).toContain('North');
});

it('binds only complete seeded catalogs and preserves an empty clean grid',()=>{
  for (const index of [0,1,2,3]){
    const ids=Object.fromEntries([...template(index).widgets.map(w=>w.id),'services','audit','cases']
      .map((key,i)=>[key,String(i).padStart(32,'0')]));
    const live=connectedTemplate(index, ids);
    expect(validateDashboardConfig(live).issues).toEqual([]);
    expect(live.widgets.every(w=>Object.values(w.binding).every(v=>String(v).startsWith('q')))).toBe(true);
    expect(connectedTemplate(index,{})).toEqual(template(index));
  }
});
