import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import type { DashboardFilter, DashboardFilterMapping, DashboardFilterOption,
  DashboardOptionSource, DashboardWidget } from 'dashboard-sdk';
import { Subscription } from 'rxjs';
import { platformBase } from '../../backend-status';
import { StudioEditorStore } from '../../state/studio-editor.store';
import { questionId } from '../questions/visualization';
import { DynamicOptions } from './dynamic-options';
import { OptionSelector, type OptionState } from './options';

interface Source { id: string; name: string; kind: string; method?: string; path?: string }
interface Question { id: string; name: string; query: {
  source_id: string; columns: string[]; group_by: string[];
  aggregates: { function: string; column: string | null }[];
} }
interface Target { fields: Record<string,string>; parameters: Record<string,string>; rest: boolean }
type Op = DashboardFilterMapping['op'];
type Bound = 'startDate' | 'endDate' | undefined;
interface Link { widget: DashboardWidget; id: string; cross: boolean; mappings: DashboardFilterMapping[] }

function outputs(question: Question) {
  const q = question.query;
  return [...(q.group_by.length ? q.group_by : q.columns),
    ...q.aggregates.map(a => a.column ? a.function + '_' + a.column : a.function)];
}

@Component({
  selector: 'studio-filters',
  imports: [FormsModule, OptionSelector],
  templateUrl: './filters.component.html',
  styleUrl: './filters.component.css',
})
export class FiltersComponent {
  readonly store = inject(StudioEditorStore);
  readonly done = output<void>();
  private readonly options = inject(DynamicOptions);
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly api = platformBase() + '/api/';
  private previewRequest?: Subscription;
  readonly sources = signal<Source[]>([]);
  readonly questions = signal<Question[]>([]);
  readonly targets = signal<Record<string, Target | null>>({});
  readonly preview = signal<OptionState>({ options: [], message: '' });
  readonly error = signal('');
  readonly operators: Record<Op, string> = {
    eq: 'Equals', ne: 'Not equal', contains: 'Contains', gt: 'Greater than', gte: 'At least',
    lt: 'Less than', lte: 'At most',
  };
  original = '';
  key = '';
  label = '';
  type: DashboardFilter['type'] = 'dropdown';
  required = false;
  value = '';
  start = '';
  end = '';
  mode: 'manual' | DashboardOptionSource['kind'] = 'manual';
  manual: DashboardFilterOption[] = [];
  source?: DashboardOptionSource;
  questionFields: string[] = [];
  links: Link[] = [];

  constructor() {
    this.destroy.onDestroy(() => this.previewRequest?.unsubscribe());
    const failed = () => this.error.set('Cannot load live connections. Manual filters are still available.');
    this.http.get<{sources: Source[]}>(this.api + 'sources').pipe(takeUntilDestroyed()).subscribe({
      next: data => this.sources.set(data.sources), error: failed,
    });
    this.http.get<{questions: Question[]}>(this.api + 'questions').pipe(takeUntilDestroyed()).subscribe({
      next: data => {
        this.questions.set(data.questions);
        this.questionFields = this.availableQuestionFields();
      }, error: failed,
    });
    this.edit();
    for (const id of new Set(this.links.map(l => l.id))) {
      this.http.get<Target>(this.api + 'questions/' + id + '/targets', { timeout: 25000 })
        .pipe(takeUntilDestroyed()).subscribe({
          next: response => this.targets.update(t => ({ ...t, [id]: response })),
          error: () => this.targets.update(t => ({ ...t, [id]: null })),
        });
    }
  }

  edit(filter?: DashboardFilter) {
    this.error.set('');
    this.original = this.key = filter?.key ?? '';
    this.label = filter?.label ?? '';
    this.type = filter?.type ?? 'dropdown';
    this.required = filter?.required ?? false;
    this.value = filter && filter.type !== 'date-range' ? filter.defaultValue ?? '' : '';
    this.start = filter?.type === 'date-range' ? filter.defaultStart ?? '' : '';
    this.end = filter?.type === 'date-range' ? filter.defaultEnd ?? '' : '';
    this.manual = filter?.type === 'dropdown' ? structuredClone(filter.options) : [{ label: '', value: '' }];
    this.mode = filter?.type === 'dropdown' ? filter.optionSource?.kind ?? 'manual' : 'manual';
    this.optionSource(filter?.type === 'dropdown' ? filter.optionSource : undefined);
    this.links = this.store.widgets().flatMap(widget => {
      const id = questionId(widget)?.split('_')[0];
      if (!id) return [];
      const cross = (widget.type === 'bar-chart' || widget.type === 'horizontal-bar-chart') &&
        widget.selection?.filterKey === this.original;
      return [{ widget, id, cross, mappings: structuredClone(widget.filterMappings ?? [])
        .filter(m => m.filterKey === this.original) }];
    });
  }

