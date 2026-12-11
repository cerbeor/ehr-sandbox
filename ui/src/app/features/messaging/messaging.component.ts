import {ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Store} from '@ngrx/store';
import {SelectModule} from 'primeng/select';
import {TabsModule} from 'primeng/tabs';
import {Hl7Service} from '../../core/services/fhir/hl7.service';
import {MessagingContext} from '../../core/services/fhir/messaging.service';
import {PatientActions} from '../../core/store/patient/patient.actions';
import {selectAllPatients, selectPatientsLoading} from '../../core/store/patient/patient.selectors';
import {
  selectRouteFacilityId,
  selectRoutePatientId,
  selectRouteTenantId,
  selectRouteVaccinationId,
} from '../../core/store/router.selectors';
import {patientDisplayName} from '../../shared/pipes/patient-name.pipe';
import {parseApiDate} from '../../shared/util/date';
import {MessageComposerComponent} from '../../shared/messaging/message-composer.component';
import {qbpKind, vxuKind} from '../../shared/messaging/hl7-kinds';

interface PatientOption {
  id: number;
  label: string;
}

/**
 * The HL7v2 client, beside the FHIR one in the side nav: a VXU tab and a QBP
 * tab, each an <app-message-composer> sending to a chosen IIS over SOAP.
 * Picking one of the facility's patients generates its VXU (all its
 * vaccinations) and QBP, still editable; with no patient, any message can be
 * typed or pasted, and the IIS's answer is shown but not stored.
 * Route: /t/:tenantId/f/:facilityId/hl7v2. A patient or vaccination id in the
 * url picks them.
 */
@Component({
  selector: 'app-messaging',
  standalone: true,
  imports: [FormsModule, SelectModule, TabsModule, MessageComposerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page messaging-page">
      <header class="page-header">
        <div>
          <h1>HL7v2</h1>
          <p class="subtitle">Edit and send HL7v2 messages to an IIS over SOAP, exactly as typed.</p>
        </div>
      </header>

      <div class="patient-picker">
        <label for="messaging-patient">Generate from a patient</label>
        <p-select
          inputId="messaging-patient"
          [options]="patientOptions()"
          optionLabel="label"
          optionValue="id"
          [ngModel]="patientId()"
          (ngModelChange)="patientId.set($event ?? undefined)"
          [filter]="true"
          filterBy="label"
          [showClear]="true"
          [loading]="patientsLoading()"
          placeholder="No patient: type or paste a message"
          styleClass="patient-select"
        />
        <small class="hint">
          @if (patientId()) {
            The messages below are generated from this patient, and its acknowledgements are stored with it.
          } @else {
            Any message can be sent; the IIS's answer is shown but not stored.
          }
        </small>
      </div>

      <p-tabs [value]="activeTab()" (valueChange)="onTabChange($event)">
        <p-tablist>
          <p-tab value="vxu">VXU — vaccination update</p-tab>
          <p-tab value="qbp">QBP — query by parameter</p-tab>
        </p-tablist>
        <p-tabpanels>
          <p-tabpanel value="vxu">
            <app-message-composer
              [context]="ctx()"
              [kind]="vxuKind"
              [vaccinationId]="vaccinationId()"
            />
          </p-tabpanel>
          <p-tabpanel value="qbp">
            <app-message-composer
              [context]="ctx()"
              [kind]="qbpKind"
            />
          </p-tabpanel>
        </p-tabpanels>
      </p-tabs>
    </div>
  `,
  styles: `
    .messaging-page { display: flex; flex-direction: column; gap: 1rem; max-width: 960px; }
    .page-header h1 { margin: 0; font-size: 1.35rem; font-weight: 650; letter-spacing: -0.02em; }
    .subtitle { margin: 2px 0 0; color: var(--app-text-muted); font-size: 0.9rem; }
    .patient-picker { display: flex; flex-direction: column; gap: 0.25rem; max-width: 420px; }
    .patient-picker label { font-size: 0.8rem; font-weight: 550; }
    .hint { color: var(--app-text-muted); font-size: 0.78rem; }
  `,
})
export class MessagingComponent {
  private readonly store = inject(Store);
  private readonly hl7 = inject(Hl7Service);

  readonly activeTab = signal('vxu');

  readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  readonly facilityId = this.store.selectSignal(selectRouteFacilityId);
  private readonly routePatientId = this.store.selectSignal(selectRoutePatientId);
  private readonly routeVaccinationId = this.store.selectSignal(selectRouteVaccinationId);
  private readonly patients = this.store.selectSignal(selectAllPatients);
  readonly patientsLoading = this.store.selectSignal(selectPatientsLoading);

  /** The patient to generate from: the url's, else the one picked; none to type a message. */
  readonly patientId = linkedSignal<number | undefined>(() => {
    const id = this.routePatientId();
    return id > 0 ? id : undefined;
  });

  readonly patientOptions = computed<PatientOption[]>(() =>
    this.patients()
      .filter((patient) => patient.id !== undefined)
      .map((patient) => {
        const birth = parseApiDate(patient.birthDate);
        const name = patientDisplayName(patient) || 'Unnamed patient';
        return {id: patient.id!, label: birth ? `${name} · ${birth.toLocaleDateString()}` : name};
      }),
  );

  readonly ctx = computed<MessagingContext>(() => ({
    tenantId: this.tenantId(),
    facilityId: this.facilityId(),
    patientId: this.patientId() ?? -1,
  }));

  /** A VXU of a single shot: only with a vaccination id in the url, for the url's patient. */
  readonly vaccinationId = computed<number | undefined>(() => {
    const id = this.routeVaccinationId();
    return id > 0 && this.patientId() === this.routePatientId() ? id : undefined;
  });

  readonly vxuKind = vxuKind(this.hl7);
  readonly qbpKind = qbpKind(this.hl7);

  constructor() {
    effect(() => {
      const tenantId = this.tenantId();
      const facilityId = this.facilityId();
      if (tenantId > 0 && facilityId > 0) this.store.dispatch(PatientActions.loadPatients({tenantId, facilityId}));
    });
  }

  onTabChange(value: string | number | undefined): void {
    if (value !== undefined) {
      this.activeTab.set(String(value));
    }
  }
}
