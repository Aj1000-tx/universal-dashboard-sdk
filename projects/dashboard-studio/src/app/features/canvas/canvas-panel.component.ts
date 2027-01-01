import { NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, afterRenderEffect, computed, input, output, signal, viewChild } from '@angular/core';
import { DashboardRenderer, type DashboardConfig, type DashboardData, type DashboardFilterValues } from 'dashboard-sdk';
import type { DashboardWidget, DashboardWidgetType } from 'dashboard-sdk';
import { canvasLayout, type CanvasEdit, type StudioPreviewBreakpoint } from '../../state/studio-editor.store';
import { withOptions } from '../filters/dynamic-options';
import type { OptionState } from '../filters/options';
import type { LiveState } from '../questions/live-questions';
import { labelSnapshot, questionId } from '../questions/visualization';
import { arrange, bounds, cellAt, fits, nearest, snap, tracks, type Action, type Grid, type Placement } from './canvas-grid';

interface Surface extends Grid {
  element: HTMLElement;
  extraHeight: number;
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
  imports: [DashboardRenderer,NgTemplateOutlet],
  templateUrl: './canvas-panel.component.html',
  styleUrl: './canvas-panel.component.css',
})
export class CanvasPanelComponent {
  readonly sources = input<Record<string,string>>({});
  readonly measures = input<Record<string,{label:string;values:number[]}[]>>({});
  readonly drill = output<{widget:DashboardWidget;label?:string}>();
  readonly executive = input(false);

