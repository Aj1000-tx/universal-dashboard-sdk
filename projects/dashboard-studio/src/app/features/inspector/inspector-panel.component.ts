import { MetricPanel } from '../questions/metric-panel';
import { ResultControls, type Ranking } from '../questions/result-controls';
import { questionId } from '../questions/visualization';
import { presets } from '../preview/government';
import { Component, effect, input, output, signal } from '@angular/core';
import {
  DASHBOARD_SIZE_LIMITS, WIDGET_SIZE_LIMITS, WIDGET_SHADOWS, WIDGET_COLOR_KEYS,
  isPixelSize, isWidgetColor, type DashboardWidgetStyle,
} from 'dashboard-sdk';
import type {
  DashboardResponsiveLayout,
  DashboardThemeConfig,
  DashboardThemeMode,
  DashboardWidget,
} from 'dashboard-sdk';
import { AppearancePanelComponent, type ThemeColorChange } from '../appearance/appearance-panel.component';
import {
  WidgetColorEditorComponent,
} from '../visual/widget-color-editor.component';
import {
  WidgetLayoutEditorComponent,
  type WidgetLayoutChange,
} from '../visual/widget-layout-editor.component';
import type {
  DashboardLayoutPatch,
  WidgetColorPatch,
} from '../../state/studio-editor.store';

export interface WidgetPropertyPatch {
  id?: string;
  title?: string;
  visible?: boolean;
}

@Component({
  selector: 'studio-inspector-panel',
  standalone: true,
  imports: [MetricPanel, ResultControls, AppearancePanelComponent, WidgetLayoutEditorComponent, WidgetColorEditorComponent],
  templateUrl: './inspector-panel.component.html',
  styleUrl: './inspector-panel.component.css',
})
export class InspectorPanelComponent {
  readonly categories=input<string[]>([]);
  readonly questionId=questionId;
  readonly ranking=output<Ranking>();
  setRanking(change:Ranking) {
    if(change.limit && change.limit<=200 && !this.selectedWidget()?.sortDirection){
      this.ranking.emit({...change,sortDirection:'desc'});
    } else this.ranking.emit(change);
  }
  readonly presets = Object.entries(presets);
  readonly tab = signal(0);
  readonly filters = output<void>();
  readonly questions = output<void>();
  readonly source = input('');
  readonly selectedWidget = input<DashboardWidget | null>(null);
  readonly dashboardTitle = input.required<string>();
  readonly theme = input<DashboardThemeConfig | undefined>();
  readonly layout = input<DashboardResponsiveLayout | undefined>();
  readonly idError = input<string | null>(null);

  readonly dashboardTitleChange = output<string>();
  readonly patch = output<WidgetPropertyPatch>();
  readonly themeModeChange = output<DashboardThemeMode>();
  readonly themeColorChange = output<ThemeColorChange>();
  readonly themeColorsReset = output<void>();
  readonly layoutChange = output<DashboardLayoutPatch>();
  readonly widgetLayoutChange = output<WidgetLayoutChange>();
  readonly widgetColorChange = output<WidgetColorPatch>();

  readonly widgetStyleChange = output<DashboardWidgetStyle>();
  readonly shadows = WIDGET_SHADOWS;
  readonly colors = WIDGET_COLOR_KEYS;
  readonly dashboardSizes = Object.keys(DASHBOARD_SIZE_LIMITS) as (keyof typeof DASHBOARD_SIZE_LIMITS)[];
  readonly widgetSizes = Object.keys(WIDGET_SIZE_LIMITS) as (keyof typeof WIDGET_SIZE_LIMITS)[];
  readonly dashboardLimits = DASHBOARD_SIZE_LIMITS;
  readonly widgetLimits = WIDGET_SIZE_LIMITS;
  readonly labels = {
    backgroundColor: 'Background', textColor: 'Text', accentColor:'Accent', borderColor: 'Border',
    borderWidth: 'Border width', borderRadius: 'Border radius', padding: 'Padding',
    fontSize: 'Font size', titleFontSize: 'Title font size',
    rowHeight: 'Minimum row height', rowSpacing: 'Row spacing',
  };

