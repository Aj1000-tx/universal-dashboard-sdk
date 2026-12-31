import { Component, computed, input, output, signal } from '@angular/core';
import type { DashboardWidget } from 'dashboard-sdk';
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
  readonly widget = input.required<DashboardWidget>();
  readonly colorChange = output<WidgetColorPatch>();

  readonly error = signal<string | null>(null);

  readonly fields = computed<readonly ColorFieldDescriptor[]>(() => {
    const widget = this.widget();
    const series: ColorFieldDescriptor[] = 'values' in widget.binding && /[.]multi\d+$/.test(widget.binding.values)
      ? [{ key:'seriesColors', label:'Series palette (comma-separated)', list:true }] : [];
    switch (widget.type) {
      case 'bar-chart':
      case 'horizontal-bar-chart':
        return [{ key: 'barColors', label: 'Bar colors (comma-separated)', list: true }];
      case 'line-chart':
        return [{ key: 'lineColor', label: 'Line color', list: false }, ...series];
      case 'area-chart':
        return [
          { key: 'lineColor', label: 'Line color', list: false }, ...series,
          { key: 'fillColor', label: 'Fill color', list: false },
        ];
      case 'pie-chart':
      case 'doughnut-chart':
        return [{ key: 'sliceColors', label: 'Slice colors (comma-separated)', list: true }];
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
      this.buildPatch(field, field.key === 'barColors' && colors.length === 1 ? colors[0] : colors),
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
