import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { StudioEditorStore, type DashboardRecord } from '../../state/studio-editor.store';
import { Viewer } from './viewer';

const id = 'a'.repeat(32);
const question = 'b'.repeat(32);
const record: DashboardRecord = {
  id, name: 'Sales', description: 'District totals', updated_at: '2026-12-31T00:00:00Z',
  published_at: null, is_published: true,
  config: { schemaVersion: 1, title: 'Sales', filters: [
    { key: 'district', label: 'District', type: 'dropdown', options: [{ label: 'East', value: 'East' }] },
  ], widgets: [{
    id: 'total', title: 'Total', type: 'statistic-card', binding: { value: 'q' + question + '.scalar0' },
    filterMappings: [{ filterKey: 'district', target: 'field', field: 'district', op: 'eq' }],
  }] },
};

describe('dashboard persistence', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()] });
  });

  it('tracks edits relative to the last save through undo and redo', () => {
    const store = TestBed.inject(StudioEditorStore);
    store.loadDashboard(record);
    store.updateDashboardTitle('New title');
    expect(store.hasUnsavedChanges()).toBe(true);
    store.markSaved({ ...record, config: store.config() });
    expect(store.dirty()).toBe(false);
    store.undo();
    expect(store.dirty()).toBe(true);
    store.redo();
    expect(store.dirty()).toBe(false);
  });

  it('opens an independent private duplicate with empty history', () => {
    const store = TestBed.inject(StudioEditorStore);
    store.loadDashboard(record);
    store.updateDashboardTitle('Draft');
    store.loadDashboard({ ...record, id: 'copy', name: 'Sales (Copy)', is_published: false });
    expect(store.activeDashboardId()).toBe('copy');
    expect(store.activeDashboardName()).toBe('Sales (Copy)');
    expect(store.isPublished()).toBe(false);
    expect(store.canUndo() || store.canRedo() || store.dirty()).toBe(false);
    store.newDashboard();
    expect(store.activeDashboardId()).toBeNull();
  });

  async function published() {
    const harness = await RouterTestingHarness.create();
    const viewer = await harness.navigateByUrl('/view/' + id, Viewer);
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('http://127.0.0.1:8000/api/published/' + id).flush(record);
    harness.detectChanges();
    const run = () => http.expectOne('http://127.0.0.1:8000/api/questions/' + question + '/run');
    return { harness, viewer, run };
  }

  it('shows a reconnect prompt for a missing session', async () => {
    const { harness, run } = await published();
    const request = run();
    expect(request.request.body.confirm_post).toBe(false);
    request.flush({ detail: 'Connection unavailable.' }, { status: 409, statusText: 'Conflict' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Reconnect the source in Data Sources');
  });

  it('refreshes from a viewer dropdown and ignores late results', async () => {
    const { harness, viewer, run } = await published();
    const initial = run();
    const select = harness.routeNativeElement!.querySelector('select')!;
    select.value = 'East';
    select.dispatchEvent(new Event('change'));
    harness.detectChanges();
    const filtered = run();
    expect(filtered.request.body.filters).toEqual([{ column: 'district', op: 'eq', value: 'East' }]);
    const result = (total: number) => ({ columns: [{ name: 'total', type: 'number' }], rows: [{ total }] });
    filtered.flush(result(15940));
    initial.flush(result(63080));
    harness.detectChanges();
    expect(viewer.live.data()['q' + question]).toMatchObject({ scalar0: 15940 });
    expect(harness.routeNativeElement!.querySelector('.studio-toolbar')).toBeNull();
  });
});
