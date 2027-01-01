import { Details } from './features/questions/details';
import { platformBase } from './backend-status';
import { connectedTemplate, template, titles } from './features/preview/government';
import { DashboardLibrary } from './features/dashboards/library';
import { FiltersComponent } from './features/filters/filters.component';
import { DynamicOptions } from './features/filters/dynamic-options';
import { QuestionsComponent } from './features/questions/questions.component';
import { LiveQuestions } from './features/questions/live-questions';
import { SourcesComponent } from './features/sources/sources.component';
import { BackendStatus } from './backend-status';
import { Component, computed, signal, viewChild } from '@angular/core';
import {
  migrateDashboardConfig,
  validateDashboardConfig,
  type DashboardConfig,
  type DashboardConfigValidationIssue,
  type DashboardConfigValidationResult,
  type DashboardThemeMode,
  type DashboardWidgetType,
} from 'dashboard-sdk';
import type { ThemeColorChange } from './features/appearance/appearance-panel.component';
import { CanvasPanelComponent } from './features/canvas/canvas-panel.component';
import { DiagnosticsPanelComponent } from './features/diagnostics/diagnostics-panel.component';
import { InspectorPanelComponent, type WidgetPropertyPatch } from './features/inspector/inspector-panel.component';
import { PalettePanelComponent } from './features/palette/palette-panel.component';
import type { WidgetLayoutChange } from './features/visual/widget-layout-editor.component';
import {
  StudioEditorStore,
  type DashboardLayoutPatch,
  type StudioPreviewBreakpoint,
  type WidgetColorPatch,
} from './state/studio-editor.store';

type StudioPanel = 'palette' | 'canvas' | 'inspector';

interface ImportState {
  readonly status: 'idle' | 'success' | 'error';
  readonly message: string;
  readonly issues: readonly DashboardConfigValidationIssue[];
}