  resetDashboardSize(key: keyof typeof DASHBOARD_SIZE_LIMITS): void {
    this.layoutChange.emit({ [key]: null });
  }

  commitSize(
    key: keyof typeof DASHBOARD_SIZE_LIMITS | keyof typeof WIDGET_SIZE_LIMITS,
    field: HTMLInputElement,
    dashboard: boolean,
  ): void {
    const value = field.value === '' ? null : field.valueAsNumber;
    if (dashboard && (key === 'rowHeight' || key === 'rowSpacing' || key === 'padding')) {
      if (field.reportValidity()) this.layoutChange.emit({ [key]: value });
      else field.value = String(this.layout()?.[key] ?? '');
    } else if (key !== 'rowHeight' && key !== 'rowSpacing') {
      if (field.reportValidity()) this.setStyle(key, value);
      else field.value = String(this.selectedWidget()?.style?.[key] ?? '');
    }
  }

  pickerValue(value = ''): string {
    if (/^#[a-f0-9]{3,4}$/i.test(value)) {
      return '#' + value.slice(1, 4).split('').map(c => c + c).join('');
    }
    if (value.startsWith('#')) return value.slice(0, 7);
    const named: Record<string, string> = {
      white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff',
      gray: '#808080', orange: '#ffa500', purple: '#800080', navy: '#000080', teal: '#008080',
    };
    return named[value] ?? '#000000';
  }

  setStyle(key: keyof DashboardWidgetStyle, value: string | number | null): void {
    const style = { ...this.selectedWidget()?.style };
    if (value === null || value === '') delete style[key];
    else if (key === 'shadow') {
      const shadow = WIDGET_SHADOWS.find(s => s === value);
      if (!shadow) return;
      style.shadow = shadow;
    } else if (key === 'backgroundColor' || key === 'textColor' || key === 'accentColor' || key === 'borderColor') {
      if (!isWidgetColor(value)) return;
      style[key] = value;
    } else {
      if (!isPixelSize(value, WIDGET_SIZE_LIMITS[key])) return;
      style[key] = value;
    }
    this.widgetStyleChange.emit(style);
  }

  commitColor(key: typeof WIDGET_COLOR_KEYS[number], field: HTMLInputElement): void {
    const value = field.value.trim();
    if (value && !isWidgetColor(value)) {
      field.setCustomValidity('Use a hex color or a supported name such as navy or transparent.');
      field.reportValidity();
      field.setCustomValidity('');
      field.value = this.selectedWidget()?.style?.[key] ?? '';
      return;
    }
    field.value = value;
    this.setStyle(key, value);
  }

  readonly draftDashboardTitle = signal('');
  readonly draftId = signal('');
  readonly draftTitle = signal('');
  readonly draftVisible = signal(true);

  constructor() {
    effect(() => {
      this.draftDashboardTitle.set(this.dashboardTitle());
    });
    effect(() => {
      const widget = this.selectedWidget();
      this.draftId.set(widget?.id ?? '');
      this.draftTitle.set(widget?.title ?? '');
      this.draftVisible.set(widget?.visible !== false);
    });
  }

  onDashboardTitleInput(value: string): void {
    this.draftDashboardTitle.set(value);
  }

  commitDashboardTitle(): void {
    this.dashboardTitleChange.emit(this.draftDashboardTitle());
  }

  onIdInput(value: string): void {
    this.draftId.set(value);
  }

  onTitleInput(value: string): void {
    this.draftTitle.set(value);
  }

  onVisibleChange(checked: boolean): void {
    this.draftVisible.set(checked);
    this.patch.emit({ visible: checked });
  }

  commitId(): void {
    this.patch.emit({ id: this.draftId() });
  }

  commitTitle(): void {
    this.patch.emit({ title: this.draftTitle() });
  }
}
