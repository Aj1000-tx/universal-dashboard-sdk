import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, inject, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, Observable } from 'rxjs';
import { validateDashboardConfig } from 'dashboard-sdk';
import { platformBase } from '../../backend-status';
import { StudioEditorStore, type DashboardRecord } from '../../state/studio-editor.store';

type Summary = Omit<DashboardRecord, 'config'> & { collection?: string; widget_count: number; filter_count: number };

@Component({
  selector: 'studio-library',
  imports: [DatePipe, FormsModule],
  templateUrl: './library.html',
  styleUrl: './library.css',
})
export class DashboardLibrary {
  readonly store = inject(StudioEditorStore);
  readonly opened = output<void>();
  readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('drawer');
  readonly records = signal<Summary[]>([]);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly listError = signal('');
  readonly copied = signal(false);
  async copyLink(id: string) {
    const link = location.origin + '/view/' + id;
    try {
      await navigator.clipboard.writeText(link);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1800);
    } catch { window.prompt('Copy viewer link', link); }
  }
  readonly origin = location.origin;
  private readonly http = inject(HttpClient);
  private readonly base = platformBase() + '/api/dashboards';
  name = '';
  description = '';
  search = '';
  collection = '';

  get collections() {
    return [...new Set(this.records().map(r => r.collection || 'General'))].sort();
  }

  get groups() {
    const groups = new Map<string, Summary[]>();
    for (const row of this.matches) {
      const name = row.collection || 'General';
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name)!.push(row);
    }
    return Array.from(groups, ([name, rows]) => ({name, rows}));
  }

  remove(row: Summary) {
    if (this.busy() || !window.confirm('Delete ' + row.name + ' and its published link? This cannot be undone.')) return;
    this.busy.set(true);
    this.http.delete(this.base + '/' + row.id).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        this.records.update(rows => rows.filter(r => r.id !== row.id));
        if (this.store.activeDashboardId() === row.id) {
          this.store.detachSaved();
          history.replaceState(null, '', '/');
        }
      },
      error: () => this.error.set('Delete failed. Check the dashboard and retry.'),
    });
  }

  constructor() {
    const id = new URLSearchParams(location.search).get('edit');
    if (id && /^[a-f0-9]{32}$/.test(id)) this.open(id);
  }

  show() {
    this.error.set('');
    this.listError.set('');
    this.records.set([]);
    this.search = '';
    this.collection = this.store.config().collection ?? '';
    this.name = this.store.activeDashboardName() || this.store.config().title;
    this.description = this.store.activeDescription() || this.store.config().description || '';
    this.dialog().nativeElement.showModal();
    this.http.get<{ dashboards: Summary[] }>(this.base).subscribe({
      next: data => this.records.set(data.dashboards),
      error: () => this.listError.set('Cannot load dashboards. Check the backend.'),
    });
  }

  get matches() {
    return this.records().filter(r => (r.name + ' ' + (r.description ?? '')).toLowerCase()
      .includes(this.search.trim().toLowerCase()));
  }

  private request(call: Observable<DashboardRecord>, action: 'load' | 'save' | 'publish') {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    call.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: record => {
        if (action === 'publish') {
          if (record.id === this.store.activeDashboardId()) this.store.isPublished.set(record.is_published);
          return;
        }
        if (!validateDashboardConfig(record.config).valid) {
          this.error.set('Invalid saved dashboard. Your canvas was preserved.');
          return;
        }
        if (action === 'load') {
          this.store.loadDashboard(record);
          this.opened.emit();
        } else this.store.markSaved(record);
        this.dialog()?.nativeElement.close();
        if (location.search.includes('edit=')) history.replaceState(null, '', '/');
      },
      error: e => this.error.set(typeof e.error?.detail === 'string' ? e.error.detail : 'Dashboard unavailable. Check the backend.'),
    });
  }

  save(asNew = false) {
    this.store.setCollection(this.collection);
    const id = this.store.activeDashboardId();
    const body = { name: this.name.trim(), description: this.description.trim(), config: this.store.config() };
    if (!validateDashboardConfig(body.config).valid) {
      this.error.set('Fix the dashboard validation errors before saving.');
      return;
    }
    this.request(id && !asNew ? this.http.put<DashboardRecord>(this.base + '/' + id, body)
      : this.http.post<DashboardRecord>(this.base, body), 'save');
  }

  open(id: string, duplicate = false) {
    if (this.store.dirty() && !confirm('Discard unsaved canvas changes?')) return;
    const url = this.base + '/' + id;
    this.request(duplicate ? this.http.post<DashboardRecord>(url + '/duplicate', {})
      : this.http.get<DashboardRecord>(url), 'load');
  }

  publish() {
    this.request(this.http.post<DashboardRecord>(this.base + '/' + this.store.activeDashboardId() + '/publish',
      { published: !this.store.isPublished() }), 'publish');
  }
}
