import { Component, ElementRef, afterRenderEffect, computed, input, output, signal, viewChild } from '@angular/core';
import { DashboardRenderer, type DashboardConfig, type DashboardData, type DashboardFilterValues } from 'dashboard-sdk';
import type { DashboardWidget, DashboardWidgetType } from 'dashboard-sdk';
import { canvasLayout, type CanvasEdit, type StudioPreviewBreakpoint } from '../../state/studio-editor.store';
import { withOptions } from '../filters/dynamic-options';
import type { OptionState } from '../filters/options';
import type { LiveState } from '../questions/live-questions';
import { labelSnapshot, questionId } from '../questions/visualization';
import { available, bounds, cellAt, fits, nearest, snap, tracks, type Action, type Grid, type Placement } from './canvas-grid';

interface Surface extends Grid {
  element: HTMLElement;
  left: number;
  top: number;
}
interface Gesture {
  pointer: number;
  x: number;
  y: number;
  action: Action;
  id: string;
  original: Placement;
  grid: Surface;
}


interface PreviewBreakpointOption {
  readonly id: StudioPreviewBreakpoint;
  readonly label: string;
  readonly width: number | null;
}

const PREVIEW_BREAKPOINT_OPTIONS: readonly PreviewBreakpointOption[] = [
  { id: 'auto', label: 'Automatic', width: null },
  { id: 'large', label: 'Desktop', width: 1200 },
  { id: 'medium', label: 'Tablet', width: 768 },
  { id: 'small', label: 'Mobile', width: 375 },
];

@Component({
  selector: 'studio-canvas-panel',
  standalone: true,
  imports: [DashboardRenderer],
  templateUrl: './canvas-panel.component.html',
  styleUrl: './canvas-panel.component.css',
})
export class CanvasPanelComponent {
  readonly optionStates = input<Record<string, OptionState>>({});
  readonly reloadOptions = output<void>();
  readonly optionMessages = computed(() => Object.entries(this.optionStates()));
  readonly liveStates = input<Record<string, LiveState>>({});
  readonly refreshQuestion = output<string>();
  readonly questionId = questionId;
  readonly widgets = input.required<readonly DashboardWidget[]>();
  readonly selectedWidgetId = input<string | null>(null);
  readonly config = input.required<DashboardConfig>();
  readonly previewData = input.required<DashboardData>();
  readonly filterValues = input<DashboardFilterValues>({});
  readonly previewBreakpoint = input<StudioPreviewBreakpoint>('auto');

  readonly filterValuesChange = output<DashboardFilterValues>();
  readonly previewBreakpointChange = output<StudioPreviewBreakpoint>();

  readonly select = output<string>();
  readonly remove = output<string>();
  readonly duplicate = output<string>();
  readonly moveUp = output<string>();
  readonly moveDown = output<string>();

  readonly breakpointOptions = PREVIEW_BREAKPOINT_OPTIONS;
  readonly previewWidth = computed(
    () => PREVIEW_BREAKPOINT_OPTIONS.find((option) => option.id === this.previewBreakpoint())?.width ?? null,
  );

  readonly canvasEdit = output<CanvasEdit>();
  readonly resizeActions = ['width', 'height', 'both'] as const;
  readonly editing = signal(false);
  private readonly renderer = viewChild.required(DashboardRenderer);
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  readonly target = computed(() => this.renderer().activeBreakpoint() ?? 'base');
  readonly previewConfig = computed(() => {
    const original = this.config();
    const widgets = original.widgets.map(labelSnapshot);
    const base = widgets.some((w, i) => w !== original.widgets[i]) ? { ...original, widgets } : original;
    const source = base.filters?.some(f => f.type === 'dropdown' && f.optionSource)
      ? { ...base, filters: withOptions(base.filters, this.optionStates()) } : base;
    return this.editing() ? { ...source, layout: canvasLayout(source, this.target()) } : source;
  });
  readonly surface = signal<Surface | null>(null);
  readonly handles = computed(() => {
    const grid = this.surface();
    return grid?.occupied.map(item => ({ ...item, ...bounds(grid, item.placement) })) ?? [];
  });
  readonly hint = signal('');
  readonly ghost = signal<(ReturnType<typeof bounds> & { valid: boolean }) | null>(null);
  private gesture?: Gesture;
  paletteType: DashboardWidgetType | null = null;

  constructor() {
    afterRenderEffect(cleanup => {
      this.config();
      this.previewBreakpoint();
      this.target();
      this.cancel();
      this.surface.set(null);
      if (!this.editing()) return;
      const stage = this.stage().nativeElement;
      const grid = stage.querySelector<HTMLElement>('.dashboard-renderer__grid');
      if (!grid) return;
      const refresh = () => {
        this.cancel();
        this.surface.set(this.measure(stage, grid));
      };
      refresh();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(refresh);
      observer.observe(grid);
      observer.observe(stage);
      for (const child of Array.from(grid.children)) observer.observe(child);
      cleanup(() => observer.disconnect());
    });
  }

