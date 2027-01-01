import { sample } from '../preview/government';
import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { DashboardData, DashboardWidget, DashboardFilterValues, DashboardFilter } from 'dashboard-sdk';
import { platformBase } from '../../backend-status';
import { StudioEditorStore } from '../../state/studio-editor.store';
import { DEFAULT_PREVIEW_DATA } from '../preview/default-preview-data';
import { chartMeasures, questionData, questionId, type Result } from './visualization';

export function runtimeFilters(widget: DashboardWidget, definitions: DashboardFilter[], values: DashboardFilterValues) {
  const filters: { column: string; op: string; value: string }[] = [];
  const parameters: Record<string, string> = Object.create(null);
  for (const link of widget.filterMappings ?? []) {
    const definition = definitions.find(f => f.key === link.filterKey);
    const input = values[link.filterKey];
    const range = input && typeof input === 'object' ? input : null;
    if (range?.startDate && range.endDate && range.startDate > range.endDate) {
      return { error: 'Choose a valid date range.' };
    }
    const value = link.filterField ? range?.[link.filterField] : typeof input === 'string' ? input : null;
    if (!value) {
      if (definition?.required) return { error: 'Required: ' + definition.label };
      continue;
    }
    if (link.target === 'query') {
      if (Object.hasOwn(parameters, link.field)) return { error: 'Duplicate query parameter mapping.' };
      parameters[link.field] = value;
    } else filters.push({ column: link.field, op: link.op, value });
  }
  return { filters, parameters, ...(widget.limit ? {limit:widget.limit}:{}),
    ...(widget.sortDirection ? {sortDirection:widget.sortDirection}:{}) };
}

export interface LiveState { result?: Result; signature?: string; message: string; loading?: boolean; data?: DashboardData; post?: boolean }

@Injectable()
export class LiveQuestions {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly base = platformBase();
  private readonly store = inject(StudioEditorStore);
  readonly states = signal<Record<string, LiveState>>({});
  readonly sources = computed(() => Object.fromEntries(this.store.widgets().map(w => {
    const id = questionId(w), result = id && this.states()[id]?.result;
    const path = String(Object.entries(w.binding).find(([key]) => key !== 'sqlQuery')?.[1] ?? '');
    return [w.id, result ? [...new Set([result.connection, result.dataset, result.question])].filter(Boolean).join(' / ')
      : id ? 'Saved question / ' + (w.title || id) : 'Studio sample / ' + (path.startsWith('gov.') ? 'District services / '+w.title : path)];
  })));
  readonly measures = computed(() => {
    const result: Record<string,{label:string;values:number[]}[]> = {};
    for (const w of this.store.widgets()) {
      const id = questionId(w);
      const data = id && this.states()[id]?.result;
      if (data) result[w.id] = chartMeasures(w,data);
      if ('values' in w.binding && w.binding.values === 'gov.allocation.values') {
        const data = sample(this.store.previewFilterValues());
        result[w.id] = [{label:'Sanctioned',values:data.allocation.values},{label:'Utilized',values:data.department.values}];
      }
    }
    return result;
  });
  private widgetData(widget: DashboardWidget, result: Result) {
    const data = questionData(result);
    if(widget.type==='district-map'){
      const map = DEFAULT_PREVIEW_DATA['districtMap'] as {geoJson:{features:{properties:{id:string;name:string}}[]}};
      data['geoJson']=map.geoJson;
      data['regions']=Object.fromEntries(map.geoJson.features.map(({properties:f})=>{
        const row=result.rows.find(r=>r[result.columns[0].name]===f.name);
        return [f.id,row ? Number(row[result.columns[1].name]):0];
      }));
    }
    return data;
  }
  readonly data = computed(() => {
    const entries = Object.entries(this.states());
    const gov = this.store.widgets().some(w=>Object.values(w.binding).some(path=>String(path).startsWith('gov.')));
    if (!entries.length && !gov) return DEFAULT_PREVIEW_DATA;
    return { ...DEFAULT_PREVIEW_DATA, ...(gov ? {gov:sample(this.store.previewFilterValues())} : {}), ...Object.fromEntries(entries.map(([id, s]) => ['q' + id, s.data ?? {}])) };
  });