@Component({
  selector: 'studio-editor',
  host: {
    '(document:keydown.escape)': 'dismiss($event)',
    '(document:pointerdown)': 'outside($event)'
  },
  standalone: true,
  providers: [LiveQuestions, DynamicOptions],
  imports: [Details, DashboardLibrary, FiltersComponent, QuestionsComponent, SourcesComponent, BackendStatus, PalettePanelComponent, CanvasPanelComponent, InspectorPanelComponent, DiagnosticsPanelComponent],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  readonly categories=computed(()=>{
    const w=this.store.selectedWidget();
    if(!w || (w.type!=='pie-chart' && w.type!=='doughnut-chart'))return [];
    const data=w.binding.labels.split('.').reduce<unknown>((o,k)=>
      o && typeof o==='object' && Object.hasOwn(o,k)?Reflect.get(o,k):undefined,this.live.data());
    return Array.isArray(data)?data.map(String):[];
  });
  readonly titles = titles;
  readonly executive = signal(false);
  readonly loadingTemplate = signal(false);
  private readonly base = platformBase();
  async start(index:number, gallery:HTMLDialogElement) {
    if(this.loadingTemplate()) return;
    if(this.store.dirty() && !confirm('Replace unsaved changes with a fresh dashboard?')) return;
    let config=template(index);
    if(index!==3){
      this.loadingTemplate.set(true);
      try {
        const response=await fetch(this.base+'/api/demo/government',{signal:AbortSignal.timeout(3000)});
        if(response.ok) config=connectedTemplate(index,await response.json());
      } catch {
        // An unavailable local demo server leaves the explicitly labelled sample intact.
      } finally { this.loadingTemplate.set(false); }
    }
    if(!gallery.open) return;
    this.onNewDashboard();
    this.store.applyImportedConfig(config);
    this.setActivePanel('canvas');
    this.propertiesOpen.set(false);
    gallery.close();
  }
  readonly paletteOpen = signal(false);
  private readonly inspector = viewChild(InspectorPanelComponent);
  inspectWidget(id:string,tab:number) {
    this.store.selectWidget(id);
    this.inspector()?.tab.set(tab);
    this.paletteOpen.set(false);
    this.setActivePanel('inspector');
    document.querySelector('.studio-inspector')?.scrollTo?.(0,0);
  }
  dismiss(event:Event) {
    if ((event.target as Element)?.closest?.('dialog')) return;
    this.paletteOpen.set(false);
    this.propertiesOpen.set(false);
    document.querySelector('.more-tools')?.removeAttribute('open');
    this.activePanel.set('canvas');
  }
  outside(event:Event) {
    const element=event.target as Element;
    if (!element.closest?.('.more-tools')) document.querySelector('.more-tools')?.removeAttribute('open');
    if (!element.closest?.('.studio-palette,#add-widget')) this.paletteOpen.set(false);
    if (!element.closest?.('.studio-inspector,.panel-switch,.card-tools,.frame,.widget-card,dialog,.studio-toolbar-actions'))
      this.propertiesOpen.set(false);
  }
  readonly propertiesOpen = signal(false);
  readonly sourcesOpen = signal(false);
  readonly activePanel = signal<StudioPanel>('canvas');
  readonly inspectorError = signal<string | null>(null);
  readonly importState = signal<ImportState>({ status: 'idle', message: '', issues: [] });
  readonly exportNotice = signal<string | null>(null);
  readonly filtersOpen = signal(false);
  readonly questionsOpen = signal(false);

  constructor(readonly store: StudioEditorStore, readonly live: LiveQuestions, readonly options: DynamicOptions) {}

  readonly validation = computed<DashboardConfigValidationResult>(() => validateDashboardConfig(this.store.config()));
  readonly selectedTitle = computed(() => this.store.selectedWidget()?.title ?? '(none)');
  readonly exportJson = computed(() => JSON.stringify(this.exportConfig(), null, 2));
  readonly hasErrors = computed(() => this.validation().issues.some((i) => i.severity === 'error'));

  setActivePanel(panel: StudioPanel): void {
    this.activePanel.set(panel);
    if (panel === 'inspector') this.propertiesOpen.set(true);
  }

  showExport() {
    this.setActivePanel('inspector');
    requestAnimationFrame(() => document.querySelector('.export-section')?.scrollIntoView({block:'start'}));
  }

  onNewDashboard(): void {
    this.inspectorError.set(null);
    this.importState.set({ status: 'idle', message: '', issues: [] });
    this.exportNotice.set(null);
    this.store.newDashboard();
  }

  onAddWidget(type: DashboardWidgetType): void {
    this.inspectorError.set(null);
    this.store.addWidget(type);
    this.paletteOpen.set(false);
    this.activePanel.set('canvas');
  }

  onDashboardTitleChange(title: string): void {
    this.store.updateDashboardTitle(title);
  }

  onThemeModeChange(mode: DashboardThemeMode): void {
    this.store.setThemeMode(mode);
  }

  onThemeColorChange(change: ThemeColorChange): void {
    this.store.setThemeColor(change.key, change.value);
  }

  onThemeColorsReset(): void {
    this.store.resetThemeColors();
  }

  onLayoutChange(patch: DashboardLayoutPatch): void {
    this.store.updateDashboardLayout(patch);
  }

  onWidgetLayoutChange(change: WidgetLayoutChange): void {
    if (change.preset) this.store.resizePreset(change.widgetId, change.target, ...change.preset);
    else this.store.updateWidgetLayout(change.widgetId, change.target, change.placement);
  }

  onWidgetColorChange(patch: WidgetColorPatch): void {
    const widgetId = this.store.selectedWidgetId();
    if (widgetId) {
      this.store.updateWidgetColors(widgetId, patch);
    }
  }

  onPreviewBreakpointChange(breakpoint: StudioPreviewBreakpoint): void {
    this.store.setPreviewBreakpoint(breakpoint);
  }

  onWidgetPatch(patch: WidgetPropertyPatch): void {
    const result = this.store.updateSelectedWidget(patch);
    if (!result && patch.id !== undefined) {
      const selected = this.store.selectedWidget();
      const nextId = patch.id.trim();
      if (!nextId) {
        this.inspectorError.set('Widget ID cannot be empty.');
        return;
      }
      if (selected && nextId !== selected.id && this.store.widgets().some((w) => w.id === nextId)) {
        this.inspectorError.set(`Widget ID "${nextId}" is already used.`);
        return;
      }
    }
    this.inspectorError.set(null);
  }

  async onImportFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      this.importJsonText(text, file.name);
    } finally {
      // allow re-selecting the same file
      if (input) input.value = '';
    }
  }

  importJsonText(text: string, sourceName = 'pasted JSON'): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unknown parse error.';
      this.importState.set({
        status: 'error',
        message: `Could not read ${sourceName}: invalid JSON. ${detail}. The current draft was not changed.`,
        issues: [],
      });
      return;
    }

    // Safe default: diagnose only. Never move/strip unknown properties automatically.
    const migrated = migrateDashboardConfig(parsed);
    if (!migrated.config || !migrated.valid) {
      this.importState.set({
        status: 'error',
        message: `Import blocked for ${sourceName}. Fix the issues below (unknown properties use the default "diagnose" policy and were not moved/stripped). The current draft was not changed.`,
        issues: migrated.issues,
      });
      return;
    }

    this.live.states.set({});
    this.store.applyImportedConfig(migrated.config);
    this.inspectorError.set(null);
    this.exportNotice.set(null);
    this.importState.set({
      status: 'success',
      message: `Imported ${sourceName} successfully. ${migrated.changedPaths.length > 0 ? `Migration recorded ${migrated.changedPaths.length} change(s).` : 'No migration changes were needed.'}`,
      issues: migrated.issues,
    });
  }

  exportValidConfig(): void {
    const result = this.validation();
    if (result.issues.some((issue) => issue.severity === 'error')) {
      this.exportNotice.set('Valid export blocked: fix validation errors first. You can still download a draft with warnings.');
      return;
    }
    const warningCount = result.issues.filter((issue) => issue.severity === 'warning').length;
    this.downloadJson(this.exportJson(), 'dashboard-config.json');
    this.exportNotice.set(warningCount > 0
      ? `Exported valid JSON with ${warningCount} warning(s). Review warnings (including credential warnings) before sharing.`
      : 'Exported valid JSON.');
  }

  exportDraftConfig(): void {
    const result = this.validation();
    this.downloadJson(this.exportJson(), 'dashboard-config.draft.json');
    const errorCount = result.issues.filter((issue) => issue.severity === 'error').length;
    this.exportNotice.set(
      errorCount > 0
        ? `Draft downloaded with ${errorCount} validation error(s). This draft may be rejected by strict consumers; fix errors before valid export.`
        : 'Draft downloaded. Review warnings before sharing.',
    );
  }

  async copyJson(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.exportJson());
      this.exportNotice.set('JSON copied to clipboard.');
    } catch {
      this.exportNotice.set('Copy failed in this browser context. Use Download JSON instead.');
    }
  }

  onIssueSelect(issue: DashboardConfigValidationIssue): void {
    const widgetIndex = this.widgetIndexFromPath(issue.path);
    if (widgetIndex !== null) {
      this.store.selectWidgetByIndex(widgetIndex);
      this.activePanel.set('inspector');
      return;
    }
    if (issue.path === '/title' || issue.path.startsWith('/')) {
      this.activePanel.set('inspector');
    }
  }

  validateNow(): void {
    // validation() is computed from config; this action makes intent explicit and surfaces status.
    const result = this.validation();
    const errors = result.issues.filter((i) => i.severity === 'error').length;
    const warnings = result.issues.filter((i) => i.severity === 'warning').length;
    this.exportNotice.set(`Validation refreshed: ${errors} error(s), ${warnings} warning(s).`);
  }

  private exportConfig(): DashboardConfig {
    return { ...this.store.config(), schemaVersion: 1 };
  }

  private widgetIndexFromPath(path: string): number | null {
    const match = /^\/widgets\/(\d+)(?:\/|$)/.exec(path);
    if (!match) return null;
    const index = Number(match[1]);
    return Number.isInteger(index) ? index : null;
  }

  private downloadJson(content: string, fileName: string): void {
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    URL.revokeObjectURL(url);
  }
}
