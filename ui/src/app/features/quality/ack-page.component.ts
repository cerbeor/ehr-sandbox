import {ChangeDetectionStrategy, Component, effect, inject, signal} from '@angular/core';
import {HttpErrorResponse} from '@angular/common/http';
import {Store} from '@ngrx/store';
import {CodeEditorComponent} from '@cerbeor/sandbox-ui/ui';
import {ButtonModule} from 'primeng/button';
import {MessageModule} from 'primeng/message';
import {AcknowledgementObject, Feedback} from '../../core/models';
import {FeedbackService} from '../../core/services';
import {AckActions} from '../../core/store/ack/ack.actions';
import {selectAcks, selectAcksLoading} from '../../core/store/ack/ack.selectors';
import {PatientActions} from '../../core/store/patient/patient.actions';
import {selectAllPatients} from '../../core/store/patient/patient.selectors';
import {selectCurrentFacility} from '../../core/store/facility/facility.selectors';
import {selectCurrentRegistryId} from '../../core/store/registry/registry.selectors';
import {selectRouteFacilityId, selectRouteTenantId} from '../../core/store/router.selectors';
import {AckTableComponent} from '../../shared/components/ack-table/ack-table.component';
import {AckDisplayComponent} from '../../shared/messaging/ack-display.component';
import {DashboardPanelComponent} from '../dashboard/dashboard-panel/dashboard-panel.component';

const EXAMPLE_ACK = [
  'MSH|^~\\&|IIS Sandbox|IIS|EHR|EHR|20261204101500-0500||ACK^V04^ACK|ACK-1|P|2.5.1',
  'MSA|AE|MSG-1',
  'ERR||PID^1^7|101^Required field missing^HL70357|E||||Birth date is required',
].join('\n');

/**
 * The old UI's Acknowledgments page: paste an HL7v2 ACK and see it read as
 * the EHR reads an IIS's answer (the backend parses it; nothing is sent to an
 * IIS, nothing is stored). Under it, the acknowledgements this facility has
 * stored from its sends.
 */
@Component({
  selector: 'app-ack-page',
  standalone: true,
  imports: [ButtonModule, MessageModule, CodeEditorComponent, DashboardPanelComponent, AckDisplayComponent, AckTableComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="page-title">
          <h1>Acknowledgments</h1>
          @if (facility(); as current) {
            <span class="subtitle">in {{ current.nameDisplay }}</span>
          }
        </div>
        <p-button label="Refresh" icon="pi pi-refresh" severity="secondary" [text]="true" [loading]="acksLoading()" (onClick)="refresh()" />
      </header>

      <app-dashboard-panel title="Read an acknowledgement" icon="pi pi-file-import">
        <div class="reader">
          <p class="intro">
            Paste an HL7v2 ACK to see it as the EHR reads an IIS's answer: its status and the issues it
            reports. It is only read: nothing is sent to an IIS, and nothing is stored.
          </p>
          <sui-code-editor [(content)]="ack" language="hl7v2" [placeholder]="example" height="180px" />
          <div class="reader-actions">
            <p-button label="Read" icon="pi pi-eye" [loading]="reading()" [disabled]="!ack().trim()" (onClick)="read()" />
            <p-button label="Example" severity="secondary" [text]="true" (onClick)="ack.set(example)" />
            <p-button label="Clear" severity="secondary" [text]="true" [disabled]="!ack() && !result()" (onClick)="clear()" />
          </div>
          @if (error(); as message) {
            <p-message severity="error" [text]="message" />
          }
          @if (result(); as read) {
            <app-ack-display [ack]="read" />
          }
        </div>
      </app-dashboard-panel>

      <app-dashboard-panel class="table-panel" title="Stored acknowledgements" icon="pi pi-inbox" [count]="acks().length" [loading]="acksLoading()">
        <app-ack-table
          [acks]="acks()"
          [loading]="acksLoading()"
          [tenantId]="tenantId()"
          [facilityId]="facilityId()"
          [patients]="patients()"
        />
      </app-dashboard-panel>
    </div>
  `,
  styleUrl: './quality-page.scss',
  styles: `
    .reader { display: flex; flex-direction: column; gap: 0.75rem; padding: 0.75rem 1rem 1rem; }
    .reader-actions { display: flex; gap: 0.5rem; align-items: center; }
  `,
})
export class AckPageComponent {
  private readonly store = inject(Store);
  private readonly feedbackService = inject(FeedbackService);

  readonly example = EXAMPLE_ACK;

  readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  readonly facilityId = this.store.selectSignal(selectRouteFacilityId);
  readonly facility = this.store.selectSignal(selectCurrentFacility);
  readonly registryId = this.store.selectSignal(selectCurrentRegistryId);
  readonly acks = this.store.selectSignal(selectAcks);
  readonly acksLoading = this.store.selectSignal(selectAcksLoading);
  readonly patients = this.store.selectSignal(selectAllPatients);

  readonly ack = signal('');
  readonly reading = signal(false);
  readonly result = signal<AcknowledgementObject<Feedback> | undefined>(undefined);
  readonly error = signal<string | undefined>(undefined);

  constructor() {
    effect(() => {
      if (this.tenantId() > 0 && this.facilityId() > 0) this.refresh();
    });
  }

  /** The stored acknowledgements, and the patients to name them. */
  refresh(): void {
    const tenantId = this.tenantId();
    const facilityId = this.facilityId();
    this.store.dispatch(AckActions.loadFacilityAcks({tenantId, facilityId}));
    this.store.dispatch(PatientActions.loadPatients({tenantId, facilityId}));
  }

  read(): void {
    // HL7v2 segments end with a carriage return; a pasted message may have newlines instead.
    const raw = this.ack().replace(/\r?\n/g, '\r');
    this.reading.set(true);
    this.error.set(undefined);
    this.feedbackService
      .convertAck(raw, {tenantId: this.tenantId(), facilityId: this.facilityId(), registryId: this.registryId() ?? undefined})
      .subscribe({
        next: (read) => {
          this.result.set({...read, rawResult: this.ack()});
          this.reading.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.result.set(undefined);
          this.error.set(`The EHR could not read this acknowledgement: ${err.error?.message ?? err.message}`);
          this.reading.set(false);
        },
      });
  }

  clear(): void {
    this.ack.set('');
    this.result.set(undefined);
    this.error.set(undefined);
  }
}
