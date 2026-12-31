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

// Chart.js may initialize before a grid track is measurable. Coalesce layout and data changes.
export class ChartFit {
  private observer?: ResizeObserver;
  private frame?: number;
  private canvas?: HTMLCanvasElement;
  constructor(private resize: () => void) {}
  mount(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      this.observer = new ResizeObserver(this.schedule);
      this.observer.observe(canvas.parentElement);
    }
    this.schedule();
  }
  schedule = () => {
    if (!this.canvas || this.frame !== undefined || typeof requestAnimationFrame === 'undefined') return;
    this.frame = requestAnimationFrame(() => {
      this.frame = undefined;
      const box = this.canvas?.parentElement;
      if (box && box.clientWidth > 0 && box.clientHeight > 0) this.resize();
    });
  };
  destroy() {
    this.observer?.disconnect();
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.canvas = undefined;
  }
}
