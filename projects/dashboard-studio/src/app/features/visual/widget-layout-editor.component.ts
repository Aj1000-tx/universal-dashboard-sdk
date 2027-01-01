import { Component, computed, effect, input, output, signal } from '@angular/core';
import type { DashboardGridPlacement, DashboardWidget } from 'dashboard-sdk';
import {
  BREAKPOINT_KEYS,
  type WidgetLayoutPatch,
  type WidgetLayoutTarget,
} from '../../state/studio-editor.store';

export interface WidgetLayoutChange {
  readonly preset?: readonly [number, number];
  readonly widgetId: string;
  readonly target: WidgetLayoutTarget;
  readonly placement: WidgetLayoutPatch | null;
}

type PlacementField = keyof WidgetLayoutPatch;

const FIELDS: readonly { readonly key: PlacementField; readonly label: string; readonly hint: string }[] = [
  { key: 'column', label: 'Column start', hint: '1-based grid column' },
  { key: 'row', label: 'Row start', hint: '1-based grid row' },
  { key: 'columnSpan', label: 'Column span', hint: 'Width in columns' },
  { key: 'rowSpan', label: 'Row span', hint: 'Height in rows' },
];

@Component({
  selector: 'studio-widget-layout-editor',
  standalone: true,
  templateUrl: './widget-layout-editor.component.html',
  styleUrl: './widget-layout-editor.component.css',
})
export class WidgetLayoutEditorComponent {
  readonly widget = input.required<DashboardWidget>();
  readonly layoutChange = output<WidgetLayoutChange>();

  readonly sizes = { Small: [3,3], Base: [4,4], Medium: [6,4], Large: [12,6] } as const;
  readonly names = Object.keys(this.sizes) as (keyof typeof this.sizes)[];
  readonly fields = FIELDS;
  readonly breakpointKeys = BREAKPOINT_KEYS;
  readonly target = signal<WidgetLayoutTarget>('base');
  readonly drafts = signal<Record<PlacementField, string>>({
    column: '',
    row: '',
    columnSpan: '',
    rowSpan: '',
  });
  readonly error = signal<string | null>(null);

  readonly hasOverride = computed(() => {
    const target = this.target();
    if (target === 'base') return this.widget().layout !== undefined;
    const override = this.widget().layout?.responsive?.[target];
    return override !== undefined && Object.keys(override).length > 0;
  });

  constructor() {
    effect(() => {
      const placement = this.activePlacement();
      this.drafts.set({
        column: this.draftFor(placement.column),
        row: this.draftFor(placement.row),
        columnSpan: this.draftFor(placement.columnSpan),
        rowSpan: this.draftFor(placement.rowSpan),
      });
      this.error.set(null);
    });
  }

  setTarget(target: WidgetLayoutTarget): void {
    this.target.set(target);
  }

  inheritedValue(field: PlacementField): number | null {
    if (this.target() === 'base') return null;
    return this.widget().layout?.[field] ?? null;
  }

  onFieldCommit(field: PlacementField, raw: string): void {
    this.drafts.update((drafts) => ({ ...drafts, [field]: raw }));
    const trimmed = raw.trim();
    let value: number | null = null;
    if (trimmed !== '') {
      const parsed = Number(trimmed);
      if (!Number.isSafeInteger(parsed) || parsed <= 0) {
        this.error.set('Layout values must be positive whole numbers (or blank for auto).');
        return;
      }
      if (this.target() === 'base' && (field === 'columnSpan' || field === 'rowSpan') &&
          (this.activePlacement()[field] ?? 0) >= 3 && parsed < 3) {
        this.error.set('Keep a minimum of 3 columns and 3 rows for this card.');
        return;
      }
      value = parsed;
    }
    this.error.set(null);
    this.layoutChange.emit({
      widgetId: this.widget().id,
      target: this.target(),
      placement: { [field]: value },
    });
  }

  clearTarget(): void {
    this.error.set(null);
    this.layoutChange.emit({
      widgetId: this.widget().id,
      target: this.target(),
      placement: null,
    });
  }

  private activePlacement(): DashboardGridPlacement {
    const target = this.target();
    if (target === 'base') return this.widget().layout ?? {};
    return this.widget().layout?.responsive?.[target] ?? {};
  }

  private draftFor(value: number | undefined): string {
    return value === undefined ? '' : String(value);
  }
}
