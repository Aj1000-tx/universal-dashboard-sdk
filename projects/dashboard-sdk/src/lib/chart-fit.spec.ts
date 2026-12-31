import { it, expect, vi } from 'vitest';
import { ChartFit, sliceColors } from './chart-fit';

vi.mock('chart.js/auto', () => ({
  default: class {
    data: unknown;
    constructor(_: unknown, config: { data: unknown }) {
      this.data = config.data;
    }
    update() {}
    destroy() {}
  },
}));

it('waits for a measurable frame, coalesces resizes and disconnects', () => {
  let tick!: FrameRequestCallback, notify!: () => void;
  const resize = vi.fn(),
    disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        notify = cb;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn((cb: FrameRequestCallback) => {
      tick = cb;
      return 1;
    }),
  );
  try {
    const box = document.createElement('div'),
      canvas = document.createElement('canvas');
    box.append(canvas);
    const fit = new ChartFit(resize);
    fit.mount(canvas);
    tick(0);
    expect(resize).not.toHaveBeenCalled();
    Object.defineProperties(box, { clientWidth: { value: 600 }, clientHeight: { value: 300 } });
    notify();
    notify();
    tick(1);
    expect(requestAnimationFrame).toHaveBeenCalledTimes(2);
    expect(resize).toHaveBeenCalledOnce();
    fit.destroy();
    expect(disconnect).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});
it('expands repeated colors without overriding distinct category choices', () => {
  const colors = sliceColors(['#abc', '#AABBCC', '#ff0011'], 12);
  expect(new Set(colors).size).toBe(12);
  expect(colors[2]).toBe('#ff0011');
});

it('centers the canvas in a flex frame and schedules a fresh measurement when chart inputs change', async () => {
  const { TestBed } = await import('@angular/core/testing');
  const { BarChart } = await import('./bar-chart/bar-chart');
  const f = TestBed.createComponent(BarChart);
  const mount = vi.spyOn(ChartFit.prototype, 'mount');
  const schedule = vi.fn();
  mount.mockImplementation(function (this: ChartFit) {
    this.schedule = schedule;
  });
  try {
    f.componentRef.setInput('title', 'Test');
    f.componentRef.setInput('labels', ['One']);
    f.componentRef.setInput('values', [1]);
    f.detectChanges();
    const canvas = f.nativeElement.querySelector('canvas');
    expect(mount).toHaveBeenCalledWith(canvas);
    expect(canvas.parentElement.classList.contains('chart-frame')).toBe(true);
    const style = getComputedStyle(canvas.parentElement);
    expect(style.display).toBe('flex');
    expect(style.alignItems).toBe('center');
    expect(style.justifyContent).toBe('center');
    f.componentRef.setInput('values', [2]);
    f.detectChanges();
    expect(schedule).toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
  }
});
