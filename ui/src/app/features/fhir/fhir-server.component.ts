import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {FhirRestClientComponent} from '@cerbeor/sandbox-ui/fhir';
import {Store} from '@ngrx/store';
import {SelectButtonModule} from 'primeng/selectbutton';
import {SettingsService} from '../../core/services/settings.service';
import {selectRouteFacilityId} from '../../core/store/router.selectors';

export type FhirVersion = 'R4' | 'R5';

/**
 * FHIR REST test client against this EHR's own FHIR server for the current
 * facility (`{api}/fhir/{R4|R5}/{facilityId}`), e.g. to see how it handles
 * resources a registry would push.
 */
@Component({
  selector: 'app-fhir-server',
  imports: [FormsModule, SelectButtonModule, FhirRestClientComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div>
          <h1>FHIR</h1>
          <p class="subtitle">REST test client for this EHR's FHIR server, scoped to the facility.</p>
        </div>
        <p-selectbutton
          [options]="versions"
          [ngModel]="version()"
          (ngModelChange)="version.set($event ?? version())"
          [allowEmpty]="false"
          ariaLabel="FHIR version"
        />
      </header>

      @if (baseUrl(); as base) {
        <sui-fhir-rest-client [baseUrl]="base" />
      }
    </div>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      max-width: 960px;
    }
    .page-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 1rem;
      flex-wrap: wrap;
    }
    .page-header h1 {
      margin: 0;
      font-size: 1.35rem;
      font-weight: 650;
      letter-spacing: -0.02em;
    }
    .subtitle {
      margin: 2px 0 0;
      color: var(--app-text-muted);
      font-size: 0.9rem;
    }
  `,
})
export class FhirServerComponent {
  private readonly settings = inject(SettingsService);
  private readonly facilityId = inject(Store).selectSignal(selectRouteFacilityId);

  readonly versions: FhirVersion[] = ['R5', 'R4'];
  readonly version = signal<FhirVersion>('R5');

  readonly baseUrl = computed(() => {
    const facilityId = this.facilityId();
    return facilityId > 0 ? `${this.settings.getApiUrl()}/fhir/${this.version()}/${facilityId}` : null;
  });
}
