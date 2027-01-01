import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import type { DashboardWidget, DashboardData } from 'dashboard-sdk';
import { LiveQuestions, runtimeFilters } from './live-questions';
import { questionId, type Result } from './visualization';
import { StudioEditorStore } from '../../state/studio-editor.store';
import { platformBase } from '../../backend-status';

type Row = Record<string, unknown>;
export function localRows(w: DashboardWidget, data: DashboardData, label?: string): Row[] {
  const path = String(Object.entries(w.binding).find(([key]) => key !== 'sqlQuery')?.[1] ?? '');
  const read = (key: string) =>
    key
      .split('.')
      .reduce(
        (obj: unknown, k) =>
          obj && typeof obj === 'object' && Object.hasOwn(obj, k) ? (obj as Row)[k] : undefined,
        data,
      );
  if (path.startsWith('gov.')) {
    const field =
      w.type === 'district-map'
        ? 'region'
        : /allocation|department/.test(path)
          ? 'department'
          : /month|backlog/.test(path)
            ? 'month'
            : 'district';
    return (read('gov.rows') as Row[]).filter((row) => label === undefined || row[field] === label);
  }
  const value = read(path);
  if ('labels' in w.binding && 'values' in w.binding && Array.isArray(value)) {
    const v = read(w.binding.values) as number[];
    return value
      .map((category, i) => ({ category, value: v[i] }))
      .filter((row) => label === undefined || row.category === label);
  }
  if (w.type === 'district-map') {
    const scores = read(w.binding.values) as Row;
    return (value as { features: { properties: Row }[] }).features
      .map((f) => ({
        district: f.properties[w.districtNameProperty ?? 'name'],
        value: scores[String(f.properties[w.districtIdProperty ?? 'id'])],
      }))
      .filter((row) => !label || row.district === label);
  }
  if (typeof value === 'number') return [{ metric: w.title, value }];
  return Array.isArray(value) && value.every((r) => r && typeof r === 'object') ? value : [];
}
@Component({
  selector: 'studio-details',
  styles: `
    dialog {
      margin: 0 0 0 auto;
      height: 100%;
      max-height: 100%;
      width: min(680px, 94vw);
      padding: 26px;
      border: 0;
      color: #0f294a;
      box-sizing: border-box;
    }
    dialog.wide {
      width: 100%;
      max-width: 100%;
    }
    dialog::backdrop {
      background: #0f294a55;
    }
    dl {
      display: grid;
      grid-template-columns: 1fr 2fr;
      background: #f1f5f9;
      padding: 14px;
      gap: 10px;
      overflow-wrap: anywhere;
    }
    dt {
      font-weight: bold;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 14px;
      font-variant-numeric: tabular-nums;
    }
    td,
    th {
      text-align: left;
      padding: 10px;
      border-bottom: 1px solid #cbd5e1;
    }
    button,
    input {
      padding: 9px;
      border: 1px solid #cbd5e1;
      background: white;
      color: #1e3a8a;
      border-radius: 6px;
      margin: 3px;
      cursor: pointer;
    }
    th {
      position: sticky;
      top: 0;
      background: #f1f5f9;
    }
    small {
      color: #475569;
    }
  `,
  template: `<dialog #panel [class.wide]="wide()" aria-label="Record details">
    <button style="float:right" (click)="panel.close()">Close</button>
    <small>{{ source() }}</small>
    <h2>{{ title() }}</h2>
    <input
      type="search"
      placeholder="Search records"
      [value]="search()"
      (input)="position.set(0); search.set($any($event.target).value)"
    />
    <button (click)="csv()" [disabled]="!filtered().length">Export CSV</button>
    <button [disabled]="!filtered().length" (click)="position.set(0); wide.set(!wide())">
      {{ wide() ? 'Back to drawer' : 'Open detail view' }}
    </button>
    <p role="status">{{ message() || filtered().length + ' records' }}</p>
    @if (wide()) {
      @if (filtered()[position()]; as row) {
        <h3>Record {{ position() + 1 }} of {{ filtered().length }}</h3>
        <button (click)="position.set(position() - 1)" [disabled]="position() === 0">Previous</button>
        <button (click)="position.set(position() + 1)" [disabled]="position() + 1 >= filtered().length">
          Next
        </button>
        <dl>
          @for (k of keys(); track k) {
            <dt>{{ k }}</dt>
            <dd>{{ row[k] }}</dd>
          }
        </dl>
      }
    }
    <table>
      <thead>
        <tr>
          @for (k of keys(); track k) {
            <th>
              <button (click)="sort(k)">
                {{ k }} {{ key() === k ? (direction() > 0 ? ' +' : ' -') : '' }}
              </button>
            </th>
          }
        </tr>
      </thead>
      <tbody>
        @for (row of filtered(); track $index) {
          <tr>
            @for (k of keys(); track k) {
              <td>{{ row[k] }}</td>
            }
          </tr>
        }
      </tbody>
    </table>
  </dialog>`,
})
export class Details {
  private panel = viewChild.required<ElementRef<HTMLDialogElement>>('panel');
  private live = inject(LiveQuestions);
  private store = inject(StudioEditorStore);
  private http = inject(HttpClient);
  private base = platformBase();
  private request = 0;
  rows = signal<Row[]>([]);
  wide = signal(false);
  position = signal(0);
  source = signal('');
  title = signal('');
  message = signal('');
  search = signal('');
  key = signal('');
  direction = signal(1);
  keys = computed(() => Object.keys(this.rows()[0] ?? {}));
  filtered = computed(() => {
    const rows = this.rows().filter((row) =>
      Object.values(row).some((v) => String(v).toLowerCase().includes(this.search().trim().toLowerCase())),
    );
    const k = this.key();
    return k
      ? rows.sort(
          (a, b) =>
            this.direction() *
            (typeof a[k] === 'number' && typeof b[k] === 'number'
              ? Number(a[k]) - Number(b[k])
              : String(a[k]).localeCompare(String(b[k]), undefined, { numeric: true })),
        )
      : rows;
  });
  sort(k: string) {
    this.direction.set(this.key() === k ? -this.direction() : 1);
    this.key.set(k);
  }
  async open({ widget: w, label }: { widget: DashboardWidget; label?: string }) {
    const token = ++this.request;
    this.search.set('');
    this.key.set('');
    this.wide.set(false);
    this.rows.set([]);
    this.source.set(this.live.sources()[w.id]);
    this.title.set([w.title, label].filter(Boolean).join(' / '));
    this.message.set('Loading records...');
    this.panel().nativeElement.showModal();
    try {
      const id = questionId(w);
      if (!id) {
        this.rows.set(localRows(w, this.live.data(), label));
        this.message.set('');
        return;
      }
      const state = this.live.states()[id];
      const body = runtimeFilters(w, this.store.config().filters ?? [], this.store.previewFilterValues());
      if (!state?.result || state.post || !('filters' in body)) throw Error();
      if(label !== undefined && w.type==='district-map'){
        body.filters.push({column:'region',op:'eq',value:label});
      }
      if (label !== undefined && 'labels' in w.binding) {
        const col = state.result.columns[Number(w.binding.labels.split('labels').pop())]?.name;
        if (!col) throw Error();
        body.filters.push({ column: col, op: 'eq', value: label });
      }
      const result = await firstValueFrom(
        this.http.post<Result>(this.base + '/api/questions/' + id.split('_')[0] + '/details', body, {
          timeout: 30000,
        }),
      );
      if (token !== this.request) return;
      this.rows.set(result.rows);
      this.message.set('');
      this.source.update((s) => s + ' / up to 200 rows within query limits');
    } catch {
      if (token === this.request)
        this.message.set(
          'No accessible detail records. Check the connection and question fields. POST requests are never replayed.',
        );
    }
  }
  csv() {
    const quote = (v: unknown) => {
      const s = String(v ?? '');
      return '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
    };
    const lines = [this.keys(), ...this.filtered().map((row) => this.keys().map((k) => row[k]))];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([lines.map((row) => row.map(quote).join(',')).join('\r\n')], {
        type: 'text/csv;charset=utf-8',
      }),
    );
    a.download = 'records.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
}
