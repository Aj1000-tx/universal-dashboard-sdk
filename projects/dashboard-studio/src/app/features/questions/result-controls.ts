import { Component, input, output } from '@angular/core';

export type Ranking = { limit?: number; sortDirection?: 'asc' | 'desc' };

@Component({
  selector: 'studio-result-controls',
  template: ` <div class="limits" role="group" aria-label="Result limit (Top N)">
    <strong>Result limit (Top N)</strong>
    <div>
      @for (n of [5, 10, 20, 50, 1000]; track n) {
        <button type="button" [attr.aria-pressed]="limit() === n" (click)="rankingChange.emit({ limit: n })">
          {{ n === 1000 ? 'All' : n }}
        </button>
      }
      <input
        #custom
        id="query-limit"
        type="number"
        min="1"
        max="200"
        step="1"
        placeholder="1-200"
        aria-label="Custom row limit"
        [value]="(limit() ?? 0) > 200 ? '' : (limit() ?? '')"
        (change)="customLimit(custom)"
      />
    </div>
    <small>All returns up to 1,000 rows within source limits.</small>
    <label
      >Sort order
      <select
        [value]="direction() ?? ''"
        (change)="rankingChange.emit({ sortDirection: $any($event.target).value || undefined })"
      >
        <option value="">{{ inspector() ? 'Saved order' : 'Unsorted' }}</option>
        <option value="desc">Highest first (DESC)</option>
        <option value="asc">Lowest first (ASC)</option>
      </select>
    </label>
    @if (inspector()) {
      <button type="button" (click)="rankingChange.emit({ limit: undefined, sortDirection: undefined })">
        Restore saved settings
      </button>
    }
  </div>`,
  styles: `
    .limits {
      display: grid;
      gap: 9px;
      margin-block: 12px;
    }
    .limits div {
      display: flex;
      gap: 5px;
      flex-wrap: wrap;
    }
    .limits button {
      padding: 6px 11px;
      border-radius: 20px;
    }
    .limits [aria-pressed='true'] {
      color: white;
      background: #1d4ed8;
      border-color: #1d4ed8;
    }
    .limits input {
      width: 88px;
    }
    .limits small {
      color: #475569;
    }
    .limits label {
      display: grid;
      gap: 5px;
      max-width: 280px;
    }
  `,
})
export class ResultControls {
  customLimit(input: HTMLInputElement) {
    if (input.value && input.reportValidity()) this.rankingChange.emit({ limit: input.valueAsNumber });
    else input.value = this.limit() === 1000 ? '' : String(this.limit() ?? '');
  }
  readonly inspector = input(false);
  readonly limit = input<number>();
  readonly direction = input<string>();
  readonly rankingChange = output<Ranking>();
}