  changeType(type: DashboardFilter['type']) {
    this.type = type;
    if (type === 'dropdown' && this.mode === 'manual' && !this.manual.length) {
      this.manual.push({ label: '', value: '' });
    }
    this.value = this.start = this.end = '';
    for (const link of this.links) { link.cross = false; link.mappings = []; }
  }

  chooseMode(mode: typeof this.mode) {
    this.mode = mode;
    this.value = '';
    this.optionSource(undefined);
    if (!this.manual.length) this.manual.push({ label: '', value: '' });
  }

  get choices() {
    const usable = this.sources().filter(s => s.method !== 'POST');
    if (this.mode === 'question') return this.questions().filter(q => usable.some(s => s.id === q.query.source_id));
    return usable.filter(s => (this.mode === 'rest') === (s.kind === 'rest'));
  }

  chooseSource(id: string) {
    if (this.mode === 'manual') return;
    const source = this.sources().find(s => s.id === id);
    this.optionSource({ kind: this.mode, id, field: '', ...(source?.path ? { path: source.path } : {}) });
  }

  availableQuestionFields() {
    const item = this.questions().find(q => q.id === this.source?.id);
    return item ? outputs(item) : [];
  }

  optionSource(source?: DashboardOptionSource) {
    this.previewRequest?.unsubscribe();
    this.preview.set({ message: '', options: [] });
    this.source = source;
    this.questionFields = this.availableQuestionFields();
    if (source?.field) this.previewRequest = this.options.load(source, state => this.preview.set(state));
  }

  candidates(link: Link) {
    const target = this.targets()[link.id];
    if (!target) return [];
    const compatible = (type: string) => {
      if (this.type === 'date-range') return type === 'date' || type === 'datetime';
      if (this.type === 'number') return type === 'number';
      if (this.type === 'text') return type === 'text';
      const values = this.mode === 'manual' ? this.manual.map(o => o.value || o.label)
        : this.preview().options.map(o => o.value);
      if (type === 'text') return true;
      if (!values.length || values.some(v => !v.trim())) return false;
      if (type === 'number') return values.every(v => Number.isFinite(Number(v)));
      if (type === 'boolean') return values.every(v => /^(true|false)$/i.test(v));
      return type === 'date' && values.every(v => /^\d{4}-\d{2}-\d{2}$/.test(v));
    };
    return [...Object.entries(target.fields).filter(([, type]) => compatible(type))
      .map(([key]) => ({ id: 'field:' + key, name: (target.rest ? 'Response' : 'Column') + ' / ' + key })),
      ...Object.entries(target.parameters).filter(([, type]) => compatible(type))
        .map(([key]) => ({ id: 'query:' + key, name: 'Query parameter / ' + key }))];
  }

  get bounds(): Bound[] { return this.type === 'date-range' ? ['startDate', 'endDate'] : [undefined]; }

  mapping(link: Link, bound: Bound) { return link.mappings.find(m => m.filterField === bound); }

  selected(link: Link, bound: Bound) {
    const m = this.mapping(link, bound);
    return m ? m.target + ':' + m.field : '';
  }

  connect(link: Link, bound: Bound, key: string) {
    link.mappings = link.mappings.filter(m => m.filterField !== bound);
    link.cross = false;
    if (!key) return;
    const target = key.startsWith('query:') ? 'query' : 'field';
    link.mappings.push({ filterKey: this.key, target, field: key.slice(6),
      op: target === 'query' || !bound ? 'eq' : bound === 'startDate' ? 'gte' : 'lte',
      ...(bound ? { filterField: bound } : {}) });
  }

