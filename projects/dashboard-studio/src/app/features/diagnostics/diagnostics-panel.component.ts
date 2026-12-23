import { Component, computed, input, output } from '@angular/core';
import type { DashboardConfigValidationIssue } from 'dashboard-sdk';

type Severity = DashboardConfigValidationIssue['severity'];

@Component({
  selector: 'studio-diagnostics-panel',
  standalone: true,
  templateUrl: './diagnostics-panel.component.html',
  styleUrl: './diagnostics-panel.component.css',
})
export class DiagnosticsPanelComponent {
  readonly issues = input.required<readonly DashboardConfigValidationIssue[]>();
  readonly title = input('Validation diagnostics');
  readonly selectIssue = output<DashboardConfigValidationIssue>();

  readonly errors = computed(() => this.issues().filter((i) => i.severity === 'error'));
  readonly warnings = computed(() => this.issues().filter((i) => i.severity === 'warning'));
  readonly infos = computed(() => this.issues().filter((i) => i.severity === 'info'));
  readonly groups = computed(() => [
    { severity: 'error' as Severity, label: 'Errors', items: this.errors() },
    { severity: 'warning' as Severity, label: 'Warnings', items: this.warnings() },
    { severity: 'info' as Severity, label: 'Info', items: this.infos() },
  ]);

  onSelect(issue: DashboardConfigValidationIssue): void {
    this.selectIssue.emit(issue);
  }
}
