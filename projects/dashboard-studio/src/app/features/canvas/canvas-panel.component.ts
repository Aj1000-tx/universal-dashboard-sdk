import { Component, computed, input, output } from '@angular/core';
import { DashboardRenderer, type DashboardConfig, type DashboardData, type DashboardFilterValues } from 'dashboard-sdk';
import type { DashboardWidget } from 'dashboard-sdk';
import type { StudioPreviewBreakpoint } from '../../state/studio-editor.store';

interface PreviewBreakpointOption {
  readonly id: StudioPreviewBreakpoint;
  readonly label: string;
  readonly width: number | null;
}

const PREVIEW_BREAKPOINT_OPTIONS: readonly PreviewBreakpointOption[] = [
  { id: 'auto', label: 'Automatic', width: null },
  { id: 'large', label: 'Desktop', width: 1200 },
  { id: 'medium', label: 'Tablet', width: 768 },
  { id: 'small', label: 'Mobile', width: 375 },
];

@Component({
  selector: 'studio-canvas-panel',
  standalone: true,
  imports: [DashboardRenderer],
  templateUrl: './canvas-panel.component.html',
  styleUrl: './canvas-panel.component.css',
})
export class CanvasPanelComponent {
  readonly widgets = input.required<readonly DashboardWidget[]>();
  readonly selectedWidgetId = input<string | null>(null);
  readonly config = input.required<DashboardConfig>();
  readonly previewData = input.required<DashboardData>();
  readonly filterValues = input<DashboardFilterValues>({});
  readonly previewBreakpoint = input<StudioPreviewBreakpoint>('auto');

  readonly filterValuesChange = output<DashboardFilterValues>();
  readonly previewBreakpointChange = output<StudioPreviewBreakpoint>();

  readonly select = output<string>();
  readonly remove = output<string>();
  readonly duplicate = output<string>();
  readonly moveUp = output<string>();
  readonly moveDown = output<string>();

  readonly breakpointOptions = PREVIEW_BREAKPOINT_OPTIONS;
  readonly previewWidth = computed(
    () => PREVIEW_BREAKPOINT_OPTIONS.find((option) => option.id === this.previewBreakpoint())?.width ?? null,
  );

  isSelected(id: string): boolean {
    return this.selectedWidgetId() === id;
  }

  trackById(_index: number, widget: DashboardWidget): string {
    return widget.id;
  }
}
