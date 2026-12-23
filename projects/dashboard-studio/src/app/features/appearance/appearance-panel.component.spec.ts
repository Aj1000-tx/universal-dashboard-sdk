import { TestBed } from '@angular/core/testing';
import type { DashboardThemeMode } from 'dashboard-sdk';
import { vi } from 'vitest';
import { AppearancePanelComponent } from './appearance-panel.component';

describe('AppearancePanelComponent', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<AppearancePanelComponent>>;
  let component: AppearancePanelComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppearancePanelComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(AppearancePanelComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('theme', { mode: 'light', colors: { primary: '#2563eb', background: 'rgba(0,0,0,0.1)' } });
    fixture.componentRef.setInput('layout', { columns: 12, gap: '1rem' });
    fixture.detectChanges();
  });

  it('shows theme mode, color tokens, and layout values from DashboardConfig', () => {
    const root = fixture.nativeElement as HTMLElement;
    const inputs = Array.from(root.querySelectorAll<HTMLInputElement>('input'));

    expect(root.querySelectorAll('.choice-btn.active')[0].textContent?.trim()).toBe('Light');
    expect(inputs.some((input) => input.value === '#2563eb')).toBe(true);
    expect(inputs.some((input) => input.value === 'rgba(0,0,0,0.1)')).toBe(true);
    expect(root.textContent).toContain('CSS color');
    expect(root.querySelector<HTMLInputElement>('input[type="number"]')?.value).toBe('12');
  });

  it('emits theme mode and color changes without mutating inputs', () => {
    const modeSpy = vi.fn();
    const colorSpy = vi.fn();
    const resetSpy = vi.fn();
    component.themeModeChange.subscribe(modeSpy);
    component.themeColorChange.subscribe(colorSpy);
    component.themeColorsReset.subscribe(resetSpy);

    const root = fixture.nativeElement as HTMLElement;
    const darkButton = Array.from(root.querySelectorAll<HTMLButtonElement>('.button-row .choice-btn'))
      .find((button) => button.textContent?.trim() === 'Dark')!;
    darkButton.click();
    expect(modeSpy).toHaveBeenCalledWith('dark' satisfies DashboardThemeMode);

    const primaryText = root.querySelector<HTMLInputElement>('input[aria-label="Primary / accent color value"]')!;
    primaryText.value = '#60a5fa';
    primaryText.dispatchEvent(new Event('change'));
    expect(colorSpy).toHaveBeenCalledWith({ key: 'primary', value: '#60a5fa' });

    const clearButton = root.querySelector<HTMLButtonElement>('button[aria-label="Clear Background"]')!;
    clearButton.click();
    expect(colorSpy).toHaveBeenCalledWith({ key: 'background', value: null });

    Array.from(root.querySelectorAll<HTMLButtonElement>('.text-btn'))
      .find((button) => button.textContent?.trim() === 'Reset tokens')!.click();
    expect(resetSpy).toHaveBeenCalledTimes(1);
  });

  it('emits layout columns, gap, and breakpoint changes', () => {
    const layoutSpy = vi.fn();
    component.layoutChange.subscribe(layoutSpy);

    const root = fixture.nativeElement as HTMLElement;
    const columnsInput = root.querySelector<HTMLInputElement>('input[type="number"]')!;
    columnsInput.value = '8';
    columnsInput.dispatchEvent(new Event('change'));
    expect(layoutSpy).toHaveBeenCalledWith({ columns: 8 });

    const gapInput = root.querySelector<HTMLInputElement>('input[placeholder="1rem"]')!;
    gapInput.value = '2rem';
    gapInput.dispatchEvent(new Event('change'));
    expect(layoutSpy).toHaveBeenCalledWith({ gap: '2rem' });

    const mediumCheckbox = Array.from(root.querySelectorAll<HTMLInputElement>('.breakpoint-row input[type="checkbox"]'))[1];
    mediumCheckbox.checked = false;
    mediumCheckbox.dispatchEvent(new Event('change'));
    expect(layoutSpy).toHaveBeenCalledWith({ breakpoints: { medium: null } });
  });

  it('renders cleanly with no theme or layout configured (default v1 config)', () => {
    fixture.componentRef.setInput('theme', undefined);
    fixture.componentRef.setInput('layout', undefined);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('.color-row').length).toBe(7);
    expect(root.querySelector<HTMLInputElement>('input[type="number"]')?.value).toBe('');
    expect(root.querySelectorAll('.breakpoint-row input[type="checkbox"]:checked').length).toBe(0);
    expect(root.textContent).not.toContain('CSS color');
  });

  it('reports invalid numeric layout input without emitting a change', () => {
    const layoutSpy = vi.fn();
    component.layoutChange.subscribe(layoutSpy);

    const columnsInput = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[type="number"]')!;
    columnsInput.value = '0';
    columnsInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(layoutSpy).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('positive whole number');
  });
});
