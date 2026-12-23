import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DashboardSdk } from './dashboard-sdk';

describe('DashboardSdk', () => {
  let component: DashboardSdk;
  let fixture: ComponentFixture<DashboardSdk>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DashboardSdk],
    }).compileComponents();

    fixture = TestBed.createComponent(DashboardSdk);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