  readonly optionStates = input<Record<string, OptionState>>({});
  readonly reloadOptions = output<void>();
  readonly optionMessages = computed(() => Object.entries(this.optionStates()));
  readonly liveStates = input<Record<string, LiveState>>({});
  readonly widgetMessages = computed(() => {
    const messages: Record<string, string> = Object.create(null);
    for (const widget of this.widgets()) {
      const id = questionId(widget);
      if (!id) continue;
      const state = this.liveStates()[id];
      if (!state?.data || !state.result?.rows.length) messages[widget.id] = state?.message || 'Loading records...';
    }
    return messages;
  });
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
  readonly inspect = output<void>();
  readonly editWidget = output<{id:string;tab:number}>();
  private dragged = false;
  selectCard(event:MouseEvent) {
    if(this.executive() || this.editing()) return;
    const target = event.target as HTMLElement;
    if(target.closest('button,input,select,a,canvas,[role=button],.leaflet-container,uds-district-map,uds-data-table'))return;
    const id=target.closest<HTMLElement>('[data-widget-id]')?.dataset['widgetId'];
    if(id) this.editWidget.emit({id,tab:1});
  }
  openGrip(id:string,event:MouseEvent){
    if(!this.dragged || event.detail===0)this.editWidget.emit({id,tab:1});
  }
  inspectRecords(id:string){
    const widget=this.widgets().find(w=>w.id===id);
    if(widget)this.drill.emit({widget});
  }
  readonly layers = signal(false);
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
    if (!this.editing()) return source;
    const layout = canvasLayout(source, this.target());
    const widgetsWithSize = source.widgets.map(widget => {
      const size = this.defaultSize(widget.type, layout.columns ?? 1, layout.rowHeight ?? 68);
      if (!source.layout?.breakpoints && !widget.layout?.rowSpan) return { ...widget, layout: { ...size, ...widget.layout } };
      return widget;
    });
    return { ...source, widgets: widgetsWithSize, layout };
  });

  private defaultSize(type: DashboardWidgetType, columns: number, height: number) {
    const card = type === 'statistic-card';
    return {
      columnSpan: type === 'data-table' ? columns : Math.max(1, Math.floor(columns / (card ? 3 : 2))),
      rowSpan: Math.max(1, Math.round((card ? 140 : 350) / height)),
    };
  }

  private readonly previewTiles = new Map<HTMLElement, string>();
  readonly moving = signal<string | null>(null);
  readonly surface = signal<Surface | null>(null);
  readonly handles = computed(() => {
    const grid = this.surface();
    return grid?.occupied.map(item => ({ ...item, ...bounds(grid, item.placement) })) ?? [];
  });
  readonly hint = signal('');
  readonly ghost = signal<(ReturnType<typeof bounds> & { valid: boolean; size: string }) | null>(null);
  private gesture?: Gesture;
  private scrollFrame = 0;
  paletteType: DashboardWidgetType | null = null;

  constructor() {
    afterRenderEffect(()=>{
      if(this.executive() && this.editing()) this.toggleEditing();
    });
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
        if (!this.gesture) this.surface.set(this.measure(stage, grid));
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
    const step = this.previewConfig().layout?.rowHeight ?? 68;
    // Include room below the last occupied track for new rows.
    const extra = Math.max(10, Math.min(32, Math.ceil(400 / step)));
    rows.push(...Array(extra).fill(step));
    const grid: Surface = {
      extraHeight: extra * (step + (parseFloat(style.rowGap) || 0)),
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
      this.hint.set('Drop to insert a widget. Other widgets will make room.');
    }
  }

  cancel(): void {
    cancelAnimationFrame(this.scrollFrame);
    this.restoreTiles();
    this.moving.set(null);
    this.gesture = undefined;
    this.ghost.set(null);
    this.hint.set('');
  }

  private restoreTiles() {
    for (const [tile, style] of this.previewTiles) tile.style.cssText = style;
    this.previewTiles.clear();
  }

  private draw(grid: Surface, id: string, p: Placement, moving: boolean, dx: number, dy: number) {
    const placements = arrange(grid, id, p, moving);
    placements.push({ id, placement: p });
    const elements = Array.from(grid.element.querySelectorAll<HTMLElement>(':scope > [data-widget-id]'));
    for (const item of placements) {
      const tile = elements.find(el => el.dataset['widgetId'] === item.id);
      const from = grid.occupied.find(t => t.id === item.id)?.placement;
      if (!tile || !from || !fits(grid, item.placement)) continue;
      const start = bounds(grid, from);
      const end = bounds(grid, item.placement);
      if (!this.previewTiles.has(tile)) this.previewTiles.set(tile, tile.style.cssText);
      if (item.id === id) {
        const clamp = (n: number, target: number) => Math.abs(n - target) < 4 ? target : n;
        if (moving) {
          end.left = clamp(start.left + dx, end.left);
          end.top = clamp(start.top + dy, end.top);
        } else {
          if (this.gesture?.action !== 'height') end.width = Math.max(48, clamp(start.width + dx, end.width));
          if (this.gesture?.action !== 'width') end.height = Math.max(48, clamp(start.height + dy, end.height));
        }
        tile.style.opacity = '.78';
        tile.style.willChange = 'transform';
      } else tile.style.transition = 'transform 140ms ease-out';
      tile.style.transform = `translate(${end.left - start.left}px, ${end.top - start.top}px)`;
      tile.style.width = end.width + 'px';
      tile.style.height = end.height + 'px';
      tile.style.zIndex = item.id === id ? '5' : '1';
    }
  }

  begin(event: PointerEvent, id: string, action: Action): void {
    const grid = this.surface();
    const original = grid?.occupied.find(item => item.id === id)?.placement;
    if (!grid || !original || !event.isPrimary || event.button !== 0 || this.gesture) return;
    this.dragged=false;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.select.emit(id);
    const rect = grid.element.getBoundingClientRect();
    this.gesture = {
      pointer: event.pointerId, action, id, original, grid,
      x: event.clientX - rect.left, y: event.clientY - rect.top,
    };
  }

  private scrollWhileDragging(event: PointerEvent) {
    cancelAnimationFrame(this.scrollFrame);
    const pane = this.stage().nativeElement.closest<HTMLElement>('.studio-canvas');
    if (!pane) return;
    const { top, bottom } = pane.getBoundingClientRect();
    const delta = event.clientY > bottom - 40 ? 14 : event.clientY < top + 68 ? -14 : 0;
    if (!delta) return;
    this.scrollFrame = requestAnimationFrame(() => {
      const before = pane.scrollTop;
      pane.scrollTop += delta;
      if (this.gesture && pane.scrollTop !== before) this.pointer(event, false);
    });
  }

  pointer(event: PointerEvent, finish: boolean): void {
    const drag = this.gesture;
    if (!drag || drag.pointer !== event.pointerId) return;
    const rect = drag.grid.element.getBoundingClientRect();
    const dx = event.clientX - rect.left - drag.x;
    const dy = event.clientY - rect.top - drag.y;
    if(Math.hypot(dx,dy)>4)this.dragged=true;
    const p = snap(drag.grid, drag.original, drag.action, dx, dy);
    if (drag.action !== 'move') {
      p.columnSpan = Math.max(1, p.columnSpan);
      p.rowSpan = Math.max(1, p.rowSpan);
    }
    const same = p.column === drag.original.column && p.row === drag.original.row &&
      p.columnSpan === drag.original.columnSpan && p.rowSpan === drag.original.rowSpan;
    const valid = this.feedback(event, drag.grid, p, drag.id);
    if (!finish) {
      this.scrollWhileDragging(event);
      if (valid) {
        this.moving.set(drag.id);
        this.draw(drag.grid, drag.id, p, drag.action === 'move', dx, dy);
      } else {
        this.restoreTiles();
        this.moving.set(null);
      }
      return;
    }
    this.cancel();
    if (valid && !same) this.commit(p, { id: drag.id }, drag.action === 'move');
  }

  emptyDrop(event: DragEvent, drop: boolean): void {
    const type = this.paletteType;
    if (!type || !event.dataTransfer || this.widgets().length) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    if (drop && event.dataTransfer.getData('application/x-dashboard-widget') === type) {
      this.commit({ column: 1, row: 1, ...this.defaultSize(type, this.config().layout?.columns ?? 12, this.config().layout?.rowHeight ?? 68) }, { type });
      this.paletteDrag(null);
    }
  }

  palette(event: DragEvent, drop: boolean): void {
    const grid = this.surface();
    const type = this.paletteType;
    if (!grid || !type || !event.dataTransfer) return;
    event.preventDefault();
    const box = grid.element.getBoundingClientRect();
    const size = this.defaultSize(type, grid.columns.length, this.previewConfig().layout?.rowHeight ?? 68);
    const placement = {
      column: Math.min(grid.columns.length - size.columnSpan + 1, cellAt(grid.columns, event.clientX - box.left)),
      row: cellAt(grid.rows, event.clientY - box.top),
      ...size,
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
    const valid = fits(grid, p) && (inside || (!!id && event.clientX >= rect.left - 48 &&
      event.clientX <= rect.right + 48 && event.clientY >= rect.top - 48 &&
      event.clientY <= rect.top + grid.rows[grid.rows.length - 1].end));
    this.ghost.set(fits(grid, p) ? { ...bounds(grid, p), valid, size: p.columnSpan + " x " + p.rowSpan } : null);
    this.hint.set(valid ? `Column ${p.column}, row ${p.row} | ${p.columnSpan} x ${p.rowSpan}` :
      'Outside the grid');
    return valid;
  }

  private commit(placement: Placement, item: CanvasEdit['item'], move = false): void {
    const grid = this.surface();
    const neighbors = grid ? arrange(grid, 'id' in item ? item.id : null, placement, move) : [];
    this.canvasEdit.emit({ neighbors, placement, item, source: this.config(), target: this.target() });
    // ChartFit coalesces this with its observer and measures after Angular paints the grid.
    this.stage().nativeElement.querySelectorAll('canvas').forEach(canvas =>
      canvas.dispatchEvent(new Event('uds-layout-change')));
  }

  isSelected(id: string): boolean {
    return this.selectedWidgetId() === id;
  }

  trackById(_index: number, widget: DashboardWidget): string {
    return widget.id;
  }
}
