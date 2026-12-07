import {ChangeDetectionStrategy, Component, computed, inject} from '@angular/core';
import {ShellComponent} from '@cerbeor/sandbox-ui/layout';
import {Store} from '@ngrx/store';
import {ButtonModule} from 'primeng/button';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {PatientActions} from '../../../core/store/patient/patient.actions';
import {selectPatientsLoading} from '../../../core/store/patient/patient.selectors';
import {selectRouteFacilityId} from '../../../core/store/router.selectors';
import {ContextSwitcherComponent} from '../context-switcher/context-switcher.component';

/**
 * EHR's frame: the shared shell, plus the tenant/facility switcher, the test-data warning and a refresh button.
 * The button reloads the facility's patients, so it shows only on pages with a facility in the url.
 */
@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [ShellComponent, ContextSwitcherComponent, ButtonModule, TagModule, TooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <sui-shell title="EHR Sandbox" icon="pi pi-shield">
      <app-context-switcher topbarStart />
      <p-tag topbarEnd value="Test data only" severity="warn" [rounded]="true" />
      @if (hasFacility()) {
        <p-button
          topbarEnd
          icon="pi pi-refresh"
          [text]="true"
          severity="secondary"
          size="small"
          [loading]="refreshing()"
          pTooltip="Reload the patients"
          tooltipPosition="bottom"
          ariaLabel="Reload the patients"
          (onClick)="refresh()"
        />
      }
    </sui-shell>
  `,
})
export class MainLayoutComponent {
  private readonly store = inject(Store);

  readonly refreshing = this.store.selectSignal(selectPatientsLoading);
  private readonly facilityId = this.store.selectSignal(selectRouteFacilityId);
  readonly hasFacility = computed(() => this.facilityId() > 0);

  refresh(): void {
    this.store.dispatch(PatientActions.refresh());
  }
}
