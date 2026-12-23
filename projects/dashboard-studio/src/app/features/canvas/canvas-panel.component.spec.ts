import { TestBed } from '@angular/core/testing';
import { DashboardRenderer, type DashboardConfig } from 'dashboard-sdk';
import { vi } from 'vitest';
import { CanvasPanelComponent } from './canvas-panel.component';
import { DEFAULT_PREVIEW_DATA } from '../preview/default-preview-data';

const CONFIG: DashboardConfig = {
  schemaVersion: 1,
  title: 'Preview',
  widgets: [{ id: 'kpi', type: 'statistic-card', title: 'KPI', binding: { value: 'summary.value' } }],
};

describe('CanvasPanelComponent preview breakpoints', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<CanvasPanelComponent>>;
  let component: CanvasPanelComponent;

  beforeEach(async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
    await TestBed.configureTestingModule({
      imports: [CanvasPanelComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(CanvasPanelComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('widgets', CONFIG.widgets);
    fixture.componentRef.setInput('config', CONFIG);
    fixture.componentRef.setInput('previewData', DEFAULT_PREVIEW_DATA);
    fixture.detectChanges();
  });

  it('offers automatic, desktop, tablet, and mobile preview options', () => {
    const root = fixture.nativeElement as HTMLElement;
    const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('.breakpoint-btn'));
    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      'Automatic', 'Desktop', 'Tablet', 'Mobile',
    ]);
    expect(root.querySelector('.preview-surface')?.getAttribute('style') ?? '').not.toContain('max-width');
  });

  it('constrains the live SDK renderer width when a device preview is selected', () => {
    const breakpointSpy = vi.fn();
    component.previewBreakpointChange.subscribe(breakpointSpy);

    const root = fixture.nativeElement as HTMLElement;
    const mobileButton = Array.from(root.querySelectorAll<HTMLButtonElement>('.breakpoint-btn'))
      .find((button) => button.textContent?.trim() === 'Mobile')!;
    mobileButton.click();
    fixture.componentRef.setInput('previewBreakpoint', 'small');
    fixture.detectChanges();

    expect(breakpointSpy).toHaveBeenCalledWith('small');
    expect(root.querySelector<HTMLElement>('.preview-surface')?.style.maxWidth).toBe('375px');
    expect(root.querySelector('uds-dashboard-renderer')).toBeTruthy();
  });

  it('passes the live config directly to DashboardRenderer', () => {
    const renderer = fixture.debugElement.query((debugEl) => debugEl.componentInstance instanceof DashboardRenderer);
    expect(renderer).toBeTruthy();
    expect((renderer.componentInstance as DashboardRenderer).config()).toBe(CONFIG);
  });
});
