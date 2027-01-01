import { Details } from '../questions/details';
import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { catchError, of, switchMap } from 'rxjs';
import { DashboardRenderer, dashboardDefaults, validateDashboardConfig } from 'dashboard-sdk';
import { platformBase } from '../../backend-status';
import { StudioEditorStore, type DashboardRecord } from '../../state/studio-editor.store';
import { LiveQuestions } from '../questions/live-questions';
import { labelSnapshot, questionId } from '../questions/visualization';
import { DynamicOptions, withOptions } from '../filters/dynamic-options';

@Component({
  selector: 'published-viewer',
  imports: [Details, DashboardRenderer, DatePipe],
  providers: [StudioEditorStore, LiveQuestions, DynamicOptions],
  styles: `
    :host { display:block; background:#f9fbfc; min-height:100vh; padding:24px; color:#1e293b;box-sizing:border-box }
    main { max-width:1440px; margin:auto }
    header { display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:24px }
    header div { flex:1; min-width:240px; overflow-wrap:anywhere }
    h1{margin:0;font-size:24px;letter-spacing:-.025em;font-weight:600}
    p{margin:6px 0;color:#475569}
    small { color:#64748b;font-size:12px }
    :host ::ng-deep .dashboard-renderer__header{display:none}
    header{border-bottom:1px solid #e8edf3;padding-bottom:20px}
    header a{color:#2563eb;background:#eff6ff;border:0;text-decoration:none;font-weight:600}
    header button:hover,header a:hover{background:#dbeafe}
    button, a { color:#174b8e; background:white; padding:10px 16px; border:1px solid #bccde0; border-radius:7px; cursor:pointer; font:inherit }
    [role=status] { padding:10px; background:#fff6d5 }
  `,
  template: `
    <main>
      @if (record(); as r) {
        <header>
          <div><small title="One layout and shared filters for Metabase snapshots, SQL and REST. No iframe.">Metabase Hybrid &middot; Saved questions in Angular</small><h1>{{ r.name }}</h1><p>{{ r.description }}</p>
            <small>Published {{ r.published_at | date:'medium' }} &middot; Updated {{ r.updated_at | date:'medium' }}</small>
          </div>
          <button id="reset-filters" (click)="reset()">Reset Filters</button>
          <a [href]="'/?edit=' + r.id">Open in Studio</a>
        </header>
        @for (f of config().filters; track f.key) {
          @if (options.states()[f.key]?.message; as message) { <p role="status">{{ f.label }} &middot; {{ message }}</p> }
        }
        @for (w of store.widgets(); track w.id) {
          @if (notice(w); as message) { <p role="status">{{ w.title }} &middot; {{ message }}</p> }
        }
        <studio-details #details /><uds-dashboard-renderer [widgetMessages]="pendingMessages()" [sources]="live.sources()" [measures]="live.measures()" (drill)="details.open($event)" [config]="config()" [data]="live.data()" [filterValues]="store.previewFilterValues()"
          (filterValuesChange)="store.setPreviewFilterValues($event)" />
      } @else { <p role="status">{{ message() }}</p> }
    </main>
  `,
})
export class Viewer {
  readonly live = inject(LiveQuestions);
  readonly store = inject(StudioEditorStore);
  readonly options = inject(DynamicOptions);
  readonly record = signal<DashboardRecord | null>(null);
  readonly message = signal('Loading dashboard...');
  // Retain pending cards in their grid tracks while parallel requests finish.
  readonly pendingMessages = computed(() => {
    const messages: Record<string, string> = {};
    for (const widget of this.store.widgets()) {
      const id = questionId(widget);
      const state = id && this.live.states()[id];
      if (id && (!state || state.loading)) messages[widget.id] = 'Refreshing...';
    }
    return messages;
  });
  readonly config = computed(() => {
    const base = this.store.config();
    return { ...base, filters: withOptions(base.filters ?? [], this.options.states()),
      widgets: base.widgets.filter(w => !this.notice(w)).map(labelSnapshot) };
  });

  notice(widget: Parameters<typeof questionId>[0]) {
    const id = questionId(widget);
    if (!id) return '';
    const state = this.live.states()[id];
    if (state?.post) return 'POST requires confirmation in Studio.';
    return !state || state.loading || state.data ? '' : state.message;
  }

  constructor() {
    const http = inject(HttpClient);
    inject(ActivatedRoute).paramMap.pipe(switchMap(params => {
      this.record.set(null);
      this.store.newDashboard();
      const id = params.get('id') ?? '';
      return /^[a-f0-9]{32}$/.test(id)
        ? http.get<DashboardRecord>(platformBase() + '/api/published/' + id)
          .pipe(catchError(error => {
            this.message.set(error.status === 404 ? 'Published dashboard not found or unpublished' : 'Dashboard unavailable. Check the backend.');
            return of(null);
          })) : of(null);
    }), takeUntilDestroyed()).subscribe(record => {
      if (record && validateDashboardConfig(record.config).valid) {
        this.store.loadDashboard(record);
        this.record.set(record);
      } else if (record || this.message() === 'Loading dashboard...') {
        this.message.set('Published dashboard not found or unpublished');
      }
    });
  }

  reset() { this.store.setPreviewFilterValues(dashboardDefaults(this.store.config().filters ?? [])); }
}
