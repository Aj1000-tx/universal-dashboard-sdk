import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StatisticCard } from './statistic-card';

describe('StatisticCard', () => {
  let fixture: ComponentFixture<StatisticCard>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StatisticCard],
    }).compileComponents();

    fixture = TestBed.createComponent(StatisticCard);
    fixture.componentRef.setInput('title', 'Total Licenses');
    fixture.componentRef.setInput('value', 6348);
  });

  it('renders the title, numeric value, and optional subtitle', () => {
    fixture.componentRef.setInput('subtitle', 'Across all districts');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.statistic-card__title')?.textContent).toContain('Total Licenses');
    expect(element.querySelector('.statistic-card__value')?.textContent).toContain('6348');
    expect(element.querySelector('.statistic-card__subtitle')?.textContent).toContain('Across all districts');
  });

  it('does not render a subtitle when none is provided', () => {
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.statistic-card__subtitle')).toBeNull();
  });
});
