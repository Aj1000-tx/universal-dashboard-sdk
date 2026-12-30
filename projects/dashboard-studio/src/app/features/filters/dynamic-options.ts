import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import type { DashboardFilter, DashboardOptionSource } from 'dashboard-sdk';
import { platformBase } from '../../backend-status';
import { StudioEditorStore } from '../../state/studio-editor.store';
import type { OptionState } from './options';

@Injectable()
export class DynamicOptions {
  private readonly store = inject(StudioEditorStore);
  private readonly url = platformBase() + '/api/questions/options';
  private readonly http = inject(HttpClient);
  readonly states = signal<Record<string, OptionState>>({});
  private readonly revision = signal(0);
  private readonly sources = computed(() => (this.store.config().filters ?? []).flatMap(f =>
    f.type === 'dropdown' && f.optionSource ? [{ key: f.key, source: f.optionSource }] : []),
    { equal: (a,b) => JSON.stringify(a) === JSON.stringify(b) });

  constructor() {
    effect(cleanup => {
      const subscriptions = new Subscription();
      this.revision();
      this.store.loadRevision();
      this.states.set({});
      for (const { key, source } of this.sources()) {
        subscriptions.add(this.load(source, result => this.states.update(s => ({ ...s, [key]: result }))));
      }
      cleanup(() => subscriptions.unsubscribe());
    });
  }

  reload() { this.revision.update(n => n + 1); }

  load(source: DashboardOptionSource, update: (value: OptionState) => void) {
    update({ options: [], message: 'Loading options...' });
    return this.http.post<{ options: string[] }>(this.url, source, { timeout: 30000 }).subscribe({
      next: result => update({
        options: result.options.map(value => ({ label: value, value })),
        message: result.options.length ? '' : 'No options found.',
      }),
      error: () => update({ options: [], message: 'Options unavailable. Check the source and retry.' }),
    });
  }
}

export function withOptions(filters: DashboardFilter[], states: Record<string, OptionState>) {
  return filters.map(filter => filter.type === 'dropdown' && filter.optionSource ?
    { ...filter, options: states[filter.key]?.options ?? [] } : filter);
}
