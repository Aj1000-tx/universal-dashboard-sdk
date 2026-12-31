import { ResultControls, type Ranking } from './result-controls';
import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { DashboardRenderer, type DashboardConfig, type DashboardData, type DashboardWidget } from 'dashboard-sdk';
import { platformBase } from '../../backend-status';
import { chartMeasures, numeric, questionData, types, visualization, type Result, type Visualization } from './visualization';

interface Source {
  id: string; name: string; kind: string; session: boolean; method?: string; path?: string;
}
interface Field { name: string; type: string }
interface Query {
  source_id: string; schema_name: string; table: string; path: string;
  columns: string[]; group_by: string[];
  aggregates: { function: string; column: string | null }[];
  filters: { column: string; op: string; value: string | null }[];
  sort: { column: string; direction: string }[];
  limit: number;
}
interface Saved { id: string; name: string; query: Query }

function blank(source_id = ''): Query {
  return { source_id, schema_name: '', table: '', path: '', columns: [], group_by: [],
    aggregates: [], filters: [], sort: [], limit: 1000 };
}

@Component({
  selector: 'studio-questions',
  imports: [FormsModule, DashboardRenderer, ResultControls],
  templateUrl: './questions.component.html',
  styleUrl: './questions.component.css',
})
export class QuestionsComponent {
  private readonly http = inject(HttpClient);
  private readonly base = platformBase() + '/api/';
  private readonly destroy = inject(DestroyRef);
  readonly add = output<{ widget: DashboardWidget; result: Result; post: boolean }>();
  readonly busy = signal(false);
  readonly error = signal('');
  readonly types = types;
  readonly operators = [
    ['eq', 'Equals'], ['ne', 'Not equal'], ['gt', 'Greater than'], ['gte', 'At least'],
    ['lt', 'Less than'], ['lte', 'At most'], ['contains', 'Contains'],
    ['is_null', 'Is null'], ['not_null', 'Is not null'],
  ];
  sources: Source[] = [];
  saved: Saved[] = [];
  query = blank();
  schemas: string[] = [];
  tables: string[] = [];
  fields: Field[] = [];
  paths: string[] = [];
  private payload: unknown;
  result?: Result;
  savedId = '';
  title = '';
  type: Visualization = 'data-table';
  label = 0;
  value = 0;
  multi = false;
  measures:Record<string,ReturnType<typeof chartMeasures>> = {};
  preview?: DashboardConfig;
  previewData: DashboardData = {};
  numericIndexes: number[] = [];

  constructor() {
    this.request<{ sources: Source[] }>('sources', null, data => {
      this.sources = data.sources;
      this.request<{ questions: Saved[] }>('questions', null, list => this.saved = list.questions);
    });
  }

