import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, interval, map, merge, of, startWith, Subject, switchMap } from 'rxjs';

export function platformBase(): string {
  const meta = inject(DOCUMENT).querySelector<HTMLMetaElement>('meta[name="platform-api"]');
  return (meta?.content.trim() ?? 'http://127.0.0.1:8000').replace(/\/+$/, '');
}

@Component({
  selector: 'studio-backend-status',
  template: `
    <span role="status" [class]="state()">
      @switch (state()) {
        @case ('loading') { Checking backend... }
        @case ('connected') { Backend connected }
        @case ('disconnected') { Backend unavailable. You can still edit offline. }
      }
    </span>
    @if (state() === 'disconnected') {
      <button type="button" (click)="retry()">Retry</button>
    }
  `,
  styles: `
    :host { font-size: 0.8rem; color: #52667f; }
    span::before { content: ''; display: inline-block; width: 8px; height: 8px;
      border-radius: 50%; margin-right: 6px; background: currentColor; }
    .connected { color: #146c43; }
    .disconnected { color: #944600; }
    button { margin-left: 6px; color: #1659a7; cursor: pointer; background: white;
      border: 1px solid #c7d5e5; border-radius: 5px; padding: 4px 8px; }
  `,
})
export class BackendStatus {
  readonly state = signal<'loading' | 'connected' | 'disconnected'>('loading');
  private readonly retries = new Subject<void>();

  constructor() {
    const http = inject(HttpClient);
    const base = platformBase();
    merge(interval(10000), this.retries).pipe(
      startWith(0),
      switchMap(() => http.get<{ status: string }>(base + '/api/health', { timeout: 3000 }).pipe(
        map(result => result?.status === 'ok'),
        catchError(() => of(false)),
      )),
      takeUntilDestroyed(),
    ).subscribe(ok => this.state.set(ok ? 'connected' : 'disconnected'));
  }

  retry(): void {
    this.state.set('loading');
    this.retries.next();
  }
}
