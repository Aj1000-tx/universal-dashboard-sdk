export const slicePalette = [
  '#1E3A8A',
  '#0D9488',
  '#D97706',
  '#15803D',
  '#4F46E5',
  '#64748B',
  '#BE185D',
  '#0284C7',
];

export function sliceColors(colors: string[], count: number) {
  const used = new Set<string>();
  const key = (value: string) =>
    value
      .trim()
      .toLowerCase()
      .replace(/^#([a-f0-9])([a-f0-9])([a-f0-9])$/, '#$1$1$2$2$3$3');
  return Array.from({ length: count }, (_, i) => {
    let color = colors[i];
    if (!color || used.has(key(color))) {
      color =
        slicePalette.find((v) => !used.has(key(v)) && !colors.some((c) => key(c) === key(v))) ??
        slicePalette.find((v) => !used.has(key(v))) ??
        '#' + ((i * 0x9e3779) % 0x1000000).toString(16).padStart(6, '0');
    }
    used.add(key(color));
    return color;
  });
}

// Some viewport emulators change DPR without firing any DOM event. Share a
// single fallback check across charts, with no layout reads or idle redraws.
const resolutionListeners = new Set<() => void>();
let query: MediaQueryList | undefined;
let timer: number | undefined;
let ratio: number;

function watchResolution() {
  query?.removeEventListener('change', resolutionChanged);
  ratio = window.devicePixelRatio;
  query = window.matchMedia?.(`(resolution: ${ratio}dppx)`);
  query?.addEventListener('change', resolutionChanged);
}

function resolutionChanged() {
  watchResolution();
  resolutionListeners.forEach(notify => notify());
}

function subscribeResolution(notify: () => void) {
  resolutionListeners.add(notify);
  if (resolutionListeners.size === 1) {
    watchResolution();
    timer = window.setInterval(() => {
      if (ratio !== window.devicePixelRatio) resolutionChanged();
    }, 250);
  }
  return () => {
    resolutionListeners.delete(notify);
    if (!resolutionListeners.size) {
      window.clearInterval(timer);
      query?.removeEventListener('change', resolutionChanged);
      query = undefined;
    }
  };
}

// Chart.js may initialize before a grid track is measurable. Coalesce layout and data changes.
export class ChartFit {
  private observer?: ResizeObserver;
  private frame?: number;
  private canvas?: HTMLCanvasElement;
  private viewport?: VisualViewport;
  private unsubscribeResolution?: () => void;
  private zoomPending = false;

  constructor(private resize: () => void, private redraw: () => void) {}

  mount(canvas: HTMLCanvasElement) {
    if (this.canvas) this.destroy();
    this.canvas = canvas;
    canvas.addEventListener('uds-layout-change', this.schedule);
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      this.observer = new ResizeObserver(this.schedule);
      this.observer.observe(canvas.parentElement);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.onZoom);
      this.viewport = window.visualViewport ?? undefined;
      this.viewport?.addEventListener('resize', this.onZoom);
      this.unsubscribeResolution = subscribeResolution(this.onZoom);
    }
    this.schedule();
  }

  private onZoom = () => {
    this.zoomPending = true;
    this.schedule();
  };

  schedule = () => {
    if (!this.canvas || this.frame !== undefined || typeof requestAnimationFrame === 'undefined') return;
    this.frame = requestAnimationFrame(() => {
      this.frame = undefined;
      const box = this.canvas?.parentElement;
      if (!box || !box.clientWidth || !box.clientHeight) return;
      const zoom = this.zoomPending;
      this.zoomPending = false;
      // Chart.js caches its resolved DPR. Refresh that cache before resize
      // reads it, otherwise the backing buffer can lag one zoom step behind.
      if (zoom) this.redraw();
      this.resize();
    });
  };

  destroy() {
    this.canvas?.removeEventListener('uds-layout-change', this.schedule);
    this.observer?.disconnect();
    this.observer = undefined;
    if (typeof window !== 'undefined') window.removeEventListener('resize', this.onZoom);
    this.viewport?.removeEventListener('resize', this.onZoom);
    this.unsubscribeResolution?.();
    this.viewport = undefined;
    this.unsubscribeResolution = undefined;
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.zoomPending = false;
    this.canvas = undefined;
  }
}
