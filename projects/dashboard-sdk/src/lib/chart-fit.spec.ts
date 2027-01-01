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
    const fit = new ChartFit(resize, vi.fn());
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
it('redraws on viewport and DPR changes with a fixed content box and releases all listeners', () => {
  const viewport = new EventTarget();
  const queries: EventTarget[] = [];
  const match = vi.fn(() => {
    const query = new EventTarget();
    queries.push(query);
    return query;
  });
  let tick!: FrameRequestCallback;
  const request = vi.fn((fn: FrameRequestCallback) => { tick = fn; return 42; });
  const cancel = vi.fn();
  const chart = { resize: vi.fn(), update: vi.fn() };
  const fit = new ChartFit(chart.resize, () => chart.update('none'));
  vi.stubGlobal('requestAnimationFrame', request);
  vi.stubGlobal('cancelAnimationFrame', cancel);
  vi.stubGlobal('visualViewport', viewport);
  vi.stubGlobal('matchMedia', match);
  vi.stubGlobal('devicePixelRatio', 1);
  let checkRatio!: () => void;
  vi.spyOn(window, 'setInterval').mockImplementation((fn) => {
    checkRatio = fn as () => void;
    return 21;
  });
  const timerCleanup = vi.spyOn(window, 'clearInterval');
  const windowCleanup = vi.spyOn(window, 'removeEventListener');
  const viewportCleanup = vi.spyOn(viewport, 'removeEventListener');
  try {
    const box = document.createElement('div');
    const canvas = document.createElement('canvas');
    box.append(canvas);
    Object.defineProperties(box, { clientWidth: { value: 600 }, clientHeight: { value: 300 } });
    fit.mount(canvas);
    tick(0);
    expect(chart.update).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('resize'));
    tick(1);
    viewport.dispatchEvent(new Event('resize'));
    tick(2);
    expect(chart.resize).toHaveBeenCalledTimes(3);
    expect(chart.update.mock.calls).toEqual([['none'], ['none']]);

    for (const ratio of [1.25, 1.5]) {
      vi.stubGlobal('devicePixelRatio', ratio);
      queries.at(-1)!.dispatchEvent(new Event('change'));
      expect(match).toHaveBeenLastCalledWith('(resolution: ' + ratio + 'dppx)');
      viewport.dispatchEvent(new Event('resize'));
      tick(ratio);
    }
    expect(chart.resize).toHaveBeenCalledTimes(5);
    expect(chart.update).toHaveBeenCalledTimes(4);
    checkRatio();
    expect(request).toHaveBeenCalledTimes(5);
    vi.stubGlobal('devicePixelRatio', 2);
    checkRatio();
    tick(3);
    expect(chart.update).toHaveBeenCalledTimes(5);
    expect(chart.update.mock.invocationCallOrder[4]).toBeLessThan(chart.resize.mock.invocationCallOrder[5]);
    const mediaCleanup = vi.spyOn(queries.at(-1)!, 'removeEventListener');
    window.dispatchEvent(new Event('resize'));
    fit.destroy();
    expect(cancel).toHaveBeenCalledWith(42);
    expect(timerCleanup).toHaveBeenCalledWith(21);
    expect(windowCleanup).toHaveBeenCalledWith('resize', expect.any(Function));
    expect(viewportCleanup).toHaveBeenCalledWith('resize', expect.any(Function));
    expect(mediaCleanup).toHaveBeenCalledWith('change', expect.any(Function));
    window.dispatchEvent(new Event('resize'));
    viewport.dispatchEvent(new Event('resize'));
    queries.forEach(query => query.dispatchEvent(new Event('change')));
    expect(match).toHaveBeenCalledTimes(4);
    expect(request).toHaveBeenCalledTimes(7);
  } finally {
    fit.destroy();
    vi.restoreAllMocks();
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

it('fits the committed layout on the next frame and ignores events after destroy', () => {
  let frame!: FrameRequestCallback;
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { frame = fn; return 1; });
  const box = document.createElement('div');
  const canvas = box.appendChild(document.createElement('canvas'));
  let dimensions = [640, 258];
  Object.defineProperties(box, {
    clientWidth: { get: () => dimensions[0] },
    clientHeight: { get: () => dimensions[1] },
  });
  const resize = vi.fn(() => [box.clientWidth - 16, box.clientHeight - 16]);
  const fit = new ChartFit(resize, vi.fn());
  try {
    fit.mount(canvas);
    frame(0);
    expect(resize).toHaveLastReturnedWith([624, 242]);
    canvas.dispatchEvent(new Event('uds-layout-change'));
    dimensions = [524, 338];
    frame(1);
    expect(resize).toHaveLastReturnedWith([508, 322]);
    fit.destroy();
    canvas.dispatchEvent(new Event('uds-layout-change'));
    expect(resize).toHaveBeenCalledTimes(2);
  } finally {
    fit.destroy();
    vi.unstubAllGlobals();
  }
});

it('centers the chart without automatic margins consuming expanded height', async () => {
  const { TestBed } = await import('@angular/core/testing');
  const { BarChart } = await import('./bar-chart/bar-chart');
  const fixture = TestBed.createComponent(BarChart);
  fixture.componentRef.setInput('title', 'Revenue');
  fixture.componentRef.setInput('labels', ['North']);
  fixture.componentRef.setInput('values', [1]);
  fixture.detectChanges();
  const canvas = fixture.nativeElement.querySelector('canvas');
  expect(getComputedStyle(canvas).marginTop).toBe('0px');
  expect(getComputedStyle(canvas).marginLeft).toBe('0px');
  expect(getComputedStyle(canvas.parentElement).overflow).toBe('hidden');
  fixture.destroy();
});