  private measure(stage: HTMLElement, element: HTMLElement): Surface | null {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    const origin = stage.getBoundingClientRect();
    if (!rect.width) return null;
    const sizes = (value: string) => value.split(' ').map(n => parseFloat(n));
    const rows = sizes(style.gridTemplateRows);
    const cols = sizes(style.gridTemplateColumns);
    if (!rows.every(Number.isFinite) || !cols.every(n => n > 0) || rows.length * cols.length > 5000) {
      this.hint.set('Use the inspector for this grid size.');
      return null;
    }
    const step = this.previewConfig().layout?.rowHeight ?? 120;
    // Include room below the last occupied track for new rows.
    rows.push(step, step);
    const grid: Surface = {
      element, left: rect.left - origin.left, top: rect.top - origin.top,
      columns: tracks(cols, parseFloat(style.columnGap) || 0),
      rows: tracks(rows, parseFloat(style.rowGap) || 0),
      occupied: [],
    };
    for (const child of Array.from(element.querySelectorAll<HTMLElement>(':scope > [data-widget-id]'))) {
      const box = child.getBoundingClientRect();
      const css = getComputedStyle(child);
      const span = (value: string) => Number(value.match(/span (\d+)/)?.[1] ?? 1);
      const placement = {
        column: nearest(grid.columns, box.left - rect.left, 'start'),
        row: nearest(grid.rows, box.top - rect.top, 'start'),
        columnSpan: css.gridColumnEnd === '-1' ? cols.length : span(css.gridColumn),
        rowSpan: span(css.gridRow),
      };
      if (!fits(grid, placement)) return null;
      grid.occupied.push({ id: child.dataset['widgetId']!, placement });
    }
    return grid;
  }

  toggleEditing(): void {
    this.cancel();
    this.editing.update(value => !value);
  }

  paletteDrag(type: DashboardWidgetType | null): void {
    this.cancel();
    this.paletteType = type;
    if (type) {
      this.editing.set(true);
      this.hint.set('Drop in a free cell');
    }
  }

  cancel(): void {
    this.gesture = undefined;
    this.ghost.set(null);
    this.hint.set('');
  }

  begin(event: PointerEvent, id: string, action: Action): void {
    const grid = this.surface();
    const original = grid?.occupied.find(item => item.id === id)?.placement;
    if (!grid || !original || !event.isPrimary || event.button !== 0 || this.gesture) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.select.emit(id);
    const rect = grid.element.getBoundingClientRect();
    this.gesture = {
      pointer: event.pointerId, action, id, original, grid,
      x: event.clientX - rect.left, y: event.clientY - rect.top,
    };
  }

  pointer(event: PointerEvent, finish: boolean): void {
    const drag = this.gesture;
    if (!drag || drag.pointer !== event.pointerId) return;
    const rect = drag.grid.element.getBoundingClientRect();
    const dx = event.clientX - rect.left - drag.x;
    const dy = event.clientY - rect.top - drag.y;
    const p = snap(drag.grid, drag.original, drag.action, dx, dy);
    const same = p.column === drag.original.column && p.row === drag.original.row &&
      p.columnSpan === drag.original.columnSpan && p.rowSpan === drag.original.rowSpan;
    const valid = this.feedback(event, drag.grid, p, drag.id);
    if (!finish) return;
    this.cancel();
    if (valid && !same) this.commit(p, { id: drag.id });
  }

  emptyDrop(event: DragEvent, drop: boolean): void {
    const type = this.paletteType;
    if (!type || !event.dataTransfer || this.widgets().length) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    if (drop && event.dataTransfer.getData('application/x-dashboard-widget') === type) {
      this.commit({ column: 1, row: 1, columnSpan: 1, rowSpan: 1 }, { type });
      this.paletteDrag(null);
    }
  }

  palette(event: DragEvent, drop: boolean): void {
    const grid = this.surface();
    const type = this.paletteType;
    if (!grid || !type || !event.dataTransfer) return;
    event.preventDefault();
    const box = grid.element.getBoundingClientRect();
    const placement = {
      column: cellAt(grid.columns, event.clientX - box.left),
      row: cellAt(grid.rows, event.clientY - box.top),
      columnSpan: 1, rowSpan: 1,
    };
    const valid = this.feedback(event, grid, placement);
    event.dataTransfer.dropEffect = valid ? 'copy' : 'none';
    if (drop) {
      if (valid && event.dataTransfer.getData('application/x-dashboard-widget') === type) {
        this.commit(placement, { type });
      }
      this.paletteDrag(null);
    }
  }

  private feedback(event: MouseEvent, grid: Surface, p: Placement, id?: string): boolean {
    const rect = grid.element.getBoundingClientRect();
    const inside = event.clientX >= rect.left && event.clientX <= rect.right &&
      event.clientY >= rect.top && event.clientY <= rect.top + grid.rows[grid.rows.length - 1].end;
    const valid = inside && available(grid, p, id);
    this.ghost.set(fits(grid, p) ? { ...bounds(grid, p), valid } : null);
    this.hint.set(valid ? `Column ${p.column}, row ${p.row} | ${p.columnSpan} x ${p.rowSpan}` :
      'Occupied or outside grid');
    return valid;
  }

  private commit(placement: Placement, item: CanvasEdit['item']): void {
    this.canvasEdit.emit({ placement, item, source: this.config(), target: this.target() });
  }

  isSelected(id: string): boolean {
    return this.selectedWidgetId() === id;
  }

  trackById(_index: number, widget: DashboardWidget): string {
    return widget.id;
  }
}
