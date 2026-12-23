import { Component, effect, input, output, signal } from '@angular/core';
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
  imports: [AppearancePanelComponent, WidgetLayoutEditorComponent, WidgetColorEditorComponent],
  templateUrl: './inspector-panel.component.html',
  styleUrl: './inspector-panel.component.css',
})
export class InspectorPanelComponent {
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