  private request<T>(path: string, body: unknown, done: (value: T) => void) {
    this.error.set('');
    this.busy.set(true);
    this.http.request<T>(body ? 'POST' : 'GET', this.base + path, { body, timeout: 30000 })
      .pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: value => { this.busy.set(false); done(value); },
        error: err => {
          this.busy.set(false);
          this.error.set(typeof err.error?.detail === 'string' ? err.error.detail : 'Platform unavailable. Please retry.');
        },
      });
  }

  get source() { return this.sources.find(s => s.id === this.query.source_id); }
  get rest() { return this.source?.kind === 'rest'; }
  get grouped() { return this.query.aggregates.length > 0 || this.query.group_by.length > 0; }
  get outputs() {
    return [...(this.grouped ? this.query.group_by : this.query.columns),
      ...this.query.aggregates.map(a => a.column ? a.function + '_' + a.column : a.function)];
  }

  invalidate() {
    this.result = this.preview = undefined;
    this.savedId = '';
    this.error.set('');
    if (this.query.sort.some(sort => !this.outputs.includes(sort.column))) this.query.sort = [];
  }

  choose(id: string, saved?: Saved) {
    this.invalidate();
    this.explicitSort=false;
    this.query = saved ? structuredClone(saved.query) : blank(id);
    this.savedId = saved?.id ?? '';
    this.title = saved?.name ?? '';
    this.fields = [];
    this.paths = [];
    this.payload = undefined;
    this.schemas = [];
    this.tables = [];
    if (!this.source?.session) return;
    if (this.rest) {
      this.query.path = saved?.query.path ?? this.source.path ?? '';
    } else {
      this.metadata('schemas', () => {
        if (this.query.schema_name) this.metadata('tables', () => {
          if (this.query.table) this.metadata('columns');
        });
      });
    }
  }

  private confirmPost() {
    return this.source?.method !== 'POST' || confirm('Send an authorized read-only POST to retrieve the API sample?');
  }

  metadata(action: 'schemas' | 'tables' | 'columns' | 'preview', after?: () => void) {
    if (!this.confirmPost()) return;
    const q = this.query;
    this.request<{ schemas: string[]; tables: string[]; columns: Field[]; json: unknown }>(
      'sources/' + q.source_id + '/' + action,
      { schema_name: q.schema_name, table: q.table, confirm_post: this.source?.method === 'POST' },
      data => {
        if (action === 'schemas') this.schemas = data.schemas;
        if (action === 'tables') this.tables = data.tables;
        if (action === 'columns') this.fields = data.columns;
        if (action === 'preview') {
          this.payload = data.json;
          this.paths = [];
          this.pathsFor(data.json, '');
          this.readPath();
        }
        after?.();
      });
  }

  private pathsFor(value: unknown, prefix: string) {
    if (!value || typeof value !== 'object' || this.paths.length >= 150) return;
    for (const [key, child] of Object.entries(value)) {
      if (this.paths.length >= 150) break;
      if (!key || key.includes('.') || !child || typeof child !== 'object') continue;
      const next = prefix ? prefix + '.' + key : key;
      this.paths.push(next);
      this.pathsFor(child, next);
      if (Array.isArray(value)) break;
    }
  }

  private readPath() {
    let data = this.payload;
    for (const part of this.query.path ? this.query.path.split('.') : []) {
      data = data && typeof data === 'object' && Object.hasOwn(data, part)
        ? (data as Record<string, unknown>)[part] : undefined;
    }
    const rows = (Array.isArray(data) ? data : [data]).filter(r => r && typeof r === 'object');
    const names = [...new Set(rows.flatMap(row => Object.keys(row)))];
    this.fields = names.map(name => ({ name, type: typeof rows.find(row => row[name] != null)?.[name] }))
      .filter(field => field.type !== 'object');
  }

  dataset(key: 'schema_name' | 'table' | 'path', value: string) {
    this.invalidate();
    this.fields = [];
    this.explicitSort=false;
    const q = blank(this.query.source_id);
    q.schema_name = this.query.schema_name;
    q[key] = value;
    this.query = q;
    if (key === 'path') this.readPath();
    else if (key === 'schema_name') { this.tables = []; this.metadata('tables'); }
    else this.metadata('columns');
  }

  toggle(name: string) {
    const list = this.grouped ? this.query.group_by : this.query.columns;
    const index = list.indexOf(name);
    if (index < 0) list.push(name);
    else list.splice(index, 1);
    this.invalidate();
  }

  aggregate(remove?: number) {
    const q = this.query;
    if (remove === undefined) {
      if (!q.aggregates.length) { q.group_by = q.columns; q.columns = []; }
      q.aggregates.push({ function: 'count', column: null });
    } else {
      q.aggregates.splice(remove, 1);
      if (!q.aggregates.length) { q.columns = q.group_by; q.group_by = []; }
    }
    this.invalidate();
  }

  private explicitSort = false;
  chooseSort(column: string) {
    this.explicitSort = true;
    this.query.sort = column ? [{column,direction:this.query.sort[0]?.direction ?? 'asc'}] : [];
    this.changeRanking({});
  }

  changeRanking(change: Ranking) {
    const q=this.query;
    if(change.limit!==undefined) q.limit=change.limit;
    const rank = change.limit!==undefined && change.limit<=200 && !this.explicitSort &&
      (!q.sort.length || (this.grouped && q.group_by.includes(q.sort[0].column)));
    if('sortDirection' in change || rank) {
      const current=q.sort[0]?.column;
      const column=current && (this.explicitSort || !this.grouped || !q.group_by.includes(current))
        ? current : this.outputs.at(-1);
      const direction=rank?'desc':change.sortDirection;
      q.sort=column && direction ? [{column,direction}] : [];
    }
    const preview=!!this.result && this.source?.method!=='POST';
    this.invalidate();
    if(preview) this.run();
  }

  run() {
    if (!this.confirmPost()) return;
    this.result = this.preview = undefined;
    this.request<Result>('questions/run', { query: this.query, confirm_post: this.source?.method === 'POST' }, data => {
      this.result = data;
      this.numericIndexes = data.columns.map((_, i) => i).filter(i => numeric(data, i));
      this.value = this.numericIndexes.at(-1) ?? -1;
      this.label = data.columns.findIndex((_, i) => i !== this.value);
      this.type = this.value < 0 ? 'data-table' : data.rows.length === 1 ? 'statistic-card' :
        this.label >= 0 ? 'bar-chart' : 'data-table';
      this.title ||= this.query.table || this.source?.name || 'Question';
      this.previewData = { qdraft: questionData(data) };
      this.render();
    });
  }

  render() {
    if (!this.result) return;
    const widget = visualization(this.result, 'draft', this.type, this.title, this.label, this.value, this.multi);
    this.measures = widget ? {preview: chartMeasures(widget,this.result)} : {};
    this.preview = widget ? { title: 'Visualization', widgets: [widget] } : undefined;
  }

  save(add: boolean) {
    const result = this.result;
    if (!result) return;
    const insert = (id: string) => {
      const widget = visualization(result, id, this.type, this.title, this.label, this.value, this.multi);
      if (widget) {
        if(this.query.limit<=200 || this.query.limit===1000) widget.limit=this.query.limit;
        const direction=this.query.sort[0]?.direction;
        if((direction==='asc'||direction==='desc') &&
            !this.query.group_by.includes(this.query.sort[0].column)) widget.sortDirection=direction;
      }
      if (add && widget) this.add.emit({ widget, result, post: this.source?.method === 'POST' });
    };
    if (this.savedId) return insert(this.savedId);
    this.request<Saved>('questions', { name: this.title.trim() || 'Question', query: this.query }, saved => {
      this.savedId = saved.id;
      this.saved.unshift(saved);
      insert(saved.id);
    });
  }
}
