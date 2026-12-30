import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { DashboardData, DashboardWidget } from 'dashboard-sdk';
import { platformBase } from '../../backend-status';
import { StudioEditorStore } from '../../state/studio-editor.store';
import { DEFAULT_PREVIEW_DATA } from '../preview/default-preview-data';
import { questionData, questionId, type Result } from './visualization';

export interface LiveState { message: string; loading?: boolean; data?: DashboardData; post?: boolean }

@Injectable()
export class LiveQuestions {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly base = platformBase();
  private readonly store = inject(StudioEditorStore);
  readonly states = signal<Record<string, LiveState>>({});
  readonly data = computed(() => {
    const entries = Object.entries(this.states());
    if (!entries.length) return DEFAULT_PREVIEW_DATA;
    return { ...DEFAULT_PREVIEW_DATA, ...Object.fromEntries(entries.map(([id, s]) => ['q' + id, s.data ?? {}])) };
  });

  constructor() {
    effect(() => {
      const active = new Set(this.store.widgets().map(questionId).filter((id): id is string => !!id));
      untracked(() => {
        const states = this.states();
        if (Object.keys(states).some(id => !active.has(id))) {
          this.states.set(Object.fromEntries(Object.entries(states).filter(([id]) => active.has(id))));
        }
        for (const id of active) if (!states[id]) this.refresh(id);
      });
    });
  }

  attach({ widget, result, post }: { widget: DashboardWidget; result: Result; post: boolean }): void {
    const id = questionId(widget);
    // Use the explicitly requested POST result. Opening a dashboard never consents to another POST.
    if (id && (post || this.states()[id])) {
      this.states.update(states => ({ ...states, [id]: {
        data: questionData(result), post,
        message: result.scope === 'bounded-api' ? 'Bounded API sample' : result.rows.length + ' database rows',
      } }));
    }
    this.store.addQuestionWidget(widget);
  }

  refresh(id: string): void {
    const current = this.states()[id];
    if (current?.loading) return;
    const post = current?.post ?? false;
    if (post && !confirm('Run this authorized read-only POST now?')) return;
    const pending = { ...current, message: 'Refreshing...', loading: true };
    this.states.update(s => ({ ...s, [id]: pending }));
    const finish = (state: LiveState) => this.states.update(s =>
      s[id] === pending ? { ...s, [id]: state } : s);
    this.http.post<Result>(this.base + '/api/questions/' + id + '/run',
      { confirm_post: post }, { timeout: 30000 }).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: result => finish({ data: questionData(result), post,
        message: result.scope === 'bounded-api' ? 'Bounded API sample' : result.rows.length + ' database rows' }),
      error: error => {
        const detail = error.error?.detail;
        finish({ data: current?.data, post: post || detail?.startsWith?.('POST requires'),
          message: (current?.data ? 'Showing previous results. ' : '') +
            (typeof detail === 'string' ? detail : 'Backend unavailable. Retry when connected.') });
      },
    });
  }
}
