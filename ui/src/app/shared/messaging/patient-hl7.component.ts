import {ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output} from '@angular/core';
import {TabsModule} from 'primeng/tabs';
import {Hl7Service} from '../../core/services/fhir/hl7.service';
import {MessagingContext} from '../../core/services/fhir/messaging.service';
import {qbpKind, vxuKind} from './hl7-kinds';
import {MessageComposerComponent} from './message-composer.component';

export type PatientHl7Kind = 'qbp' | 'vxu';

/** Dialog header for the patient HL7v2 dialog. */
export function patientHl7Title(vaccinationId: number | undefined): string {
  return vaccinationId ? 'Send VXU — vaccination update' : 'Send HL7v2 — QBP or VXU';
}

/**
 * A patient's HL7v2 messages, as in the old UI's dialog. For the patient: a
 * QBP tab (query the IIS for their history) and a VXU tab with all their
 * immunizations in one message. For one immunization: its VXU alone.
 */
@Component({
  selector: 'app-patient-hl7',
  standalone: true,
  imports: [TabsModule, MessageComposerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (vaccinationId()) {
      <app-message-composer [context]="context()" [kind]="vxu" [vaccinationId]="vaccinationId()" (sent)="sent.emit()" />
    } @else {
      <p-tabs [value]="tab()" (valueChange)="tab.set($any($event))">
        <p-tablist>
          <p-tab value="qbp">Send QBP</p-tab>
          <p-tab value="vxu">Send VXU</p-tab>
        </p-tablist>
        <p-tabpanels>
          <p-tabpanel value="qbp">
            <!-- Each message is generated only once its tab is opened. -->
            @if (tab() === 'qbp') {
              <app-message-composer [context]="context()" [kind]="qbp" (sent)="sent.emit()" />
            }
          </p-tabpanel>
          <p-tabpanel value="vxu">
            @if (tab() === 'vxu') {
              <p class="hint">One VXU with all of this patient's immunizations ({{ vaccinationCountLabel() }}).</p>
              <app-message-composer [context]="context()" [kind]="vxu" (sent)="sent.emit()" />
            }
          </p-tabpanel>
        </p-tabpanels>
      </p-tabs>
    }
  `,
  styles: `
    .hint {
      margin: 0 0 0.75rem;
      font-size: 0.85rem;
      color: var(--app-text-muted);
    }
  `,
})
export class PatientHl7Component {
  private readonly hl7 = inject(Hl7Service);

  readonly context = input.required<MessagingContext>();
  /** Only this immunization's VXU, without the patient's tabs. */
  readonly vaccinationId = input<number | undefined>(undefined);
  /** The tab it opens on. */
  readonly initialKind = input<PatientHl7Kind>('qbp');
  /** How many immunizations the patient has, when the host knows. */
  readonly vaccinationCount = input<number | undefined>(undefined);
  /** After each send, whatever the answer: the IIS's answer may have added feedback. */
  readonly sent = output<void>();

  readonly tab = linkedSignal<PatientHl7Kind>(() => this.initialKind());
  readonly qbp = qbpKind(this.hl7);
  /** No immunization given: the VXU carries them all. */
  readonly vxu = vxuKind(this.hl7);

  readonly vaccinationCountLabel = computed(() => {
    const count = this.vaccinationCount();
    return count === undefined ? 'every one recorded' : count === 1 ? '1 immunization' : `${count} immunizations`;
  });
}
