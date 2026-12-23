import { Component, OnChanges, computed, input, output, signal } from '@angular/core';

export type DataTableCellValue = string | number | boolean | null | undefined;

export interface DataTableColumn {
  key: string;
  label: string;
  sortable?: boolean;
}

export type DataTableRow = Record<string, DataTableCellValue>;

@Component({
  selector: 'uds-data-table',
  standalone: true,
  templateUrl: './data-table.html',
  styleUrl: './data-table.css',
})
export class DataTable implements OnChanges {
  readonly columns = input.required<DataTableColumn[]>();
  readonly rows = input.required<DataTableRow[]>();
  readonly pageSize = input(10);
  readonly rowSelectionKey = input<string | null>(null);
  readonly selectedRowKey = input<DataTableCellValue>(null);
  readonly rowSelected = output<DataTableRow>();

  readonly searchTerm = signal('');
  readonly sortKey = signal<string | null>(null);
  readonly sortDirection = signal<'asc' | 'desc'>('asc');
  readonly currentPage = signal(0);

  readonly effectivePageSize = computed(() => {
    const size = this.pageSize();

    if (!Number.isInteger(size) || size < 1) {
      throw new Error('Data table page size must be a positive integer.');
    }

    return size;
  });

  readonly filteredRows = computed(() => {
    const term = this.searchTerm().trim().toLocaleLowerCase();
    const rows = this.rows();

    if (!term) {
      return rows;
    }

    return rows.filter((row) =>
      this.columns().some((column) =>
        String(row[column.key] ?? '')
          .toLocaleLowerCase()
          .includes(term),
      ),
    );
  });

  readonly sortedRows = computed(() => {
    const column = this.columns().find((item) => item.key === this.sortKey());

    if (!column || column.sortable === false) {
      return this.filteredRows();
    }

    const direction = this.sortDirection() === 'asc' ? 1 : -1;
    return [...this.filteredRows()].sort(
      (left, right) => direction * this.compareValues(left[column.key], right[column.key]),
    );
  });

  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.sortedRows().length / this.effectivePageSize())),
  );

  readonly visibleRows = computed(() => {
    const pageSize = this.effectivePageSize();
    const start = this.currentPage() * pageSize;
    return this.sortedRows().slice(start, start + pageSize);
  });

  readonly hasNoData = computed(() => this.rows().length === 0);
  readonly hasNoSearchResults = computed(
    () => this.rows().length > 0 && this.filteredRows().length === 0,
  );
  readonly showPagination = computed(
    () => this.sortedRows().length > this.effectivePageSize(),
  );

  ngOnChanges(): void {
    this.currentPage.set(0);
  }

  setSearchTerm(value: string): void {
    this.searchTerm.set(value);
    this.currentPage.set(0);
  }

  sortBy(column: DataTableColumn): void {
    if (column.sortable === false) {
      return;
    }

    if (this.sortKey() === column.key) {
      this.sortDirection.update((direction) => (direction === 'asc' ? 'desc' : 'asc'));
    } else {
      this.sortKey.set(column.key);
      this.sortDirection.set('asc');
    }

    this.currentPage.set(0);
  }

  ariaSort(column: DataTableColumn): 'ascending' | 'descending' | 'none' | null {
    if (column.sortable === false) {
      return null;
    }

    if (this.sortKey() !== column.key) {
      return 'none';
    }

    return this.sortDirection() === 'asc' ? 'ascending' : 'descending';
  }

  formatCell(value: DataTableCellValue): string {
    return value === null || value === undefined ? '' : String(value);
  }

  isSelected(row: DataTableRow): boolean {
    const key = this.rowSelectionKey();
    return key !== null && row[key] === this.selectedRowKey();
  }

  selectRow(row: DataTableRow): void {
    if (this.rowSelectionKey() !== null) {
      this.rowSelected.emit(row);
    }
  }

  goToPage(page: number): void {
    this.currentPage.set(Math.max(0, Math.min(page, this.totalPages() - 1)));
  }

  private compareValues(left: DataTableCellValue, right: DataTableCellValue): number {
    if (left === null || left === undefined) {
      return right === null || right === undefined ? 0 : 1;
    }

    if (right === null || right === undefined) {
      return -1;
    }

    if (typeof left === 'number' && typeof right === 'number') {
      return left - right;
    }

    return String(left).localeCompare(String(right), undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  }
}
