import {ChangeDetectionStrategy, Component, computed, input} from '@angular/core';
import {FhirRestResponse} from '@cerbeor/sandbox-ui/fhir';
import {CodeEditorComponent} from '@cerbeor/sandbox-ui/ui';
import {ButtonModule} from 'primeng/button';
import {MessageModule} from 'primeng/message';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {readEhrFhirOutcome} from '../../core/services/fhir/fhir-client.service';

/**
 * What the backend answered to a FHIR send or read: status, the backend's
 * summary when it sent one (registry id, error message, the registry's
 * OperationOutcome) and the body exactly as served.
 */
@Component({
  selector: 'app-fhir-response',
  imports: [ButtonModule, MessageModule, TagModule, TooltipModule, CodeEditorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fhir-response">
      <div class="header">
        <p-tag [severity]="response().ok ? 'success' : 'danger'" [value]="status()" />
        @if (outcome()?.id; as id) {
          <span class="stored">{{ outcome()?.created ? 'Created as' : 'Stored as' }} <code>{{ id }}</code></span>
        }
        <span class="spacer"></span>
        <p-button
          icon="pi pi-copy"
          [rounded]="true"
          [text]="true"
          size="small"
          pTooltip="Copy the response"
          ariaLabel="Copy the response"
          (onClick)="copy()"
        />
      </div>
      @if (outcome()?.errorMessage; as message) {
        <p-message severity="error" [text]="message" />
      }
      @if (outcome()?.operationOutcome; as operationOutcome) {
        <span class="label">Registry OperationOutcome</span>
        <sui-code-editor [content]="operationOutcome" [readonly]="true" language="json" height="160px" />
      }
      @if (iisAnswer(); as answer) {
        <span class="label">IIS answer</span>
        <sui-code-editor [content]="answer" [readonly]="true" language="json" height="200px" />
      }
      @if (response().body) {
        <span class="label">Response body</span>
        <sui-code-editor [content]="response().body" [readonly]="true" language="json" height="200px" />
      } @else {
        <p class="empty">No body.</p>
      }
    </div>
  `,
  styles: `
    .fhir-response {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .header {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .spacer {
      flex: 1;
    }
    .stored,
    .label,
    .empty {
      font-size: 0.85rem;
    }
    .label {
      font-weight: 600;
    }
    .empty {
      margin: 0;
      color: var(--p-text-muted-color);
    }
  `,
})
export class FhirResponseComponent {
  readonly response = input.required<FhirRestResponse>();

  readonly outcome = computed(() => readEhrFhirOutcome(this.response().body));
  /** The registry's raw answer when the backend wraps it in an ack (`rawResult`), as FHIR messaging does. */
  readonly iisAnswer = computed(() => {
    try {
      const parsed: unknown = JSON.parse(this.response().body);
      const raw = (parsed as {rawResult?: unknown} | null)?.rawResult;
      return typeof raw === 'string' && raw ? raw : null;
    } catch {
      return null;
    }
  });
  readonly status = computed(() => {
    const r = this.response();
    return r.status === 0 ? r.statusText || 'No answer' : `${r.status} ${r.statusText}`.trim();
  });

  copy(): void {
    void navigator.clipboard?.writeText(this.response().body);
  }
}
