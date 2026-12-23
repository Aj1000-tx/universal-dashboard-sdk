import { Component, effect, input, output, signal } from '@angular/core';
import type {
  DashboardBreakpoint,
  DashboardBreakpointLayout,
  DashboardResponsiveLayout,
  DashboardThemeColors,
  DashboardThemeConfig,
  DashboardThemeMode,
} from 'dashboard-sdk';
import {
  BREAKPOINT_KEYS,
  THEME_COLOR_KEYS,
  type DashboardLayoutPatch,
  type ThemeColorKey,
} from '../../state/studio-editor.store';

export interface ThemeColorChange {
  readonly key: ThemeColorKey;
  readonly value: string | null;
}

interface BreakpointDraft {
  readonly enabled: boolean;
  readonly minWidth: string;
  readonly columns: string;
}

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const COLOR_TOKEN_LABELS: Readonly<Record<ThemeColorKey, string>> = {
  background: 'Background',
  surface: 'Widget surface',
  text: 'Text',
  mutedText: 'Muted text',
  border: 'Border',
  primary: 'Primary / accent',
  error: 'Error',
};

@Component({
  selector: 'studio-appearance-panel',
  standalone: true,
  templateUrl: './appearance-panel.component.html',
  styleUrl: './appearance-panel.component.css',
})
export class AppearancePanelComponent {
  readonly theme = input<DashboardThemeConfig | undefined>();
  readonly layout = input<DashboardResponsiveLayout | undefined>();

  readonly themeModeChange = output<DashboardThemeMode>();
  readonly themeColorChange = output<ThemeColorChange>();
  readonly themeColorsReset = output<void>();
  readonly layoutChange = output<DashboardLayoutPatch>();

  readonly colorKeys = THEME_COLOR_KEYS;
  readonly breakpointKeys = BREAKPOINT_KEYS;
  readonly colorLabels = COLOR_TOKEN_LABELS;

  readonly draftColumns = signal('');
  readonly draftGap = signal('');
  readonly breakpointDrafts = signal<Record<DashboardBreakpoint, BreakpointDraft>>({
    small: { enabled: false, minWidth: '0', columns: '1' },
    medium: { enabled: false, minWidth: '600', columns: '6' },
    large: { enabled: false, minWidth: '1024', columns: '12' },
  });
  readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      const layout = this.layout();
      this.draftColumns.set(layout?.columns === undefined ? '' : String(layout.columns));
      this.draftGap.set(layout?.gap ?? '');
      const breakpoints = layout?.breakpoints;
      this.breakpointDrafts.set({
        small: this.breakpointDraft(breakpoints?.small, '0', '1'),
        medium: this.breakpointDraft(breakpoints?.medium, '600', '6'),
        large: this.breakpointDraft(breakpoints?.large, '1024', '12'),
      });
    });
  }

  activeMode(): DashboardThemeMode {
    return this.theme()?.mode ?? 'light';
  }

  colorValue(key: ThemeColorKey): string {
    return this.theme()?.colors?.[key] ?? '';
  }

  colorPickerValue(key: ThemeColorKey): string {
    return this.toHex(this.colorValue(key)) ?? '#000000';
  }

  isHexColor(value: string): boolean {
    return this.toHex(value) !== null;
  }

  onColorPickerInput(key: ThemeColorKey, value: string): void {
    this.error.set(null);
    this.themeColorChange.emit({ key, value });
  }

  onColorTextCommit(key: ThemeColorKey, value: string): void {
    this.error.set(null);
    const trimmed = value.trim();
    this.themeColorChange.emit({ key, value: trimmed === '' ? null : trimmed });
  }

  onClearColor(key: ThemeColorKey): void {
    this.error.set(null);
    this.themeColorChange.emit({ key, value: null });
  }

  onColumnsCommit(value: string): void {
    this.draftColumns.set(value);
    const trimmed = value.trim();
    if (trimmed === '') {
      this.error.set(null);
      this.layoutChange.emit({ columns: null });
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      this.error.set('Grid columns must be a positive whole number.');
      return;
    }
    this.error.set(null);
    this.layoutChange.emit({ columns: parsed });
  }

  onGapCommit(value: string): void {
    this.draftGap.set(value);
    const trimmed = value.trim();
    this.error.set(null);
    this.layoutChange.emit({ gap: trimmed === '' ? null : trimmed });
  }

  onBreakpointDraftChange(breakpoint: DashboardBreakpoint, field: 'minWidth' | 'columns', value: string): void {
    this.breakpointDrafts.update((drafts) => ({
      ...drafts,
      [breakpoint]: { ...drafts[breakpoint], [field]: value },
    }));
  }

  onBreakpointToggle(breakpoint: DashboardBreakpoint, enabled: boolean): void {
    if (enabled) {
      this.applyBreakpoint(breakpoint);
    } else {
      this.error.set(null);
      this.layoutChange.emit({ breakpoints: { [breakpoint]: null } });
    }
  }

  applyBreakpoint(breakpoint: DashboardBreakpoint): void {
    const draft = this.breakpointDrafts()[breakpoint];
    const minWidth = Number(draft.minWidth.trim());
    const columns = Number(draft.columns.trim());
    if (
      draft.minWidth.trim() === '' ||
      draft.columns.trim() === '' ||
      !Number.isFinite(minWidth) ||
      minWidth < 0 ||
      !Number.isSafeInteger(columns) ||
      columns <= 0
    ) {
      this.error.set('Breakpoint requires a non-negative minWidth (px) and positive whole-number columns.');
      return;
    }
    this.error.set(null);
    this.layoutChange.emit({ breakpoints: { [breakpoint]: { minWidth, columns } } });
  }

  private toHex(value: string): string | null {
    const trimmed = value.trim();
    if (!HEX_COLOR.test(trimmed)) return null;
    if (trimmed.length === 4) {
      return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
    }
    return trimmed;
  }

  private breakpointDraft(
    value: DashboardBreakpointLayout | undefined,
    defaultMinWidth: string,
    defaultColumns: string,
  ): BreakpointDraft {
    return value
      ? { enabled: true, minWidth: String(value.minWidth), columns: String(value.columns) }
      : { enabled: false, minWidth: defaultMinWidth, columns: defaultColumns };
  }
}
