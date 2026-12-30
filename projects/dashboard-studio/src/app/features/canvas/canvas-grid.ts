import type { DashboardGridPlacement } from 'dashboard-sdk';

export type Placement = Required<DashboardGridPlacement>;
export type Action = 'move' | 'width' | 'height' | 'both';
export interface Track { start: number; end: number }
export interface Grid {
  columns: Track[];
  rows: Track[];
  occupied: { id: string; placement: Placement }[];
}

export function tracks(sizes: number[], gap: number): Track[] {
  let offset = 0;
  return sizes.map(size => {
    const track = { start: offset, end: offset + size };
    offset = track.end + gap;
    return track;
  });
}

// A whole cell is a target. Split the gutter between adjacent cells.
export function cellAt(axis: Track[], pixel: number): number {
  for (let i = 1; i < axis.length; i++) {
    if (pixel < (axis[i - 1].end + axis[i].start) / 2) return i;
  }
  return axis.length;
}

export function nearest(axis: Track[], pixel: number, edge: keyof Track): number {
  let best = 0;
  for (let i = 1; i < axis.length; i++) {
    if (Math.abs(axis[i][edge] - pixel) < Math.abs(axis[best][edge] - pixel)) best = i;
  }
  return best + 1;
}

export function bounds(grid: Grid, p: Placement) {
  const left = grid.columns[p.column - 1].start;
  const top = grid.rows[p.row - 1].start;
  return {
    left, top,
    width: grid.columns[p.column + p.columnSpan - 2].end - left,
    height: grid.rows[p.row + p.rowSpan - 2].end - top,
  };
}

export function fits(grid: Grid, p: Placement): boolean {
  return [p.column, p.row, p.columnSpan, p.rowSpan].every(n => Number.isSafeInteger(n) && n > 0)
    && p.column + p.columnSpan - 1 <= grid.columns.length
    && p.row + p.rowSpan - 1 <= grid.rows.length;
}

export function available(grid: Grid, p: Placement, except?: string): boolean {
  return fits(grid, p) && !grid.occupied.some(({ id, placement: other }) =>
    id !== except && p.column < other.column + other.columnSpan && other.column < p.column + p.columnSpan
    && p.row < other.row + other.rowSpan && other.row < p.row + p.rowSpan);
}

// Snap from the original edges so grabbing halfway along a handle never causes a jump.
export function snap(grid: Grid, p: Placement, action: Action, dx: number, dy: number): Placement {
  const box = bounds(grid, p);
  if (action === 'move') {
    return {
      ...p,
      column: cellAt(grid.columns, box.left + dx + Math.min(20, box.width / 2)),
      row: cellAt(grid.rows, box.top + dy + Math.min(6, box.height / 2)),
    };
  }
  return {
    ...p,
    columnSpan: action === 'height' ? p.columnSpan :
      nearest(grid.columns, box.left + box.width + dx, 'end') - p.column + 1,
    rowSpan: action === 'width' ? p.rowSpan :
      nearest(grid.rows, box.top + box.height + dy, 'end') - p.row + 1,
  };
}