  constructor() {
    let revision = 0;
    effect(() => {
      this.store.loadRevision();
      const widgets = this.store.widgets();
      const definitions = this.store.config().filters ?? [];
      const values = this.store.previewFilterValues();
      const active = new Set(widgets.map(questionId).filter((id): id is string => !!id));
      untracked(() => {
        if (revision !== this.store.loadRevision()) {
          revision = this.store.loadRevision();
          this.states.set({});
        }
        const states = this.states();
        if (Object.keys(states).some(id => !active.has(id))) {
          this.states.set(Object.fromEntries(Object.entries(states).filter(([id]) => active.has(id))));
        }
        for (const id of active) {
          const widget = widgets.find(w => questionId(w) === id)!;
          const body = runtimeFilters(widget, definitions, values);
          const signature = JSON.stringify(body);
          if (!states[id] || (states[id].signature !== signature && (widget.filterMappings?.length || widget.limit || widget.sortDirection))) {
            this.refresh(id, true);
          }
        }
      });
    });
  }

  attach({ widget, result, post }: { widget: DashboardWidget; result: Result; post: boolean }): void {
    let id = questionId(widget);
    if(id && this.store.widgets().some(w=>questionId(w)===id)) {
      id=id.split('_')[0]+'_'+crypto.randomUUID().replaceAll('-','');
      widget=structuredClone(widget);
      for(const [key,path] of Object.entries(widget.binding)){
        if(typeof path==='string')Reflect.set(widget.binding,key,path.replace(/^q[a-f0-9_]+\./,'q'+id+'.'));
      }
    }
    // Use the explicitly requested POST result. Opening a dashboard never consents to another POST.
    if (id && (post || this.states()[id])) {
      this.states.update(states => ({ ...states, [id]: {
        signature:JSON.stringify(runtimeFilters(widget,this.store.config().filters??[],this.store.previewFilterValues())),
        result, data: questionData(result), post,
        message: result.scope === 'bounded-api' ? 'Bounded API sample' : result.rows.length + ' database rows',
      } }));
    }
    this.store.addQuestionWidget(widget);
  }

  refresh(id: string, automatic = false): void {
    const current = this.states()[id];
    const widget = this.store.widgets().find(w => questionId(w) === id);
    if (!widget || (current?.loading && !automatic)) return;
    const body = runtimeFilters(widget, this.store.config().filters ?? [], this.store.previewFilterValues());
    const signature = JSON.stringify(body);
    if (body.error || (current?.post && automatic)) {
      this.states.update(s => ({ ...s, [id]: { signature, post: current?.post,
        message: body.error || 'Confirm POST refresh to apply filters.' } }));
      return;
    }
    const post = current?.post ?? false;
    if (post && !confirm('Run this authorized read-only POST now?')) return;
    const previous = current?.signature === signature ? current?.data : undefined;
    const pending = { data: previous, post, signature, message: 'Refreshing...', loading: true };
    this.states.update(s => ({ ...s, [id]: pending }));
    const finish = (state: LiveState) => this.states.update(s =>
      s[id] === pending ? { ...s, [id]: { ...state, signature } } : s);
    this.http.post<Result>(this.base + '/api/questions/' + id.split('_')[0] + '/run',
      { confirm_post: post, ...body }, { timeout: 30000 }).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: result => finish({ result, data: this.widgetData(widget,result), post,
        message: result.rows.length === 0 ? 'No matching records' : result.scope === 'bounded-api' ? 'Bounded API sample' : result.rows.length + ' database rows' }),
      error: error => {
        const detail = error.error?.detail;
        finish({ data: previous, post: post || detail?.startsWith?.('POST requires'),
          message: (previous ? 'Showing previous results. ' : '') +
            (error.status === 409 && !detail?.startsWith?.('POST requires')
              ? 'Reconnect the source in Data Sources, then refresh.'
              : typeof detail === 'string' ? detail : 'Backend unavailable. Retry when connected.') });
      },
    });
  }
}
