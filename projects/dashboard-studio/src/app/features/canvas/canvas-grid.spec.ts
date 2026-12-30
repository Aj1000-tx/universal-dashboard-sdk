import { available, bounds, cellAt, snap, tracks, type Grid } from './canvas-grid';

describe('Canvas grid', () => {
  const first = { column: 1, row: 1, columnSpan: 1, rowSpan: 1 };
  const grid: Grid = {
    columns: tracks([100, 100, 100], 10),
    rows: tracks([200, 80, 80], 20),
    occupied: [
      { id: 'a', placement: first },
      { id: 'b', placement: { ...first, column: 2, row: 2, columnSpan: 2, rowSpan: 2 } },
    ],
  };

  it('uses actual variable row heights and splits gutters', () => {
    expect(cellAt(grid.rows, 199)).toBe(1);
    expect(cellAt(grid.rows, 211)).toBe(2);
    expect(snap(grid, first, 'move', 110, 220)).toEqual({ ...first, column: 2, row: 2 });
    expect(bounds(grid, grid.occupied[1].placement)).toEqual({ left: 110, top: 220, width: 210, height: 180 });
  });

  it('snaps either edge or both while keeping the original start', () => {
    expect(snap(grid, first, 'width', 112, 100)).toEqual({ ...first, columnSpan: 2 });
    expect(snap(grid, first, 'height', 112, 100)).toEqual({ ...first, rowSpan: 2 });
    expect(snap(grid, first, 'both', 112, 100)).toEqual({ ...first, columnSpan: 2, rowSpan: 2 });
  });

  it('rejects overlap, partial intersections, invalid spans and out-of-grid drops', () => {
    expect(available(grid, first)).toBe(false);
    expect(available(grid, { ...first, columnSpan: 3 }, 'a')).toBe(true);
    for (const change of [{ column: 0 }, { row: 1.5 }, { columnSpan: 4 }, { rowSpan: 0 },
      { row: 3, column: 3 }, { rowSpan: 2, columnSpan: 2 }]) {
      expect(available(grid, { ...first, ...change }, 'a')).toBe(false);
    }
  });
});
