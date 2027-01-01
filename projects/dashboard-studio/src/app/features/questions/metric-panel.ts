import { HttpClient } from '@angular/common/http';
import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import type { DashboardWidget } from 'dashboard-sdk';
import { platformBase } from '../../backend-status';
import { StudioEditorStore } from '../../state/studio-editor.store';
import { numeric, questionId, types, visualization, type Result, type Visualization } from './visualization';

interface Metric {
  id: string;
  dataset: string;
  schema_name: string;
  source_id: string | null;
  field: string;
  aggregation: string;
  label: string;
}
interface Connection { id:string; name:string; kind:string; session:boolean }
interface Saved { id:string; query:{source_id:string;table:string;schema_name:string;
  group_by:string[]; aggregates:{function:string;column:string|null}[]} }

@Component({
  selector:'studio-metric-panel', imports:[FormsModule], templateUrl:'./metric-panel.html',
  styles:`
    fieldset {border:0;padding:0;min-width:0;display:grid;gap:9px}
    label:not(.toggle){display:grid;gap:4px;color:#475569}
    label,button,table{font-size:13px}
    input,textarea,select{width:100%;min-width:0;box-sizing:border-box}
    textarea{font:13px/1.5 monospace;resize:vertical}
    .actions{display:flex;gap:6px;flex-wrap:wrap}
    .preview{max-height:185px;overflow:auto}
    td,th{padding:5px;text-align:left;white-space:nowrap;border-bottom:1px solid #e8edf3}
    .primary{color:white;background:#2563eb}
    small{color:#64748b}
  `,
})
export class MetricPanel {
  readonly widget = input.required<DashboardWidget>();
  private readonly store = inject(StudioEditorStore);
  private readonly http = inject(HttpClient);
  private readonly base = platformBase() + '/api/';
  readonly busy = signal(false);
  readonly message = signal('');
  sources: Connection[] = [];
  metrics: Metric[] = [];
  source = '';
  schema = 'public';
  dataset = 'district_sales';
  field = 'sales';
  aggregation = 'sum';
  label = '';
  dimension = '';
  sqlMode = false;
  sql = '';
  result?: Result;
  query?: object;
  get chart() {return !['statistic-card','data-table'].includes(this.widget().type);}
  get supported() {return types.some(type => type === this.widget().type);}
  get measure() {return this.result?.columns.findIndex((_,i) => (!this.chart || i>0) && numeric(this.result!,i)) ?? -1;}

  ngOnInit() {
    const w = this.widget();
    this.label = w.title ?? 'Result';
    this.dimension = this.chart ? 'district' : '';
    this.sql = w.binding.sqlQuery ?? '';
    this.sqlMode = !!this.sql;
    this.task(async () => {
      const [connections, library, saved] = await Promise.all([
        firstValueFrom(this.http.get<{sources:Connection[]}>(this.base+'sources')),
        firstValueFrom(this.http.get<{metrics:Metric[]}>(this.base+'metrics')),
        firstValueFrom(this.http.get<{questions:Saved[]}>(this.base+'questions')),
      ]);
      this.sources = connections.sources.filter(s => ['postgresql','mysql','mariadb'].includes(s.kind));
      this.metrics = library.metrics;
      const q = saved.questions.find(r=>r.id===questionId(w)?.split('_')[0])?.query;
      this.source = this.sources.find(s=>s.id===q?.source_id)?.id ??
        this.sources.find(s=>s.session && s.kind==='postgresql')?.id ??
        this.sources.find(s=>s.session)?.id ?? '';
      if(q?.table){
        this.dataset=q.table;
        this.schema=q.schema_name;
        this.dimension=q.group_by[0] ?? this.dimension;
        if(q.aggregates.length){
          this.field=q.aggregates[0].column ?? '*';
          this.aggregation=q.aggregates[0].function;
        }
      }
    });
  }

  async task(work:()=>Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set('');
    try { await work(); }
    catch(e:any) { this.message.set(e.error?.detail || 'Check the connection and try again.'); }
    finally {this.busy.set(false);}
  }

  clear() {this.result=undefined;this.query=undefined;this.message.set('');}
  pick(id:string) {
    const metric=this.metrics.find(m=>m.id===id);
    if (!metric) return;
    this.source=metric.source_id || this.source;
    this.dataset=metric.dataset;
    this.schema=metric.schema_name;
    this.label=metric.label;
    this.field=metric.field;
    this.aggregation=metric.aggregation;
    this.sqlMode=false;
    this.clear();
  }

  saveMetric() {
    this.task(async()=>{
      const body={label:this.label,dataset:this.dataset,schema_name:this.schema,field:this.field,
        aggregation:this.aggregation,source_id:this.source};
      const saved=await firstValueFrom(this.http.post<Metric>(this.base+'metrics',body));
      this.metrics=[...this.metrics,saved];
      this.message.set('Saved '+saved.label+' to the metrics library.');
    });
  }

  preview() {
    this.clear();
    this.task(async()=>{
      const source={source_id:this.source,schema_name:this.schema};
      const query={...source,table:this.dataset,aggregates:[{function:this.aggregation,column:this.field==='*'?null:this.field}],
        group_by:this.dimension.trim()?[this.dimension.trim()]:[],limit:200};
      const data=await firstValueFrom(this.http.post<Result & {query?:object}>(this.base+'questions/'+
        (this.sqlMode?'sql-preview':'run'),this.sqlMode?{...source,sqlQuery:this.sql}:{query}));
      this.result=data;
      this.query=data.query ?? query;
    });
  }

  apply() {
    const result=this.result, w=this.widget(), type=w.type as Visualization;
    if (!result || !this.query) return;
    const make=(id:string)=>visualization(result,id,type,this.label,0,this.measure);
    if(!make('preview')) {
      this.message.set(this.chart?'Return a category followed by a numeric measure.':'Return one numeric value for a KPI.');
      return;
    }
    this.task(async()=>{
      const saved=await firstValueFrom(this.http.post<{id:string}>(this.base+'questions',
        {name:this.label.trim(),query:this.query}));
      if(this.store.selectedWidget()?.id!==w.id || !this.store.bindResult(w.id,make(saved.id)!,this.sqlMode?this.sql.trim():undefined)){
        this.message.set('Saved the question. Select the original widget to apply it.');
      } else this.message.set('Applied to widget. Save the dashboard to keep this change.');
    });
  }
}