  ops(link: Link, mapping: DashboardFilterMapping): Op[] {
    if (mapping.target === 'query') return ['eq'];
    const type = this.targets()[link.id]?.fields[mapping.field];
    if (type === 'text') return ['eq', 'ne', 'contains'];
    if (type === 'boolean') return ['eq', 'ne'];
    return ['eq', 'ne', 'gt', 'gte', 'lt', 'lte'];
  }

  canCross(link: Link) {
    const widget = link.widget;
    if (this.type !== 'dropdown' || (widget.type !== 'bar-chart' && widget.type !== 'horizontal-bar-chart')) return false;
    if (widget.selection && widget.selection.filterKey !== this.original) return false;
    const question = this.questions().find(q => q.id === link.id);
    const index = Number(widget.binding.labels.match(/labels(\d+)$/)?.[1]);
    return question && link.mappings.some(m => m.field === outputs(question)[index] && m.op === 'eq');
  }

  save(remove = false) {
    const config = structuredClone(this.store.config());
    const key = this.key.trim();
    const label = this.label.trim();
    const fail = (message: string) => this.error.set(message);
    if (remove && !confirm('Delete this filter and its widget mappings?')) return;
    if (!remove && (!label || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(key) ||
      ['constructor', 'prototype'].includes(key) || config.filters?.some(f => f.key === key && f.key !== this.original))) {
      return fail('Enter a label and a unique key starting with a letter. Use letters, digits, underscores or hyphens.');
    }
    const filters = (config.filters ?? []).filter(f => f.key !== this.original);
    if (!remove) {
      const base = { key, label, required: this.required };
      if (this.type === 'date-range') {
        if (this.start && this.end && this.start > this.end) return fail('Start date must precede end date.');
        filters.push({ ...base, type: this.type, defaultStart: this.start, defaultEnd: this.end });
      } else if (this.type === 'dropdown') {
        const dynamic = this.mode !== 'manual';
        if (dynamic && !this.source?.field) return fail('Select an option field.');
        const options = dynamic ? [] : this.manual.map(o => ({ label: o.label.trim(), value: o.value.trim() || o.label.trim() }));
        if (!dynamic && (!options.length || options.some(o => !o.label) || new Set(options.map(o => o.value)).size !== options.length)) {
          return fail('Provide manual labels and distinct values.');
        }
        if (this.value && !(dynamic ? this.preview().options : options).some(o => o.value === this.value)) {
          return fail('Choose an available default or clear it.');
        }
        filters.push({ ...base, type: this.type, options, defaultValue: this.value,
          ...(dynamic ? { optionSource: this.source } : {}) });
      } else filters.push({ ...base, type: this.type, defaultValue: String(this.value ?? '') });
    }
    config.filters = filters;
    for (const widget of config.widgets) {
      const link = this.links.find(l => l.widget.id === widget.id);
      if (!link) continue;
      const others = (widget.filterMappings ?? []).filter(m => m.filterKey !== this.original);
      const mappings = remove ? others : [...others, ...link.mappings.map(m => ({ ...m, filterKey: key }))];
      if (!remove && this.targets()[link.id] && link.mappings.some(m =>
        !this.candidates(link).some(item => item.id === m.target + ':' + m.field) || !this.ops(link, m).includes(m.op))) {
        return fail('Check incompatible mappings for ' + widget.title + '.');
      }
      const params = mappings.filter(m => m.target === 'query').map(m => m.field);
      if (new Set(params).size !== params.length) return fail('A query parameter can only be mapped once per widget.');
      if (widget.type === 'bar-chart' || widget.type === 'horizontal-bar-chart') {
        if (widget.selection?.filterKey === this.original) delete widget.selection;
        if (!remove && link.cross && this.canCross(link)) widget.selection = { filterKey: key };
      }
      if (JSON.stringify(widget.filterMappings ?? []) === JSON.stringify(mappings)) continue;
      if (mappings.length) widget.filterMappings = mappings;
      else delete widget.filterMappings;
      const prefix = 'q' + link.id + (mappings.length || widget.limit || widget.sortDirection ? '_' + crypto.randomUUID().replaceAll('-', '') : '');
      for (const [prop, path] of Object.entries(widget.binding)) {
        if (typeof path === 'string') Reflect.set(widget.binding, prop, path.replace(/^q[a-f0-9_]+\./, prefix + '.'));
      }
    }
    if (!this.store.configureFilters(config)) return fail('Invalid filter or remaining references. Check mappings and key.');
    this.done.emit();
  }
}
