import {ChangeDetectionStrategy, Component, inject} from '@angular/core';
import {ShellComponent} from '@cerbeor/sandbox-ui/layout';
import {Store} from '@ngrx/store';
import {ButtonModule} from 'primeng/button';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {PatientActions} from '../../../core/store/patient/patient.actions';
import {selectPatientsLoading} from '../../../core/store/patient/patient.selectors';
import {ContextSwitcherComponent} from '../context-switcher/context-switcher.component';

/** EHR's frame: the shared shell, plus the tenant/facility switcher, the test-data warning and a refresh button. */
@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [ShellComponent, ContextSwitcherComponent, ButtonModule, TagModule, TooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sui-shell title="EHR Sandbox" icon="pi pi-shield">
      <app-context-switcher topbarStart />
      <p-tag topbarEnd value="Test data only" severity="warn" [rounded]="true" />
      <p-button
        topbarEnd
        icon="pi pi-refresh"
        [text]="true"
        severity="secondary"
        size="small"
        [loading]="refreshing()"
        pTooltip="Refresh current data"
        tooltipPosition="bottom"
        ariaLabel="Refresh"
        (onClick)="refresh()"
      />
    </sui-shell>
  `,
})
export class MainLayoutComponent {
  private readonly store = inject(Store);

  readonly refreshing = this.store.selectSignal(selectPatientsLoading);

  refresh(): void {
    this.store.dispatch(PatientActions.refresh());
  }
}
