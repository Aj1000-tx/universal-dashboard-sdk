import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, effect, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import type { DashboardFilterOption, DashboardOptionSource } from 'dashboard-sdk';
import { platformBase } from '../../backend-status';

export interface OptionState { options: DashboardFilterOption[]; message: string }

@Component({
  selector: 'studio-options',
  imports: [FormsModule],
  template: `
    @if (mode() === 'database') {
      <label>Schema<select id="option-schema" [ngModel]="source()?.schema_name || ''" (ngModelChange)="schema($event)">
        <option disabled value="">Choose schema</option>
        @for (item of schemas; track item) { <option [value]="item">{{ item }}</option> }
      </select></label>
      <label>Table<select id="option-table" [ngModel]="source()?.table || ''" (ngModelChange)="table($event)">
        <option disabled value="">Choose table</option>
        @for (item of tables; track item) { <option [value]="item">{{ item }}</option> }
      </select></label>
    }
    @if (mode() === 'rest') {
      <label>Response path<select id="option-path" [ngModel]="source()?.path || ''" (ngModelChange)="path($event)">
        <option value="">Root</option>
        @for (item of paths; track item) { <option [value]="item">{{ item }}</option> }
      </select></label>
    }
    <label>Option field<select id="option-field" [ngModel]="source()?.field || ''" (ngModelChange)="field($event)">
      <option disabled value="">Choose field</option>
      @for (item of fields; track item) { <option [value]="item">{{ item }}</option> }
    </select></label>
    <span role="status">{{ status() }}</span>
  `,
  styles: ` :host { display:flex; flex-wrap:wrap; align-items:end; gap:10px; }
    label { display:grid; gap:5px } select { font:inherit; padding:8px; border:1px solid #b9cbe1; border-radius:6px; } `,
})
export class OptionSelector {
  readonly source = input.required<DashboardOptionSource>();
  readonly questionFields = input<string[]>([]);
  readonly changeSource = output<DashboardOptionSource>();
  readonly status = signal('');
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly base = platformBase();
  private version = 0;
  private payload: unknown;
  private loaded = '';
  schemas: string[] = [];
  tables: string[] = [];
  paths: string[] = [];
  fields: string[] = [];
  mode = () => this.source().kind;

  constructor() {
    effect(() => {
      const src = this.source();
      const fields = this.questionFields();
      const identity = JSON.stringify([src.kind, src.id, src.schema_name, src.table, src.path]);
      if (src.kind !== 'question' && this.loaded === identity) return;
      this.loaded = identity;
      const ticket = ++this.version;
      this.fields = [];
      this.paths = [];
      this.schemas = [];
      this.tables = [];
      this.status.set('');
      if (src.kind === 'question') {
        this.fields = fields;
        return;
      }
      const actions = src.kind === 'rest' ? ['preview'] : ['schemas',
        ...(src.schema_name ? ['tables'] : []), ...(src.table ? ['columns'] : [])];
      let remaining = actions.length;
      this.status.set('Loading fields...');
      for (const action of actions) this.http.post<{schemas: string[]; tables: string[]; columns: {name:string}[]; json: unknown}>(
        this.base + '/api/sources/' + src.id + '/' + action,
        { schema_name: src.schema_name || '', table: src.table || '' }, { timeout: 20000 },
      ).pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: data => {
          if (this.version !== ticket) return;
          if (--remaining === 0 && this.status() === 'Loading fields...') this.status.set('');
          if (action === 'schemas') this.schemas = data.schemas;
          if (action === 'tables') this.tables = data.tables;
          if (action === 'columns') this.fields = data.columns.map(c => c.name);
          if (action === 'preview') {
            this.payload = data.json;
            this.paths = [];
            this.visit(this.payload, '');
            let value = this.payload;
            for (const key of src.path ? src.path.split('.') : []) {
              value = value && typeof value === 'object' && Object.hasOwn(value, key)
                ? (value as Record<string, unknown>)[key] : undefined;
            }
            const rows = Array.isArray(value) ? value : [value];
            this.fields = [...new Set(rows.flatMap(r => r && typeof r === 'object' ?
              Object.keys(r).filter(k => typeof r[k] !== 'object') : []))];
          }
          if ((action === 'preview' || action === 'columns') && !this.fields.length) this.status.set('No scalar fields at this location.');
        },
        error: () => { if (this.version === ticket) this.status.set('Cannot load fields. Check the saved connection.'); },
      });
    });
  }

  private visit(data: unknown, prefix: string) {
    if (!data || typeof data !== 'object') return;
    for (const [key, value] of Object.entries(data)) {
      if (this.paths.length >= 150) break;
      if (!value || typeof value !== 'object' || key.includes('.')) continue;
      const path = prefix ? prefix + '.' + key : key;
      this.paths.push(path);
      this.visit(value, path);
      if (Array.isArray(data)) break;
    }
  }

  schema(schema_name: string) {
    this.tables = this.fields = [];
    this.changeSource.emit({ ...this.source(), schema_name, table: '', field: '' });
  }

  table(table: string) {
    this.fields = [];
    this.changeSource.emit({ ...this.source(), table, field: '' });
  }

  path(path: string) { this.changeSource.emit({ ...this.source(), path, field: '' }); }
  field(field: string) { this.changeSource.emit({ ...this.source(), field }); }
}
