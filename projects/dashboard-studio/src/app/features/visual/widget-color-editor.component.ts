import { Component, computed, input, output, signal } from '@angular/core';
import { dashboardSliceColors, normalizeChartPalette, type DashboardWidget } from 'dashboard-sdk';
import type { WidgetColorPatch } from '../../state/studio-editor.store';

type ColorFieldKey = 'seriesColors' | 'barColors' | 'lineColor' | 'fillColor' | 'sliceColors' | 'colors' | 'noDataColor';

interface ColorFieldDescriptor {
  readonly key: ColorFieldKey;
  readonly label: string;
  readonly list: boolean;
}

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

@Component({
  selector: 'studio-widget-color-editor',
  standalone: true,
  templateUrl: './widget-color-editor.component.html',
  styleUrl: './widget-color-editor.component.css',
})
export class WidgetColorEditorComponent {
  readonly categories = input<string[]>([]);
  readonly palettes = [
    { name: 'Government Navy', colors: dashboardSliceColors([], 6) },
    { name: 'Executive Teal', colors: ['#115E59','#0D9488','#2DD4BF','#0369A1','#38BDF8','#164E63'] },
    { name: 'Tricolor Civic', colors: ['#EA580C','#1E3A8A','#15803D','#F59E0B','#2563EB','#65A30D'] },
    { name: 'Vibrant Categorical', colors: ['#4338CA','#0891B2','#F43F5E','#84CC16','#F59E0B','#A855F7'] },
  ];
  readonly paletteColors = computed(() => {
    const w = normalizeChartPalette(this.widget());
    switch (w.type) {
      case 'bar-chart':
      case 'horizontal-bar-chart':
        if (w.barColors) return typeof w.barColors === 'string' ? [w.barColors] : w.barColors;
        break;
      case 'line-chart':
      case 'area-chart':
        if (w.seriesColors?.length) return w.seriesColors;
        if (w.lineColor) return [w.lineColor];
        break;
      case 'pie-chart':
      case 'doughnut-chart':
        return w.sliceColors?.length ? w.sliceColors : dashboardSliceColors([], this.categories().length || 6);
      default: return [];
    }
    return /[.]multi\d+$/.test(w.binding.values) ? this.palettes[0].colors : ['#1E3A8A'];
  });

  applyPalette(field: ColorFieldDescriptor, colors: string[]) {
    this.error.set(null);
    this.colorChange.emit(this.buildPatch(field, [...colors]));
  }

  changeColor(field: ColorFieldDescriptor, index: number, value: string) {
    this.applyPalette(field, this.paletteColors().map((color, i) => i === index ? value : color));
  }

  addColor(field: ColorFieldDescriptor) {
    const colors = this.paletteColors();
    const used = new Set(colors.map(color => this.hex(color).toLowerCase()));
    const next = dashboardSliceColors([], used.size + 1).find(color => !used.has(color.toLowerCase()));
    if (next) this.applyPalette(field, [...colors, next]);
  }

  removeColor(field: ColorFieldDescriptor, index: number) {
    const colors = this.paletteColors();
    if (colors.length > 1) this.applyPalette(field, colors.filter((_, i) => i !== index));
  }

  moveColor(field: ColorFieldDescriptor, index: number, delta: number) {
    const colors = [...this.paletteColors()];
    const target = index + delta;
    if (target < 0 || target >= colors.length) return;
    [colors[index], colors[target]] = [colors[target], colors[index]];
    this.applyPalette(field, colors);
  }

  hint(field: ColorFieldDescriptor, index: number) {
    if (field.key === 'sliceColors') return this.categories()[index] || 'Slice ' + (index + 1);
    return (field.key === 'barColors' ? 'Bar ' : 'Series ') + (index + 1);
  }

  readonly widget = input.required<DashboardWidget>();
  readonly colorChange = output<WidgetColorPatch>();

  readonly error = signal<string | null>(null);

  readonly fields = computed<readonly ColorFieldDescriptor[]>(() => {
    const widget = this.widget();
    const series: ColorFieldDescriptor[] = [{ key:'seriesColors', label:'Series colors', list:true }];
    switch (widget.type) {
      case 'bar-chart':
      case 'horizontal-bar-chart':
        return [{ key: 'barColors', label: 'Bar colors', list: true }];
      case 'line-chart':
        return [...series];
      case 'area-chart':
        return [
          ...series,
          { key: 'fillColor', label: 'Fill color', list: false },
        ];
      case 'pie-chart':
      case 'doughnut-chart':
        return [{ key: 'sliceColors', label: 'Slice colors', list: true }];
      case 'heatmap':
      case 'treemap':
        return [{ key: 'colors', label: 'Palette colors (comma-separated)', list: true }];
      case 'district-map':
        return [
          { key: 'colors', label: 'Palette colors (comma-separated)', list: true },
          { key: 'noDataColor', label: 'No-data color', list: false },
        ];
      default:
        return [];
    }
  });

  fieldValue(field: ColorFieldDescriptor): string {
    const raw = (this.widget() as unknown as Record<string, unknown>)[field.key];
    if (Array.isArray(raw)) return raw.join(', ');
    return typeof raw === 'string' ? raw : '';
  }

  fieldPickerValue(field: ColorFieldDescriptor): string {
    const firstColor = this.fieldValue(field).split(',')[0]?.trim() ?? '';
    return this.hex(firstColor);
  }

  hex(firstColor: string): string {
    if (!HEX_COLOR.test(firstColor)) return '#2563eb';
    if (firstColor.length === 4) {
      return `#${firstColor[1]}${firstColor[1]}${firstColor[2]}${firstColor[2]}${firstColor[3]}${firstColor[3]}`;
    }
    return firstColor;
  }

  onPickerInput(field: ColorFieldDescriptor, value: string): void {
    this.error.set(null);
    this.colorChange.emit(this.buildPatch(field, field.list ? [value] : value));
  }

  onTextCommit(field: ColorFieldDescriptor, raw: string): void {
    const trimmed = raw.trim();
    if (trimmed === '') {
      this.error.set(null);
      this.colorChange.emit(this.buildPatch(field, null));
      return;
    }

    if (!field.list) {
      this.error.set(null);
      this.colorChange.emit(this.buildPatch(field, trimmed));
      return;
    }

    const colors = trimmed.split(',').map((color) => color.trim());
    if (colors.some((color) => color === '')) {
      this.error.set('Separate colors with commas and remove empty entries.');
      return;
    }
    this.error.set(null);
    this.colorChange.emit(
      this.buildPatch(field, colors),
    );
  }

  onClear(field: ColorFieldDescriptor): void {
    this.error.set(null);
    this.colorChange.emit(this.buildPatch(field, null));
  }

  private buildPatch(
    field: ColorFieldDescriptor,
    value: string | string[] | null,
  ): WidgetColorPatch {
    return { [field.key]: value } as WidgetColorPatch;
  }
}
