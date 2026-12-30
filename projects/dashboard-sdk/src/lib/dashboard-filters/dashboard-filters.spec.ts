import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DashboardFilters, DashboardFilter } from './dashboard-filters';

describe('DashboardFilters', () => {
  let fixture: ComponentFixture<DashboardFilters>;

  const filters: DashboardFilter[] = [
    {
      key: 'district',
      label: 'District',
      type: 'dropdown',
      options: [
        { label: 'Bhopal', value: 'bhopal' },
        { label: 'Indore', value: 'indore' },
      ],
    },
    { key: 'applicationDate', label: 'Application date', type: 'date-range' },
  ];

  it('distinguishes clearing from resetting defaults, including numeric zero', () => {
    fixture.componentRef.setInput('filters', [
      { key: 'minimum', label: 'Minimum', type: 'number', defaultValue: '0' },
      { key: 'period', label: 'Period', type: 'date-range', defaultStart: '2026-10-01' },
    ]);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.clear();
    expect(component.selectedValues()['minimum']).toBeNull();
    component.reset();
    expect(component.selectedValues()).toEqual({
      minimum: '0', period: { startDate: '2026-10-01', endDate: null },
    });
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DashboardFilters],
    }).compileComponents();

    fixture = TestBed.createComponent(DashboardFilters);
    fixture.componentRef.setInput('filters', filters);
  });

  it('renders configured dropdown and date range filters', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('select')).not.toBeNull();
    expect(element.querySelectorAll('input[type="date"]').length).toBe(2);
    expect(element.textContent).toContain('District');
    expect(element.textContent).toContain('Application date');
    expect(element.querySelector('select')?.textContent).toContain('Bhopal');
  });

  it('reflects externally controlled dropdown and date values', () => {
    fixture.detectChanges();
    fixture.componentRef.setInput('values', {
      district: 'indore',
      applicationDate: { startDate: '2026-03-01', endDate: '2026-03-31' },
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector<HTMLSelectElement>('select')?.value).toBe('indore');
    const dateInputs = element.querySelectorAll<HTMLInputElement>('input[type="date"]');
    expect(dateInputs[0].value).toBe('2026-03-01');
    expect(dateInputs[1].value).toBe('2026-03-31');
  });

  it('emits the complete filter-value map when values change', () => {
    fixture.detectChanges();
    const emittedValues: unknown[] = [];
    fixture.componentInstance.filtersChange.subscribe((values) => emittedValues.push(values));

    const element = fixture.nativeElement as HTMLElement;
    const dropdown = element.querySelector<HTMLSelectElement>('select');
    dropdown!.value = 'indore';
    dropdown!.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(emittedValues[0]).toEqual({
      district: 'indore',
      applicationDate: { startDate: null, endDate: null },
    });

    const dateInputs = element.querySelectorAll<HTMLInputElement>('input[type="date"]');
    dateInputs[0].value = '2026-03-01';
    dateInputs[0].dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(emittedValues[1]).toEqual({
      district: 'indore',
      applicationDate: { startDate: '2026-03-01', endDate: null },
    });
  });

  it('clears dropdown and date values together and emits reset values', () => {
    fixture.detectChanges();
    const emittedValues: unknown[] = [];
    fixture.componentInstance.filtersChange.subscribe((values) => emittedValues.push(values));

    const element = fixture.nativeElement as HTMLElement;
    const dropdown = element.querySelector<HTMLSelectElement>('select')!;
    dropdown.value = 'bhopal';
    dropdown.dispatchEvent(new Event('change'));

    const dateInputs = element.querySelectorAll<HTMLInputElement>('input[type="date"]');
    dateInputs[0].value = '2026-03-01';
    dateInputs[0].dispatchEvent(new Event('change'));
    dateInputs[1].value = '2026-03-31';
    dateInputs[1].dispatchEvent(new Event('change'));
    fixture.detectChanges();

    element.querySelector<HTMLButtonElement>('.dashboard-filters__clear')?.click();
    fixture.detectChanges();

    expect(dropdown.value).toBe('');
    expect(dateInputs[0].value).toBe('');
    expect(dateInputs[1].value).toBe('');
    expect(emittedValues[emittedValues.length - 1]).toEqual({
      district: null,
      applicationDate: { startDate: null, endDate: null },
    });
  });
});
