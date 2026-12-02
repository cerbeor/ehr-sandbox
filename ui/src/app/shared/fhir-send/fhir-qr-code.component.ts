import {ChangeDetectionStrategy, Component, computed, inject, input, signal} from '@angular/core';
import {QrCodeCardComponent} from '@cerbeor/sandbox-ui/ui';
import {FhirResourceService} from '../../core/services/fhir/fhir-resource.service';
import {FhirCustomSender, FhirPostComponent, FhirSentEvent} from './fhir-post.component';
import type {FhirSendTarget} from './fhir-send-dialog.component';

/**
 * The `shc:/` QR code chunks in a `$qrCode` answer (a JSON array of strings).
 * Never throws: anything else gives no chunks.
 */
export function readQrChunks(body: string): string[] {
  try {
    const parsed: unknown = JSON.parse(body);
    return Array.isArray(parsed) ? parsed.filter((chunk): chunk is string => typeof chunk === 'string' && !!chunk) : [];
  } catch {
    return [];
  }
}

/**
 * Signs a resource as a SMART Health Card with the user's key and shows it
 * as QR codes, one per chunk. The resource text is sent as typed. Recreates
 * the old UI's `app-fhir-qr-code`; nothing is sent to an IIS.
 */
@Component({
  selector: 'app-fhir-qr-code',
  imports: [FhirPostComponent, QrCodeCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="qr">
      <app-fhir-post
        [context]="target()"
        [resourceType]="resourceType()"
        [resource]="resource()"
        [loading]="loading()"
        [loadError]="loadError()"
        [sender]="sender()"
        [needsRegistry]="false"
        actionLabel="Make QR code"
        actionIcon="pi pi-qrcode"
        (sent)="onMade($event)"
      />
      <div class="codes">
        @for (chunk of chunks(); track $index) {
          <sui-qr-code-card
            [header]="chunks().length > 1 ? 'QR code ' + ($index + 1) + ' of ' + chunks().length : 'QR code'"
            [codeUri]="chunk"
            uriLabel="SMART Health Card"
            description="Signed with your key; scan it with a SMART Health Card reader."
          />
        } @empty {
          <p class="empty">The QR codes appear here once made.</p>
        }
      </div>
    </div>
  `,
  styles: `
    .qr {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(28rem, 100%), 1fr));
      gap: 1.5rem;
      padding-top: 0.5rem;
    }
    .codes {
      display: flex;
      flex-wrap: wrap;
      align-content: flex-start;
      gap: 1rem;
    }
    .codes sui-qr-code-card {
      width: 18rem;
    }
    .empty {
      margin: 0;
      font-size: 0.85rem;
      color: var(--app-text-muted);
    }
  `,
})
export class FhirQrCodeComponent {
  private readonly resources = inject(FhirResourceService);

  readonly target = input.required<FhirSendTarget>();
  readonly resourceType = input('Patient');
  readonly resource = input('');
  readonly loading = input(false);
  readonly loadError = input<string | null>(null);

  readonly chunks = signal<string[]>([]);

  readonly sender = computed<FhirCustomSender>(() => {
    const {tenantId, facilityId} = this.target();
    return {
      label: `POST ${this.resources.qrCodePath(tenantId, facilityId)}`,
      send: (body) => this.resources.qrCode(tenantId, facilityId, body),
    };
  });

  onMade(event: FhirSentEvent): void {
    this.chunks.set(event.response.ok ? readQrChunks(event.response.body) : []);
  }
}
