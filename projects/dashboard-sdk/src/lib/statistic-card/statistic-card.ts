import { Component, input } from '@angular/core';

@Component({
  selector: 'uds-statistic-card',
  standalone: true,
  templateUrl: './statistic-card.html',
  styleUrl: './statistic-card.css',
})
export class StatisticCard {
  readonly title = input.required<string>();
  readonly value = input.required<number>();
  readonly subtitle = input<string>();
}
