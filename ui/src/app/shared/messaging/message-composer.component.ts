import {ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, output, signal, untracked} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {CodeEditorComponent} from '@cerbeor/sandbox-ui/ui';
import {ButtonModule} from 'primeng/button';
import {CheckboxModule} from 'primeng/checkbox';
import {MessageModule} from 'primeng/message';
import {ProgressBarModule} from 'primeng/progressbar';
import {SelectModule} from 'primeng/select';
import {TooltipModule} from 'primeng/tooltip';
import {Store} from '@ngrx/store';
import {AcknowledgementObject, Feedback, ImmunizationRegistry} from '../../core/models';
import {ImmunizationRegistryService} from '../../core/services/immunization-registry.service';
import {selectCurrentRegistryId} from '../../core/store/registry/registry.selectors';
import {MessagingContext} from '../../core/services/fhir/messaging.service';
import {AckDisplayComponent} from './ack-display.component';
import {MessageKindConfig} from './message-kind.config';

/**
 * Generic HL7 send shell. The caller supplies:
 *   - context (tenant/facility/patient ids)
 *   - kind (VXU vs QBP vs …) — one MessageKindConfig per kind
 *   - optional vaccinationId (for VXU of a single shot)
 *   - optional msh6 override
 *
 * The composer handles: pre-fill via kind.generate, editable HL7,
 * registry-aware MSH-6 rewrite, POST via kind.send, loading/error/ack.
 * Every future message type is a new MessageKindConfig, not a new component.
 */
