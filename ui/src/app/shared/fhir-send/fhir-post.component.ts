import {ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, linkedSignal, output, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {FormsModule} from '@angular/forms';
import {FhirRestResponse} from '@cerbeor/sandbox-ui/fhir';
import {CodeEditorComponent} from '@cerbeor/sandbox-ui/ui';
import {ButtonModule} from 'primeng/button';
import {InputTextModule} from 'primeng/inputtext';
import {MessageModule} from 'primeng/message';
import {ProgressBarModule} from 'primeng/progressbar';
import {SelectModule} from 'primeng/select';
import {TooltipModule} from 'primeng/tooltip';
import {Observable, Subscription} from 'rxjs';
import {
  FHIR_SEND_OPERATIONS,
  FhirClientService,
  FhirSendContext,
  FhirSendOperation,
  fhirSendRoute,
} from '../../core/services/fhir/fhir-client.service';
import {FhirResponseComponent} from './fhir-response.component';

/** Sends the text somewhere other than the fhir-client endpoints; `label` is the request line shown. */
export interface FhirCustomSender {
  label: string;
  send: (body: string, registryId: number) => Observable<FhirRestResponse>;
}

export interface FhirSentEvent {
  resourceType: string;
  response: FhirRestResponse;
}

let nextId = 0;

/**
 * One resource to send to the registry: editable FHIR text, resource type
 * and operation, sent exactly as typed. Recreates the old UI's
 * `app-fhir-post`.
 */
@Component({
  selector: 'app-fhir-post',
  imports: [
    FormsModule,
    ButtonModule,
    InputTextModule,
    MessageModule,
    ProgressBarModule,
    SelectModule,
    TooltipModule,
    CodeEditorComponent,
    FhirResponseComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fhir-post">
      @if (!sender()) {
        <div class="fields">
          <div class="field">
            <label [for]="uid + '-type'">Resource type</label>
            <input
              pInputText
              [id]="uid + '-type'"
              [ngModel]="resourceType()"
              (ngModelChange)="resourceType.set($event)"
            />
          </div>
          <div class="field">
            <label [for]="uid + '-operation'">Operation</label>
            <p-select
              [inputId]="uid + '-operation'"
              [options]="operations"
              optionLabel="label"
              optionValue="value"
              [ngModel]="operation()"
              (ngModelChange)="operation.set($event)"
            />
          </div>
        </div>
      }

      <div class="editor">
        <div class="toolbar">
          <span class="label">FHIR resource</span>
          <span class="spacer"></span>
          <p-button
            icon="pi pi-copy"
            [rounded]="true"
            [text]="true"
            size="small"
            pTooltip="Copy the resource"
            ariaLabel="Copy the resource"
            (onClick)="copy()"
          />
        </div>
        @if (loading()) {
          <p-progressbar mode="indeterminate" [style]="{height: '3px'}" />
        }
        @if (loadError(); as error) {
          <p-message severity="error" [text]="error" />
        }
        <!-- Sent exactly as typed: the editor only highlights. -->
        <sui-code-editor
          [content]="body()"
          (contentChange)="body.set($event)"
          language="json"
          placeholder="Resource JSON (sent as typed)"
          height="420px"
        />
      </div>

      @if (routeError(); as error) {
        <p-message severity="warn" [text]="error" />
      }

      <!-- The request and hints on the left; Reset then Send at the right edge, Send last. -->
      <div class="actions">
        <div class="info">
          @if (!routeError()) {
            <code class="url">{{ routeLabel() }}</code>
          }
          @if (needsRegistry() && !registryId()) {
            <small class="hint">Pick a target IIS first.</small>
          }
        </div>
        <p-button
          label="Reset"
          severity="secondary"
          [text]="true"
          pTooltip="Back to the original resource"
          [disabled]="!modified()"
          (onClick)="reset()"
        />
        <p-button
          class="action"
          [label]="actionLabel()"
          [icon]="actionIcon()"
          [loading]="sending()"
          [disabled]="(needsRegistry() && !registryId()) || !!routeError()"
          (onClick)="send()"
        />
      </div>

      @if (response(); as r) {
        <app-fhir-response [response]="r" />
      }
    </div>
  `,
  styles: `
    .fhir-post,
    .editor {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      min-width: 0;
    }
    .editor {
      gap: 0.25rem;
    }
    .fields,
    .actions,
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.75rem;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
      flex: 1;
      min-width: 10rem;
    }
    .field input,
    .field p-select {
      width: 100%;
    }
    .label {
      font-size: 0.85rem;
      font-weight: 600;
    }
    .spacer {
      flex: 1;
    }
    .info {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      flex: 1;
      min-width: 12rem;
    }
    .url {
      font-size: 0.8rem;
      word-break: break-all;
    }
    .hint {
      color: var(--p-text-muted-color);
    }
  `,
})
export class FhirPostComponent {
  private readonly fhirClient = inject(FhirClientService);
  private readonly destroyRef = inject(DestroyRef);

  readonly context = input.required<FhirSendContext>();
  readonly registryId = input<number | null | undefined>(undefined);
  /** Initial values; the user can change all three before sending. */
  readonly initialResourceType = input('Patient', {alias: 'resourceType'});
  readonly initialOperation = input<FhirSendOperation>('UpdateOrCreate', {alias: 'operation'});
  readonly resource = input('');
  readonly loading = input(false);
  readonly loadError = input<string | null>(null);
  /** Replaces the resource type, operation and fhir-client route. */
  readonly sender = input<FhirCustomSender | undefined>(undefined);
  readonly actionLabel = input('Send to IIS');
  readonly actionIcon = input('pi pi-send');
  /** False for a sender that does not talk to an IIS (e.g. making a QR code). */
  readonly needsRegistry = input(true);

  readonly sent = output<FhirSentEvent>();

  protected readonly uid = `fhir-post-${nextId++}`;
  protected readonly operations = FHIR_SEND_OPERATIONS;

  readonly resourceType = linkedSignal(() => this.initialResourceType());
  readonly operation = linkedSignal(() => this.initialOperation());
  readonly body = linkedSignal(() => this.resource());
  readonly sending = signal(false);
  readonly response = signal<FhirRestResponse | null>(null);
  /** The text differs from the resource the backend built. */
  readonly modified = computed(() => this.body() !== this.resource());

  private readonly route = computed(() =>
    fhirSendRoute({...this.context(), resourceType: this.resourceType(), operation: this.operation()}),
  );
  readonly routeError = computed(() => {
    if (this.sender()) {
      return null;
    }
    const route = this.route();
    return 'error' in route ? route.error : null;
  });
  readonly routeLabel = computed(() => {
    const sender = this.sender();
    if (sender) {
      return sender.label;
    }
    const route = this.route();
    return 'error' in route ? '' : `${route.method} ${route.path}`;
  });

  private pending?: Subscription;

  send(): void {
    const registryId = this.registryId() ?? 0;
    if (this.needsRegistry() && !registryId) {
      return;
    }
    const resourceType = this.resourceType();
    this.pending?.unsubscribe();
    this.sending.set(true);
    this.response.set(null);
    const sender = this.sender();
    const call = sender
      ? sender.send(this.body(), registryId)
      : this.fhirClient.send({
          ...this.context(),
          resourceType,
          operation: this.operation(),
          resource: this.body(),
          registryId,
        });
    this.pending = call
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response) => {
        this.response.set(response);
        this.sending.set(false);
        this.sent.emit({resourceType, response});
      });
  }

  /** Puts back the resource as the backend built it, undoing edits. */
  reset(): void {
    this.body.set(this.resource());
  }

  copy(): void {
    void navigator.clipboard?.writeText(this.body());
  }
}
