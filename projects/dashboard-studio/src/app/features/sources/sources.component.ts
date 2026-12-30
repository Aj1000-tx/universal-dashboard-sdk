import { JsonPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { platformBase } from '../../backend-status';

type Kind = 'postgresql' | 'mysql' | 'mariadb' | 'rest';
interface Settings {
  name: string;
  kind: Kind;
  timeout: number;
  host?: string;
  port?: number;
  database?: string;
  username?: string;
  url?: string;
  method?: 'GET' | 'POST';
  path?: string;
}
interface Saved extends Settings { id: string; session: boolean }
interface Pair { key: string; value: string }
interface Result {
  sources: Saved[];
  source: Saved;
  schemas: string[];
  tables: string[];
  columns: { name: string; type: string }[];
  rows: Record<string, unknown>[];
  json?: unknown;
}

function defaults(kind: Kind, name = ''): Settings {
  const common = { name, kind, timeout: 5 };
  if (kind === 'rest') return { ...common, url: 'http://127.0.0.1:8011/districts', method: 'GET', path: '' };
  return { ...common, host: '127.0.0.1', port: kind === 'postgresql' ? 55432 : 3306, database: '', username: '' };
}

@Component({
  selector: 'studio-sources',
  imports: [FormsModule, JsonPipe],
  templateUrl: './sources.component.html',
  styleUrl: './sources.component.css',
})
export class SourcesComponent {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly base = platformBase() + '/api/sources';
  readonly busy = signal(false);
  readonly message = signal('');
  readonly failed = signal(false);
  sources: Saved[] = [];
  current?: Saved;
  editing = false;
  form = defaults('postgresql');
  password = '';
  body = '';
  headers: Pair[] = [];
  params: Pair[] = [];
  schemas: string[] = [];
  tables: string[] = [];
  schema = '';
  table = '';
  columns: Result['columns'] = [];
  rows?: Result['rows'];
  paths: string[] = [];
  selected: unknown;
  fields: string[] = [];
  private payload: unknown;

  constructor() {
    this.refresh();
  }

  private request(method: string, path: string, body: unknown, done: (data: Result) => void) {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set('');
    this.failed.set(false);
    this.http.request<Result>(method, this.base + path, { body, timeout: 30000 }).pipe(
      takeUntilDestroyed(this.destroy),
    ).subscribe({
      next: result => {
        this.busy.set(false);
        done(result);
      },
      error: error => {
        this.busy.set(false);
        this.failed.set(true);
        this.message.set(typeof error.error?.detail === 'string' ? error.error.detail :
          'Could not reach the platform. Check the backend and retry.');
      },
    });
  }

  refresh() {
    this.request('GET', '', null, result => {
      this.sources = result.sources;
      if (this.current) this.open(this.sources.find(item => item.id === this.current?.id));
    });
  }

  open(item?: Saved, editing = false) {
    this.current = item;
    this.editing = editing;
    this.password = this.body = this.schema = this.table = '';
    this.params = [];
    this.headers = [];
    this.schemas = [];
    this.tables = [];
    this.columns = [];
    this.rows = undefined;
    this.clearPreview();
    this.failed.set(false);
    this.message.set('');
    if (item) {
      const { id, session, ...settings } = item;
      this.form = settings;
    } else this.form = defaults('postgresql');
  }

  changeKind(kind: Kind) {
    const name = this.form.name;
    this.open(undefined, true);
    this.form = defaults(kind, name);
  }

  private settings() {
    const pairs = (values: Pair[]) => Object.fromEntries(values.filter(pair => pair.key.trim())
      .map(pair => [pair.key.trim(), pair.value]));
    return this.form.kind === 'rest'
      ? { ...this.form, headers: pairs(this.headers), params: pairs(this.params),
          body: this.form.method === 'POST' ? this.body : '' }
      : { ...this.form, password: this.password };
  }

  save() {
    const item = this.current;
    this.request(item ? 'PUT' : 'POST', item ? '/' + item.id : '', this.settings(), result => {
      this.sources = [result.source, ...this.sources.filter(entry => entry.id !== result.source.id)];
      this.open(result.source);
      this.message.set('Connection saved. Private values last until the backend restarts.');
    });
  }

  remove(item: Saved) {
    if (!confirm('Delete the saved connection "' + item.name + '"? External data will remain unchanged.')) return;
    this.request('DELETE', '/' + item.id, null, () => {
      this.sources = this.sources.filter(entry => entry.id !== item.id);
      this.open();
      this.message.set('Connection deleted.');
    });
  }

  run(action: 'test' | 'schemas' | 'tables' | 'columns' | 'preview') {
    const post = this.form.kind === 'rest' && this.form.method === 'POST';
    if (post && !confirm('Send POST now? Continue only for an authorized read-only query endpoint.')) return;
    const path = this.editing ? '/test' : '/' + this.current?.id + '/' + action;
    const body = { confirm_post: post, schema_name: this.schema, table: this.table,
      ...(this.editing ? { source: this.settings() } : {}) };
    this.clearPreview();
    this.rows = undefined;
    if (action === 'schemas') { this.schemas = []; this.schema = ''; }
    if (action === 'schemas' || action === 'tables') { this.tables = []; this.table = ''; }
    if (action !== 'preview') this.columns = [];
    this.request('POST', path, body, data => {
      if (action === 'test') this.message.set('Connection successful.');
      if (data.schemas) this.schemas = data.schemas;
      if (data.tables) this.tables = data.tables;
      if (data.columns) this.columns = data.columns;
      if (data.rows) this.rows = data.rows;
      if ('json' in data) {
        this.payload = data.json;
        this.discover(data.json, '');
        this.selectPath(this.form.path || '');
      }
      if (data.schemas?.length === 0 || data.tables?.length === 0) this.message.set('No accessible items found.');
    });
  }

  clearPreview() {
    this.payload = this.selected = undefined;
    this.paths = [];
    this.fields = [];
  }

  private discover(value: unknown, prefix: string) {
    if (!value || typeof value !== 'object' || this.paths.length >= 200) return;
    for (const [key, child] of Object.entries(value)) {
      if (this.paths.length >= 200) break;
      if (key.includes('.') || !key) continue;
      const path = prefix ? prefix + '.' + key : key;
      this.paths.push(path);
      this.discover(child, path);
      if (Array.isArray(value)) break;
    }
  }

  selectPath(path: string) {
    this.form.path = path;
    let value = this.payload;
    for (const key of path ? path.split('.') : []) {
      if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) {
        value = undefined;
        break;
      }
      value = (value as Record<string, unknown>)[key];
    }
    this.selected = value;
    const rows = Array.isArray(value) ? value : [value];
    this.fields = [...new Set(rows.flatMap(row => row && typeof row === 'object' ? Object.keys(row) : []))];
  }
}