@Component({
  selector: 'app-message-composer',
  standalone: true,
  imports: [FormsModule, ButtonModule, CheckboxModule, MessageModule, ProgressBarModule, SelectModule, TooltipModule, CodeEditorComponent, AckDisplayComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="composer">
      @if (loadingMessage()) {
        <p-progressbar mode="indeterminate" [style]="{height: '3px'}" />
      }

      @if (showRegistryControls()) {
        <div class="composer-options">
          <div class="composer-registry">
            <label for="composer-registry">Target IIS</label>
            <p-select
              inputId="composer-registry"
              [options]="registryOptions()"
              optionLabel="name"
              optionValue="id"
              [ngModel]="selectedRegistryId()"
              (ngModelChange)="selectedRegistryId.set($event)"
              [placeholder]="registryPlaceholder()"
              [showClear]="true"
              styleClass="w-full"
            />
          </div>
          <div class="composer-msh6">
            <p-checkbox inputId="composer-msh6" [binary]="true" [(ngModel)]="rewriteMsh6" />
            <label for="composer-msh6">Update MSH-6 on registry change</label>
          </div>
        </div>
      }

      <div class="composer-editor">
        <div class="composer-editor-toolbar">
          <span class="composer-editor-label">HL7v2 message</span>
          <span class="spacer"></span>
          <p-button icon="pi pi-copy" [text]="true" [rounded]="true" size="small" pTooltip="Copy to clipboard" ariaLabel="Copy HL7" (onClick)="copy()" />
        </div>
        <!-- Sent exactly as typed: the editor only highlights. -->
        <sui-code-editor [(content)]="hl7" language="hl7v2" [placeholder]="kind().placeholder" height="320px" />
        @if (kind().hint) {
          <small class="composer-hint">{{ kind().hint }}</small>
        }
      </div>

      <!-- Hints on the left; Reset then Send at the right edge, Send last, as in a form footer. -->
      <div class="composer-actions">
        <div class="composer-info">
          @if (!targetRegistryId() && registriesLoaded()) {
            <small class="composer-no-iis">No IIS connection to send to: add one in IIS Settings.</small>
          }
        </div>
        <p-button label="Reset" severity="secondary" [text]="true" (onClick)="reset()" />
        <p-button label="Send" icon="pi pi-send" [loading]="sending()" [disabled]="!hl7().trim() || !targetRegistryId()" (onClick)="send()" />
      </div>

      @if (error()) {
        <p-message severity="error" [text]="error()!" />
      }

      @if (ack()) {
        <app-ack-display [ack]="ack()" />
      }
    </div>
  `,
  styles: `
    .composer { display: flex; flex-direction: column; gap: 1rem; }
    .composer-options { display: flex; flex-wrap: wrap; gap: 1rem; align-items: flex-end; }
    .composer-registry { min-width: 220px; flex: 1; }
    .composer-registry label { display: block; font-size: 0.8rem; font-weight: 500; margin-bottom: 0.25rem; }
    .composer-msh6 { display: flex; align-items: center; gap: 0.5rem; font-size: 0.85rem; }
    .composer-actions { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
    .composer-info { flex: 1; min-width: 12rem; }
    .composer-no-iis { color: var(--p-text-muted-color); font-size: 0.8rem; }
    .composer-editor { display: flex; flex-direction: column; gap: 0.5rem; }
    .composer-editor-toolbar { display: flex; align-items: center; gap: 0.25rem; }
    .composer-editor-label { font-size: 0.85rem; font-weight: 600; color: var(--p-text-color); }
    .composer-hint { color: var(--p-text-muted-color); font-size: 0.8rem; }
    .spacer { flex: 1; }
  `,
})
export class MessageComposerComponent {
  private readonly registryService = inject(ImmunizationRegistryService);

  readonly context = input.required<MessagingContext>();
  readonly kind = input.required<MessageKindConfig>();
  readonly vaccinationId = input<number | undefined>(undefined);
  readonly initialHl7 = input<string | undefined>(undefined);
  /** Hides the Target IIS + MSH-6 controls (VXU wizard owns its own IIS step). */
  readonly showRegistryControls = input(true);
  /** Registry to send to (e.g. the one picked in a wizard); unset sends to the default registry. */
  readonly registryId = input<number | null | undefined>(undefined);
  /** After each send, answered or failed: the host may reload what the IIS's answer changed (feedback). */
  readonly sent = output<void>();

  readonly hl7 = signal('');
  readonly sending = signal(false);
  readonly loadingMessage = signal(false);
  readonly error = signal<string | null>(null);
  readonly ack = signal<AcknowledgementObject<Feedback> | undefined>(undefined);
  readonly rewriteMsh6 = signal(true);

  // Registry selection (optional override)
  readonly registries = signal<ImmunizationRegistry[]>([]);
  readonly selectedRegistryId = linkedSignal<number | undefined>(() => this.registryId() ?? undefined);
  readonly registryOptions = computed(() =>
    this.registries().map((r) => ({id: r.id, name: r.name ?? `Registry ${r.id}`})),
  );
  readonly registriesLoaded = signal(false);
  /** The app's current IIS (picked in the app, else the default one, else the first), once the store has them. */
  private readonly currentRegistryId = inject(Store).selectSignal(selectCurrentRegistryId);
  /**
   * Where Send goes when no IIS is picked: the app's current IIS, else the
   * user's default IIS, else the first. The send endpoints need an IIS, so
   * "none picked" can no longer mean "send without one".
   */
  readonly fallbackRegistryId = computed<number | undefined>(() => {
    const registries = this.registries();
    const current = this.currentRegistryId();
    if (current !== null && current !== undefined && registries.some((r) => r.id === current)) return current;
    return (registries.find((r) => r.default) ?? registries[0])?.id;
  });
  /** The IIS Send goes to: the picked one, else the fallback. */
  readonly targetRegistryId = computed(() => this.selectedRegistryId() ?? this.fallbackRegistryId());
  readonly registryPlaceholder = computed(() => {
    const id = this.fallbackRegistryId();
    const fallback = this.registryOptions().find((r) => r.id === id);
    return fallback ? `Current IIS (${fallback.name})` : 'No IIS connection';
  });

  constructor() {
    // Load registries once
    this.registryService.readImmRegistries().subscribe({
      next: (regs) => {
        this.registries.set(regs);
        this.registriesLoaded.set(true);
      },
      error: () => this.registriesLoaded.set(true),
    });

    // Pre-fill from kind.generate or initialHl7 when kind/context changes
    effect(() => {
      const kind = this.kind();
      const ctx = this.context();
      const vaccId = this.vaccinationId();
      const initial = this.initialHl7();
      if (initial !== undefined) {
        this.hl7.set(initial);
        return;
      }
      if (!kind.generate) {
        this.hl7.set('');
        return;
      }
      this.loadingMessage.set(true);
      this.error.set(null);
      kind.generate(ctx, vaccId).subscribe({
        next: (msg) => {
          this.hl7.set(this.applyMsh6(msg));
          this.loadingMessage.set(false);
        },
        error: (err) => {
          this.error.set(err?.error?.message ?? err?.message ?? 'Could not load HL7 message');
          this.loadingMessage.set(false);
        },
      });
    });

    // Rewrite MSH-6 when the registry changes (if enabled). The message is read
    // untracked: a rewrite on every keystroke would undo an MSH-6 typed on purpose.
    effect(() => {
      const id = this.targetRegistryId();
      if (!this.rewriteMsh6() || id === undefined) return;
      const reg = this.registries().find((r) => r.id === id);
      if (reg?.receivingFacility) {
        const facility = reg.receivingFacility;
        untracked(() => this.hl7.set(this.updateMsh6(this.hl7(), facility)));
      }
    });
  }

  send(): void {
    const kind = this.kind();
    const ctx = this.context();
    const vaccId = this.vaccinationId();
    const registryId = this.targetRegistryId();
    this.sending.set(true);
    this.error.set(null);
    this.ack.set(undefined);
    kind.send(ctx, vaccId, this.hl7(), registryId).subscribe({
      next: (a) => {
        this.ack.set(a);
        this.sending.set(false);
        this.sent.emit();
      },
      error: (err) => {
        const msg = err?.error?.error ?? err?.error?.message ?? err?.message ?? 'Send failed';
        this.error.set(typeof err?.error === 'string' ? err.error : msg);
        this.sending.set(false);
        this.sent.emit();
      },
    });
  }

  copy(): void {
    void navigator.clipboard?.writeText(this.hl7());
  }

  reset(): void {
    this.error.set(null);
    this.ack.set(undefined);
    // Re-trigger generate by re-setting hl7 from kind
    const kind = this.kind();
    const ctx = this.context();
    const vaccId = this.vaccinationId();
    if (kind.generate) {
      this.loadingMessage.set(true);
      kind.generate(ctx, vaccId).subscribe({
        next: (msg) => {
          this.hl7.set(this.applyMsh6(msg));
          this.loadingMessage.set(false);
        },
        error: () => this.loadingMessage.set(false),
      });
    } else {
      this.hl7.set('');
    }
  }

  private applyMsh6(msg: string): string {
    const id = this.targetRegistryId();
    if (!this.rewriteMsh6() || id === undefined) return msg;
    const reg = this.registries().find((r) => r.id === id);
    return reg?.receivingFacility ? this.updateMsh6(msg, reg.receivingFacility) : msg;
  }

  /** Replace MSH-6 (field 6, 1-indexed after segment name) with the registry's receiving facility. */
  private updateMsh6(message: string, receivingFacility: string): string {
    if (!message.startsWith('MSH|^~\\&|')) return message;
    let count = 0, start = 0;
    while (count++ < 5) start = message.indexOf('|', start + 1);
    const end = message.indexOf('|', start + 1);
    if (start < 0 || end < 0) return message;
    return message.substring(0, start + 1) + receivingFacility + message.substring(end);
  }
}
