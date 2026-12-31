import { arrange, available, bounds, cellAt, snap, tracks, type Grid } from './canvas-grid';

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

  it('swaps same-size neighbors and leaves the original grid untouched', () => {
    const other = { ...first, column: 2 };
    const occupied = [{ id: 'a', placement: first }, { id: 'b', placement: other }];
    expect(arrange({ ...grid, occupied }, 'a', other, true)).toEqual([{ id: 'b', placement: first }]);
    expect(occupied[1].placement.column).toBe(2);
  });

  it('pushes intersecting rows down without disturbing a free column', () => {
    const occupied = [1, 2, 3].map(row => ({ id: String(row), placement: { ...first, row } }));
    occupied.push({ id: 'side', placement: { ...first, column: 2 } });
    const result = arrange({ ...grid, occupied }, '1', { ...first, rowSpan: 2 }, false);
    expect(result.map(t => [t.id, t.placement.row])).toEqual([['side', 1], ['2', 3], ['3', 4]]);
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
