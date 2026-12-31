import { Component, OnChanges, input, output, signal } from '@angular/core';

export interface DashboardFilterOption {
  label: string;
  value: string;
}

export interface DashboardOptionSource {
  kind: 'database' | 'rest' | 'question';
  id: string;
  field: string;
  schema_name?: string;
  table?: string;
  path?: string;
}

export interface DashboardScalarFilter {
  key: string;
  label: string;
  type: 'text' | 'number';
  required?: boolean;
  defaultValue?: string;
}

export interface DashboardDropdownFilter {
  optionSource?: DashboardOptionSource;
  required?: boolean;
  defaultValue?: string;
  key: string;
  label: string;
  type: 'dropdown';
  options: DashboardFilterOption[];
  placeholder?: string;
}

export interface DashboardDateRangeFilter {
  key: string;
  label: string;
  type: 'date-range';
  required?: boolean;
  defaultStart?: string;
  defaultEnd?: string;
}

export type DashboardFilter = DashboardDropdownFilter | DashboardDateRangeFilter | DashboardScalarFilter;

export interface DashboardDateRangeValue {
  startDate: string | null;
  endDate: string | null;
}

export type DashboardFilterValue = string | null | DashboardDateRangeValue;
export type DashboardFilterValues = Record<string, DashboardFilterValue>;

export function dashboardDefaults(filters: readonly DashboardFilter[]): DashboardFilterValues {
  return Object.fromEntries(filters.map(filter => [filter.key, filter.type === 'date-range'
    ? { startDate: filter.defaultStart || null, endDate: filter.defaultEnd || null }
    : filter.defaultValue || null]));
}

@Component({
  selector: 'uds-dashboard-filters',
  standalone: true,
  templateUrl: './dashboard-filters.html',
  styleUrl: './dashboard-filters.css',
})
export class DashboardFilters implements OnChanges {
  readonly filters = input.required<DashboardFilter[]>();
  readonly values = input<DashboardFilterValues>();
  readonly filtersChange = output<DashboardFilterValues>();

  isActive(key:string):boolean {
    const value=this.selectedValues()[key];
    return !!(typeof value==='string' ? value.trim() : value?.startDate || value?.endDate);
  }
  clearOne(key:string) {
    this.updateValue(key,this.emptyValues()[key]);
  }
  activeCount() {
    return this.filters().filter(f=>this.isActive(f.key)).length;
  }
  readonly selectedValues = signal<DashboardFilterValues>({});

  ngOnChanges(): void {
    const values = this.values();

    this.selectedValues.set({ ...dashboardDefaults(this.filters()), ...values });
  }

  dropdownValue(key: string): string {
    const value = this.currentValues()[key];
    return typeof value === 'string' ? value : '';
  }

  dateValue(key: string, bound: keyof DashboardDateRangeValue): string {
    const value = this.currentValues()[key];
    return typeof value === 'object' && value !== null ? value[bound] ?? '' : '';
  }

  setDropdownValue(key: string, value: string): void {
    this.updateValue(key, value || null);
  }

  setDateValue(key: string, bound: keyof DashboardDateRangeValue, value: string): void {
    const values = this.completeValues();
    const currentValue = values[key];
    const dateRange =
      typeof currentValue === 'object' && currentValue !== null
        ? currentValue
        : { startDate: null, endDate: null };

    values[key] = { ...dateRange, [bound]: value || null };
    this.emitValues(values);
  }

  reset(): void {
    this.emitValues(dashboardDefaults(this.filters()));
  }

  clear(): void {
    const values = this.emptyValues();
    this.emitValues(values);
  }

  private updateValue(key: string, value: DashboardFilterValue): void {
    const values = this.completeValues();
    values[key] = value;
    this.emitValues(values);
  }

  private completeValues(): DashboardFilterValues {
    const values = this.emptyValues();
    const currentValues = this.currentValues();

    for (const key of Object.keys(values)) {
      if (key in currentValues) {
        values[key] = currentValues[key];
      }
    }

    return values;
  }

  private currentValues(): DashboardFilterValues {
    return this.selectedValues();
  }

  private emptyValues(): DashboardFilterValues {
    return this.filters().reduce<DashboardFilterValues>((values, filter) => {
      values[filter.key] =
        filter.type === 'date-range' ? { startDate: null, endDate: null } : null;
      return values;
    }, {});
  }

  private emitValues(values: DashboardFilterValues): void {
    this.selectedValues.set(values);
    this.filtersChange.emit(values);
  }
}
