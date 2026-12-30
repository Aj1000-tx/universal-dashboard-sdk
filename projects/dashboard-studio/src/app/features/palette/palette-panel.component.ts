import { Component, output } from '@angular/core';
import type { DashboardWidgetType } from 'dashboard-sdk';
import { WIDGET_PALETTE_ITEMS } from '../../state/studio-editor.store';

@Component({
  selector: 'studio-palette-panel',
  standalone: true,
  templateUrl: './palette-panel.component.html',
  styleUrl: './palette-panel.component.css',
})
export class PalettePanelComponent {
  readonly dragging = output<DashboardWidgetType | null>();

  startDrag(event: DragEvent, type: DashboardWidgetType): void {
    if (!event.dataTransfer) return;
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData('application/x-dashboard-widget', type);
    this.dragging.emit(type);
  }

  readonly add = output<DashboardWidgetType>();
  readonly items = WIDGET_PALETTE_ITEMS;

  addWidget(type: DashboardWidgetType): void {
    this.add.emit(type);
  }
}
