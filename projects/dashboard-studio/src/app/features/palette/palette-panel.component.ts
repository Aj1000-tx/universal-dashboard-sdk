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

  readonly icons: Record<DashboardWidgetType,string> = {
    'statistic-card':'M5 9h14M5 15h14M10 4 8 20M16 4l-2 16',
    'bar-chart':'M5 19v-7M12 19V4M19 19V9',
    'horizontal-bar-chart':'M5 5h7M5 12h14M5 19h10',
    'line-chart':'M3 17 9 10l4 3 8-9M16 4h5v5',
    'area-chart':'M3 19V14L10 6l4 6 7-3v10z',
    'pie-chart':'M10 3a9 9 0 1 0 11 11H10zM14 3v7h7a9 9 0 0 0-7-7',
    'doughnut-chart':'M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8M12 3v5',
    'district-map':'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
    'data-table':'M3 4h18v16H3zM3 10h18M3 15h18M10 10v10',
    'radar-chart':'M12 3 3 10l4 10h10l4-10zM12 3v9l5 8M3 10l9 2 9-2',
    heatmap:'M4 4h16v16H4zM4 12h16M12 4v16M4 4l8 8',
    treemap:'M3 4h18v16H3zM11 4v16M11 12h10',
    'scatter-plot':'M4 4v16h16M9 12h1M12 8h1M15 15h1M18 6h1',
  };
  readonly add = output<DashboardWidgetType>();
  readonly items = WIDGET_PALETTE_ITEMS;

  addWidget(type: DashboardWidgetType): void {
    this.add.emit(type);
  }
}
