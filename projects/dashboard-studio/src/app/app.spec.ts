import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { DashboardRenderer, type DashboardConfig } from 'dashboard-sdk';
import { vi } from 'vitest';
import { visualization, type Result } from './features/questions/visualization';
import { App } from './app';
import { DEFAULT_PREVIEW_DATA } from './features/preview/default-preview-data';
import { StudioEditorStore } from './state/studio-editor.store';

const VALID_CONFIG: DashboardConfig = {
  schemaVersion: 1,
  title: 'Imported dashboard',
  description: 'From JSON',
  widgets: [
    { id: 'kpi-1', type: 'statistic-card', title: 'Total', binding: { value: 'summary.value' } },
    {
      id: 'bars-1',
      type: 'bar-chart',
      title: 'By region',
      binding: { labels: 'categories.labels', values: 'categories.values' },
    },
  ],
};

describe('Studio App (Checkpoint 3)', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<App>>;
  let app: App;
  let store: StudioEditorStore;
  let downloadSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    // jsdom has no canvas implementation; chart.js degrades gracefully when getContext returns null.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(App);
    app = fixture.componentInstance;
    store = TestBed.inject(StudioEditorStore);
    downloadSpy = vi.spyOn(app as unknown as { downloadJson: (content: string, name: string) => void }, 'downloadJson').mockImplementation(() => {});
    fixture.detectChanges();
  });

  function render(): void {
    fixture.detectChanges();
  }

  it('refreshes independent questions without replacing other data or embedding result rows', () => {
    const http = TestBed.inject(HttpTestingController);
    const api = 'http://127.0.0.1:8000/api/questions/';
    const ids = ['a'.repeat(32), 'b'.repeat(32)];
    const payload = (n: number): Result => ({
      scope: 'database', columns: [{ name: 'value', type: 'number' }], rows: [{ value: n }],
    });
    store.addWidget('statistic-card');
    for (const id of ids) store.addQuestionWidget(visualization(payload(1), id, 'statistic-card', id, 0, 0)!);
    render();
    const url = (i: number) => api + ids[i] + '/run';
    http.expectOne(url(1)).flush(payload(89012));
    http.expectOne(url(0)).flush(payload(34567));
    render();
    expect(app.live.data()).toMatchObject({
      summary: DEFAULT_PREVIEW_DATA['summary'], ['q' + ids[0]]: { scalar0: 34567 }, ['q' + ids[1]]: { scalar0: 89012 },
    });
    const exported = app.exportJson();
    expect(exported).not.toContain('34567');
    app.live.refresh(ids[0]);
    expect(app.live.states()[ids[0]].loading).toBe(true);
    http.expectOne(url(0)).flush({}, { status: 500, statusText: 'offline' });
    expect(app.live.states()[ids[0]].message).toContain('previous');
    expect(app.live.data()['q' + ids[1]]).toMatchObject({ scalar0: 89012 });
    app.importJsonText(exported);
    render();
    http.expectOne(url(0)).flush(payload(10));
    http.expectOne(url(1)).flush(payload(20));
    expect(app.live.data()['q' + ids[0]]).toMatchObject({ scalar0: 10 });
  });

  it('reuses explicitly run POST data and requires confirmation for each refresh', () => {
    const http = TestBed.inject(HttpTestingController);
    const id = 'c'.repeat(32);
    const url = 'http://127.0.0.1:8000/api/questions/' + id + '/run';
    const result: Result = { scope: 'bounded-api', columns: [{ name: 'sales', type: 'number' }], rows: [{ sales: 1 }] };
    const widget = visualization(result, id, 'statistic-card', 'Revenue', 0, 0)!;
    app.live.attach({ widget, result, post: true });
    render();
    http.expectNone(url);
    const confirmation = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    app.live.refresh(id);
    http.expectNone(url);
    app.live.refresh(id);
    const call = http.expectOne(url);
    expect(call.request.body.confirm_post).toBe(true);
    call.flush(result);
    confirmation.mockRestore();
  });

  it('preserves the draft across Data Sources and never exports form secrets', () => {
    const http = TestBed.inject(HttpTestingController);
    const root = fixture.nativeElement as HTMLElement;
    const click = (selector: string) => {
      root.querySelector<HTMLButtonElement>(selector)!.click();
      render();
    };
    store.addWidget('statistic-card');
    const initial = app.exportJson();
    click('#source-toggle');
    http.expectOne('http://127.0.0.1:8000/api/sources').flush({ sources: [] });
    render();
    click('#add-source');
    const password = root.querySelector<HTMLInputElement>('#password')!;
    expect(password.type).toBe('password');
    password.value = 'test-only-placeholder';
    password.dispatchEvent(new Event('input'));
    click('#source-toggle');
    expect(app.exportJson()).toBe(initial);
    expect(root.querySelector('uds-dashboard-renderer')).toBeTruthy();
  });

  it('requires an explicit POST confirmation on each saved API preview', () => {
    const root = fixture.nativeElement as HTMLElement;
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('http://127.0.0.1:8000/api/health').flush({ status: 'ok' });
    app.sourcesOpen.set(true);
    render();
    const api = 'http://127.0.0.1:8000/api/sources';
    http.expectOne(api).flush({ sources: [{ id: 'abc', name: 'Query', kind: 'rest',
      url: 'http://127.0.0.1:8011/query', method: 'POST', session: true }] });
    render();
    root.querySelector<HTMLButtonElement>('.entry')!.click();
    render();
    http.verify();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const preview = root.querySelector<HTMLButtonElement>('#preview')!;
    preview.click();
    http.verify();
    preview.click();
    const request = http.expectOne(api + '/abc/preview');
    expect(request.request.body.confirm_post).toBe(true);
    request.flush({ json: { records: [{ district: 'North' }] } });
    render();
    expect(root.querySelector('pre')?.textContent).toContain('North');
    confirm.mockRestore();
  });

  it('keeps the offline draft while retrying a failed backend check', () => {
    const http = TestBed.inject(HttpTestingController);
    const status = fixture.nativeElement.querySelector('studio-backend-status') as HTMLElement;
    expect(status.textContent).toContain('Checking');
    const url = 'http://127.0.0.1:8000/api/health';
    http.expectOne(url).flush('internal details', { status: 503, statusText: 'Unavailable' });
    render();
    expect(status.textContent).toContain('offline');
    expect(status.textContent).not.toContain('internal details');
    const card = store.addWidget('statistic-card');
    status.querySelector('button')!.click();
    render();
    expect(status.textContent).toContain('Checking');
    http.expectOne(url).flush({ status: 'ok' });
    render();
    expect(status.textContent).toContain('Backend connected');
    expect(store.widgets()).toEqual([card]);
    http.verify();
  });

  it('edits, resets and round-trips widget and grid overrides through the inspector', () => {
    const widget = store.addWidget('statistic-card')!;
    render();
    const root = fixture.nativeElement as HTMLElement;
    const change = (id: string, value: string) => {
      const field = root.querySelector<HTMLInputElement>('#' + id)!;
      field.value = value;
      field.dispatchEvent(new Event('change'));
      render();
    };
    change('dashboard-rowHeight', '80');
    change('dashboard-padding', '14');
    change('dashboard-rowSpacing', '0');
    change('widget-backgroundColor', '#abcdef');
    change('widget-borderWidth', '3');
    change('widget-shadow', 'medium');
    const card = root.querySelector<HTMLElement>('[data-widget-id="' + widget.id + '"]')!;
    expect(card.style.getPropertyValue('--uds-dashboard-surface')).toBe('#abcdef');
    expect(card.style.getPropertyValue('--uds-widget-borderWidth')).toBe('3px');
    const exported = app.exportJson();
    root.querySelector<HTMLButtonElement>('#widget-borderWidth + button')!.click();
    render();
    expect(store.selectedWidget()?.style?.borderWidth).toBeUndefined();
    store.undo();
    expect(store.selectedWidget()?.style?.borderWidth).toBe(3);
    store.redo();
    expect(store.selectedWidget()?.style?.borderWidth).toBeUndefined();
    app.importJsonText(exported, 'visual.json');
    render();
    expect(app.importState().status).toBe('success');
    expect(store.config().layout).toMatchObject({ rowHeight: 80, padding: 14, rowSpacing: 0 });
    expect(store.widgets()[0].style).toEqual({ backgroundColor: '#abcdef', borderWidth: 3, shadow: 'medium' });
  });

  it('wires DashboardRenderer with the current config and static mock data', () => {
    expect(store.widgets().length).toBe(0);

    store.addWidget('statistic-card');
    render();

    const rendererDebug = fixture.debugElement.query(By.directive(DashboardRenderer));
    expect(rendererDebug).toBeTruthy();
    const renderer = rendererDebug.componentInstance as DashboardRenderer;
    expect(renderer.config()).toBe(store.config());
    expect(renderer.data()).toBe(DEFAULT_PREVIEW_DATA);
    expect(renderer.filterValues()).toEqual({});

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Using static mock data');
  });

  it('updates preview and validation diagnostics after edits', () => {
    expect(app.validation().valid).toBe(true);
    expect(app.validation().issues.length).toBe(0);

    // Introduce a validation error in the draft config.
    const broken: DashboardConfig = {
      schemaVersion: 1,
      title: 'Broken',
      widgets: [{ id: 'dup', type: 'statistic-card', title: 'A', binding: { value: 'summary.value' } },
        { id: 'dup', type: 'statistic-card', title: 'B', binding: { value: 'summary.value' } }],
    };
    store.config.set(broken);
    render();

    expect(app.validation().valid).toBe(false);
    expect(app.hasErrors()).toBe(true);
    const codes = app.validation().issues.map((i) => i.code);
    expect(codes).toContain('DUPLICATE_ID');

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('DUPLICATE_ID');
    expect(compiled.textContent).toContain('Errors');
    expect(compiled.textContent).toContain('/widgets/1/id');

    // Clicking an issue navigates to the related widget.
    const duplicateIssue = app.validation().issues.find((i) => i.code === 'DUPLICATE_ID')!;
    app.onIssueSelect(duplicateIssue);
    render();
    expect(store.selectedWidgetId()).toBe('dup');
    expect(app.activePanel()).toBe('inspector');
  });

  it('imports valid JSON and stamps missing schemaVersion', () => {
    const input = { title: 'Imported dashboard', widgets: VALID_CONFIG.widgets };
    app.importJsonText(JSON.stringify(input), 'valid.json');

    expect(app.importState().status).toBe('success');
    expect(store.config().title).toBe('Imported dashboard');
    expect(store.config().schemaVersion).toBe(1);
    expect(store.widgets().length).toBe(2);
    expect(store.selectedWidgetId()).toBe('kpi-1');
    expect(store.dirty()).toBe(true);
    expect(app.validation().valid).toBe(true);
    expect(app.exportJson()).toContain('"schemaVersion": 1');
  });

  it('handles invalid JSON gracefully without changing the draft', () => {
    const before = store.config();
    app.importJsonText('{not json', 'broken.json');

    expect(app.importState().status).toBe('error');
    expect(app.importState().message).toContain('invalid JSON');
    expect(store.config()).toBe(before);
    expect(store.dirty()).toBe(false);
    expect(store.canUndo()).toBe(false);
  });

  it('rejects unsupported schema versions without changing the draft', () => {
    const before = store.config();
    app.importJsonText(JSON.stringify({ ...VALID_CONFIG, schemaVersion: 99 }), 'future.json');

    expect(app.importState().status).toBe('error');
    expect(app.importState().issues.map((i) => i.code)).toContain('UNSUPPORTED_SCHEMA_VERSION');
    expect(store.config()).toBe(before);
  });

  it('diagnoses unknown properties without silently moving or stripping them', () => {
    const before = store.config();
    const input = { ...VALID_CONFIG, mysteryFlag: true };
    app.importJsonText(JSON.stringify(input), 'unknown.json');

    expect(app.importState().status).toBe('error');
    expect(app.importState().issues.map((i) => i.code)).toContain('UNKNOWN_PROPERTY');
    expect(app.importState().message).toContain('diagnose');
    expect(store.config()).toBe(before);
    expect('mysteryFlag' in store.config()).toBe(false);
    expect('extensions' in store.config()).toBe(false);
  });

  it('keeps undo/redo sensible after a successful import', () => {
    store.addWidget('statistic-card');
    const beforeImport = store.config();
    const beforeCanUndo = store.canUndo();

    app.importJsonText(JSON.stringify(VALID_CONFIG), 'valid.json');
    expect(store.config().title).toBe('Imported dashboard');
    expect(store.canUndo()).toBe(true);

    store.undo();
    expect(store.config()).toEqual(beforeImport);
    expect(store.canUndo()).toBe(beforeCanUndo);
    expect(store.canRedo()).toBe(true);

    store.redo();
    expect(store.config().title).toBe('Imported dashboard');
    expect(store.config().schemaVersion).toBe(1);
  });

  it('exports valid JSON with schemaVersion 1 and no preview data', () => {
    app.importJsonText(JSON.stringify(VALID_CONFIG), 'valid.json');
    render();

    const validButton = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.export-actions .studio-btn-secondary');
    expect(validButton?.disabled).toBe(false);

    app.exportValidConfig();
    expect(downloadSpy).toHaveBeenCalledWith(app.exportJson(), 'dashboard-config.json');
    expect(app.exportNotice()?.toLowerCase()).toContain('exported valid json');

    const parsed = JSON.parse(app.exportJson()) as DashboardConfig;
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed).not.toHaveProperty('summary');
    expect(parsed).not.toHaveProperty('districtMap');
    expect(JSON.stringify(parsed)).not.toContain('1284');
  });

  it('blocks valid export when validation errors exist and allows a clearly warned draft download', () => {
    const invalid: unknown = { schemaVersion: 1, title: '', widgets: [] };
    store.config.set(invalid as DashboardConfig);
    render();

    expect(app.hasErrors()).toBe(true);
    const validButton = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.export-actions .studio-btn-secondary');
    expect(validButton?.disabled).toBe(true);

    app.exportValidConfig();
    expect(downloadSpy).not.toHaveBeenCalled();
    expect(app.exportNotice()).toContain('blocked');

    app.exportDraftConfig();
    expect(downloadSpy).toHaveBeenCalledWith(app.exportJson(), 'dashboard-config.draft.json');
    expect(app.exportNotice()).toContain('Draft downloaded with');
    expect(app.exportNotice()).toContain('validation error(s)');
  });

  it('surfaces credential warnings visibly and allows valid export with warnings', () => {
    const withCredentialWarning: DashboardConfig = {
      schemaVersion: 1,
      title: 'Credential warning',
      widgets: [],
      dataSources: [
        {
          id: 'source1',
          request: {
            url: 'https://example.test/data',
            method: 'GET',
            headers: { Authorization: 'Bearer runtime-secret' },
          },
        },
      ],
    };
    store.config.set(withCredentialWarning);
    render();

    expect(app.validation().valid).toBe(true);
    const warnings = app.validation().issues.filter((i) => i.severity === 'warning');
    expect(warnings.map((i) => i.code)).toContain('CREDENTIAL_FIELD_FORBIDDEN');

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('CREDENTIAL_FIELD_FORBIDDEN');
    expect(compiled.textContent).toContain('Warnings');

    app.exportValidConfig();
    expect(downloadSpy).toHaveBeenCalledWith(app.exportJson(), 'dashboard-config.json');
    expect(app.exportNotice()).toContain('warning(s)');
  });

  it('applies visual edits immediately to DashboardRenderer and survives export/import', () => {
    store.setThemeMode('dark');
    store.setThemeColor('primary', '#60a5fa');
    store.updateDashboardLayout({
      columns: 12,
      gap: '1.25rem',
      breakpoints: {
        small: { minWidth: 0, columns: 1 },
        large: { minWidth: 1024, columns: 12 },
      },
    });
    const kpi = store.addWidget('statistic-card')!;
    store.updateWidgetLayout(kpi.id, 'base', { column: 1, row: 1, columnSpan: 6, rowSpan: 2 });
    store.updateWidgetLayout(kpi.id, 'small', { columnSpan: 1 });
    render();

    const rendererDebug = fixture.debugElement.query(By.directive(DashboardRenderer));
    const renderer = rendererDebug.componentInstance as DashboardRenderer;
    expect(renderer.config()).toBe(store.config());
    expect(app.validation().valid).toBe(true);

    const exported = app.exportJson();
    const parsed = JSON.parse(exported);
    expect(parsed.theme).toEqual({ mode: 'dark', colors: { primary: '#60a5fa' } });
    expect(parsed.layout.columns).toBe(12);
    expect(parsed.layout.gap).toBe('1.25rem');
    expect(parsed.widgets[0]).toMatchObject({
      layout: {
        column: 1,
        row: 1,
        columnSpan: 6,
        rowSpan: 2,
        responsive: { small: { columnSpan: 1 } },
      },
    });

    app.importJsonText(exported, 'round-trip.json');
    render();
    expect(app.importState().status).toBe('success');
    expect(store.config()).toEqual(parsed);
    expect(app.validation().valid).toBe(true);
    expect((fixture.debugElement.query(By.directive(DashboardRenderer)).componentInstance as DashboardRenderer).config())
      .toBe(store.config());
  });

  it('wires inspector theme controls and canvas breakpoint selection through the store with undo', () => {
    store.addWidget('statistic-card');
    render();

    const root = fixture.nativeElement as HTMLElement;
    const darkButton = Array.from(root.querySelectorAll<HTMLButtonElement>('.appearance-body .button-row .choice-btn'))
      .find((button) => button.textContent?.trim() === 'Dark')!;
    darkButton.click();
    render();
    expect(store.config().theme?.mode).toBe('dark');
    expect(store.canUndo()).toBe(true);

    const mobileButton = Array.from(root.querySelectorAll<HTMLButtonElement>('.breakpoint-btn'))
      .find((button) => button.textContent?.trim() === 'Mobile')!;
    mobileButton.click();
    render();
    expect(store.previewBreakpoint()).toBe('small');
    expect(root.querySelector<HTMLElement>('.preview-surface')?.style.maxWidth).toBe('375px');

    store.undo();
    render();
    expect(store.config().theme?.mode).toBeUndefined();
    expect(store.previewBreakpoint()).toBe('small');
  });
});
