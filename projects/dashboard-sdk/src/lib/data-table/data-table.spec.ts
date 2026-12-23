import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DataTable, DataTableColumn, DataTableRow } from './data-table';

describe('DataTable', () => {
  let fixture: ComponentFixture<DataTable>;

  const columns: DataTableColumn[] = [
    { key: 'district', label: 'District' },
    { key: 'licenses', label: 'Licenses' },
  ];

  const rows: DataTableRow[] = [
    { district: 'Bhopal', licenses: 30 },
    { district: 'Indore', licenses: 15 },
    { district: 'Jabalpur', licenses: 20 },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DataTable],
    }).compileComponents();

    fixture = TestBed.createComponent(DataTable);
    fixture.componentRef.setInput('columns', columns);
    fixture.componentRef.setInput('rows', rows);
  });

  it('renders configured columns and row values', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('thead')?.textContent).toContain('District');
    expect(element.querySelector('thead')?.textContent).toContain('Licenses');
    expect(element.textContent).toContain('Bhopal');
    expect(element.textContent).toContain('30');
    expect(element.textContent).toContain('Indore');
    expect(element.textContent).toContain('15');
  });

  it('searches displayed values without case sensitivity', () => {
    fixture.detectChanges();
    fixture.componentInstance.setSearchTerm('INDORE');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('tbody')?.textContent).toContain('Indore');
    expect(element.querySelector('tbody')?.textContent).not.toContain('Bhopal');

    fixture.componentInstance.setSearchTerm('unknown');
    fixture.detectChanges();
    expect(element.querySelector('tbody')?.textContent).toContain('No matching records.');
  });

  it('sorts a column in ascending and descending order', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const districtSort = element.querySelector<HTMLButtonElement>('.data-table__sort');
    districtSort?.click();
    fixture.detectChanges();
    expect(element.querySelector('tbody tr')?.textContent).toContain('Bhopal');

    districtSort?.click();
    fixture.detectChanges();
    expect(element.querySelector('tbody tr')?.textContent).toContain('Jabalpur');
  });

  it('paginates using the configurable page size', () => {
    const manyRows = Array.from({ length: 5 }, (_, index) => ({
      district: `District ${index + 1}`,
      licenses: index + 1,
    }));
    fixture.componentRef.setInput('rows', manyRows);
    fixture.componentRef.setInput('pageSize', 2);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('tbody tr').length).toBe(2);
    expect(element.textContent).toContain('Page 1 of 3');

    element.querySelector<HTMLButtonElement>('.data-table__pagination button:last-child')?.click();
    fixture.detectChanges();
    expect(element.querySelector('tbody tr')?.textContent).toContain('District 3');
    expect(element.textContent).toContain('Page 2 of 3');
  });

  it('shows an empty-data message when there are no rows', () => {
    fixture.componentRef.setInput('rows', []);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('tbody')?.textContent).toContain('No data available.');
  });

  it('emits selected rows and highlights the externally selected row', () => {
    fixture.componentRef.setInput('rowSelectionKey', 'district');
    fixture.componentRef.setInput('selectedRowKey', 'Bhopal');
    fixture.detectChanges();

    const component = fixture.componentInstance;
    const emittedRows: DataTableRow[] = [];
    component.rowSelected.subscribe((row) => emittedRows.push(row));
    const element = fixture.nativeElement as HTMLElement;
    const rows = element.querySelectorAll<HTMLTableRowElement>('tbody tr');

    expect(rows[0].classList.contains('data-table__row--selected')).toBe(true);
    expect(rows[0].getAttribute('aria-selected')).toBe('true');

    rows[1].click();
    fixture.detectChanges();
    expect(emittedRows).toEqual([{ district: 'Indore', licenses: 15 }]);

    fixture.componentRef.setInput('selectedRowKey', 'Indore');
    fixture.detectChanges();
    expect(rows[1].classList.contains('data-table__row--selected')).toBe(true);
    expect(rows[1].getAttribute('aria-selected')).toBe('true');
  });

  it('supports keyboard selection when row selection is enabled', () => {
    fixture.componentRef.setInput('rowSelectionKey', 'district');
    fixture.detectChanges();

    const emittedRows: DataTableRow[] = [];
    fixture.componentInstance.rowSelected.subscribe((row) => emittedRows.push(row));
    const row = fixture.nativeElement.querySelectorAll('tbody tr')[0] as HTMLTableRowElement;
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(emittedRows).toEqual([{ district: 'Bhopal', licenses: 30 }]);
  });
});
