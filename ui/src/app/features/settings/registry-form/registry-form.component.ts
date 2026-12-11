import {ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, output, signal} from '@angular/core';
import {FormGroup, FormsModule, ReactiveFormsModule} from '@angular/forms';
import {Store} from '@ngrx/store';
import {ButtonModule} from 'primeng/button';
import {CheckboxModule} from 'primeng/checkbox';
import {InputTextModule} from 'primeng/inputtext';
import {MessageModule} from 'primeng/message';
import {PasswordModule} from 'primeng/password';
import {SelectButtonModule} from 'primeng/selectbutton';
import {TextareaModule} from 'primeng/textarea';
import {TooltipModule} from 'primeng/tooltip';
import {ImmunizationRegistry} from '../../../core/models';
import {ImmunizationRegistryService} from '../../../core/services';
import {RegistryActions} from '../../../core/store/registry/registry.actions';
import {EntityFormComponent} from '../../../shared/forms/entity-form.component';
import {FormFooterComponent} from '../../../shared/forms/form-footer.component';
import {FormConfig} from '../../../shared/forms/form-config';
import {FormEngineService} from '../../../shared/forms/form-engine.service';
import {AUTH_METHODS, parseHeaders, RegistryAuthMethod, registryAuthMethod} from '../registry-summary';
import {HeaderRowsComponent} from './header-rows.component';
import {REGISTRY_ENGINE_CONFIG, REGISTRY_FORM_CONFIG} from './registry-form.config';

/** Connection settings for one immunization registry. */
@Component({
  selector: 'app-registry-form',
  standalone: true,
  imports: [
    FormsModule,
    ReactiveFormsModule,
    ButtonModule,
    CheckboxModule,
    InputTextModule,
    MessageModule,
    PasswordModule,
    SelectButtonModule,
    TextareaModule,
    TooltipModule,
    EntityFormComponent,
    FormFooterComponent,
    HeaderRowsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="registry-form" [formGroup]="form()" (ngSubmit)="submit()">
      <div class="form-dialog-body">
        <app-entity-form [config]="config" [form]="form()">
          <section formCard class="card card--wide" aria-labelledby="registry-facility-title">
            <header class="card-header"><h3 id="registry-facility-title">IIS facility / FHIR tenant</h3></header>
            <div class="card-body facility-body">
              <div class="field facility-field">
                <label for="registry-facility-id">IIS facility id</label>
                <input pInputText id="registry-facility-id" formControlName="iisFacilityId" autocomplete="off" />
              </div>
              <dl class="facility-uses">
                <dt>HL7v2 SOAP</dt>
                <dd>
                  @if (!facilityId()) {
                    No facility id sent.
                  } @else if (authMethod() === 'basic') {
                    Sent as the facility id, with the username and password (HL7v2 and FHIR messaging endpoints).
                  } @else {
                    <span class="hint--warn">Not sent: the SOAP facility id only goes with Username &amp; password.</span>
                  }
                </dd>
                <dt>FHIR</dt>
                <dd>
                  @if (!fhirUrl()) {
                    No FHIR RESTful API URL set.
                  } @else if (facilityId()) {
                    On multitenant FHIR servers, the tenant in the URL: requests go to
                    <code class="url-preview">{{ fhirUrl() }}/<mark>{{ facilityId() }}</mark>/…</code>
                  } @else {
                    No tenant: requests go to <code class="url-preview">{{ fhirUrl() }}/…</code>
                  }
                </dd>
              </dl>
            </div>
          </section>

          <section formCard class="card card--wide" aria-labelledby="registry-auth-title">
            <header class="card-header"><h3 id="registry-auth-title">Authentication</h3></header>
            <div class="card-body">
              <p-selectbutton
                [options]="authMethods"
                optionLabel="label"
                optionValue="value"
                [allowEmpty]="false"
                [ngModel]="authMethod()"
                (ngModelChange)="authMethod.set($event)"
                [ngModelOptions]="{standalone: true}"
                ariaLabelledBy="registry-auth-title"
              />
              @switch (authMethod()) {
                @case ('basic') {
                  <div class="field-row">
                    <div class="field">
                      <label for="registry-username">Username</label>
                      <input pInputText id="registry-username" formControlName="iisUsername" autocomplete="off" />
                    </div>
                    <div class="field">
                      <label for="registry-password">Password</label>
                      <p-password inputId="registry-password" formControlName="iisPassword" [feedback]="false" [toggleMask]="true" [fluid]="true" autocomplete="new-password" />
                    </div>
                  </div>
                  @if (!username()) {
                    <small class="hint hint--warn"><i class="pi pi-info-circle" aria-hidden="true"></i> Without a username, the password is sent as a Bearer token.</small>
                  }
                  <small class="hint">Sent as <code>Authorization: Basic …</code> on FHIR requests, and as the HL7v2 SOAP username and password.</small>
                }
                @case ('token') {
                  <div class="field">
                    <label for="registry-token">Token</label>
                    <div class="token-field">
                      @if (tokenVisible()) {
                        <textarea pTextarea id="registry-token" class="token-text" formControlName="iisPassword" rows="3" spellcheck="false" autocomplete="off"></textarea>
                      } @else {
                        <input pInputText id="registry-token" type="password" formControlName="iisPassword" autocomplete="off" />
                      }
                      <p-button
                        [icon]="tokenVisible() ? 'pi pi-eye-slash' : 'pi pi-eye'"
                        severity="secondary"
                        [text]="true"
                        [ariaLabel]="tokenVisible() ? 'Hide the token' : 'Show the token'"
                        [pTooltip]="tokenVisible() ? 'Hide' : 'Show'"
                        (onClick)="tokenVisible.set(!tokenVisible())"
                      />
                    </div>
                  </div>
                  <small class="hint">Sent as <code>Authorization: Bearer &lt;token&gt;</code> on FHIR requests. HL7v2 SOAP messages carry no credentials.</small>
                }
                @case ('none') {
                  <p class="hint">No credentials are sent: no <code>Authorization</code> header on FHIR requests, no username on HL7v2 SOAP messages.</p>
                }
              }
            </div>
          </section>

          <section formCard class="card card--wide">
            <header class="card-header">
              <h3>
                <button type="button" class="advanced-toggle" aria-controls="registry-advanced" [attr.aria-expanded]="advancedOpen()" (click)="advancedOpen.set(!advancedOpen())">
                  <i class="pi" [class.pi-chevron-right]="!advancedOpen()" [class.pi-chevron-down]="advancedOpen()" aria-hidden="true"></i>
                  Advanced
                </button>
              </h3>
              @if (!advancedOpen() && advancedSummary()) {
                <span class="advanced-summary">{{ advancedSummary() }}</span>
              }
            </header>
            @if (advancedOpen()) {
              <div class="card-body" id="registry-advanced">
                <div class="field">
                  <span class="field-label" id="registry-headers-label">Extra headers</span>
                  <app-header-rows formControlName="headers" aria-labelledby="registry-headers-label" />
                  <small class="hint">Added to every FHIR request.</small>
                </div>
              </div>
            }
          </section>
        </app-entity-form>

      @if (saveError(); as error) {
        <p-message severity="error" [text]="error" styleClass="full-width" />
      }

      </div>

      <app-form-footer [allowLift]="false">
        <ng-container actions>
        <p-checkbox
          inputId="default-registry"
          [binary]="true"
          [ngModel]="isDefault()"
          (ngModelChange)="isDefault.set($event)"
          [ngModelOptions]="{standalone: true}"
        />
        <label for="default-registry" class="default-label">Selected by default</label>

        <span class="actions-spacer"></span>

        @if (registry()?.id) {
          <p-button
            label="Create copy"
            icon="pi pi-copy"
            severity="secondary"
            [outlined]="true"
            pTooltip="Duplicate these settings as a new registry"
            tooltipPosition="top"
            (onClick)="duplicate.emit()"
          />
          <p-button
            label="Save & check"
            icon="pi pi-link"
            severity="secondary"
            [outlined]="true"
            [loading]="saving()"
            pTooltip="Save, then test connectivity and authentication"
            tooltipPosition="top"
            (onClick)="submit(true)"
          />
          <p-button
            label="Delete"
            icon="pi pi-trash"
            severity="danger"
            [text]="true"
            (onClick)="remove()"
          />
        }
        <p-button type="submit" label="Save" icon="pi pi-check" [loading]="saving()" />
        </ng-container>
      </app-form-footer>
    </form>
  `,
  styleUrl: './registry-form.component.scss',
})
export class RegistryFormComponent {
  private readonly store = inject(Store);
  private readonly engine = inject(FormEngineService);
  private readonly registryService = inject(ImmunizationRegistryService);

  readonly registry = input<ImmunizationRegistry | undefined>(undefined);

  readonly saved = output<ImmunizationRegistry>();
  /** Emitted after saving when the user asked to check the connection. */
  readonly checkRequested = output<ImmunizationRegistry>();
  readonly duplicate = output<void>();
  readonly deleted = output<number>();

  /** The cards the engine renders; Authentication and Advanced are this form's own. */
  readonly config: FormConfig<ImmunizationRegistry> = REGISTRY_FORM_CONFIG;
  readonly authMethods = AUTH_METHODS;
  /** Worked out from the saved credentials; applied to them on save. */
  readonly authMethod = linkedSignal<RegistryAuthMethod>(() => registryAuthMethod(this.registry() ?? {}));
  readonly advancedOpen = linkedSignal<ImmunizationRegistry | undefined, boolean>({source: () => this.registry(), computation: () => false});
  /** A revealed token shows in a multi-line box, so a long JWT can be read whole. */
  readonly tokenVisible = linkedSignal<ImmunizationRegistry | undefined, boolean>({source: () => this.registry(), computation: () => false});
  readonly saving = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly isDefault = signal(false);

  readonly form = linkedSignal<FormConfig<ImmunizationRegistry>, FormGroup>({
    source: () => REGISTRY_ENGINE_CONFIG,
    computation: (config, previous) =>
      this.engine.build(
        config,
        (previous?.value?.getRawValue() as Partial<ImmunizationRegistry>) ??
        this.registry() ??
        {},
      ),
  });

  /** Bumped on every value change: a FormGroup is not a signal. */
  private readonly formVersion = signal(0);
  readonly username = computed(() => {
    this.formVersion();
    return String(this.form().get('iisUsername')?.value ?? '').trim();
  });
  readonly facilityId = computed(() => {
    this.formVersion();
    return String(this.form().get('iisFacilityId')?.value ?? '').trim();
  });
  /** The FHIR base url, without a trailing slash, for the tenant preview. */
  readonly fhirUrl = computed(() => {
    this.formVersion();
    return String(this.form().get('iisFhirUrl')?.value ?? '').trim().replace(/\/+$/, '');
  });
  /** What the collapsed Advanced card holds, so nothing set there goes unnoticed. */
  readonly advancedSummary = computed(() => {
    this.formVersion();
    const headers = parseHeaders(this.form().get('headers')?.value).length;
    return headers ? `${headers} extra header${headers === 1 ? '' : 's'}` : '';
  });

  constructor() {
    effect(() => {
      const registry = this.registry();
      this.engine.reset(this.form(), REGISTRY_ENGINE_CONFIG, registry ?? {});
      this.isDefault.set(registry?.default ?? false);
      this.formVersion.update((version) => version + 1);
    });
    effect((onCleanup) => {
      const subscription = this.form().valueChanges.subscribe(() => this.formVersion.update((version) => version + 1));
      onCleanup(() => subscription.unsubscribe());
    });
  }

  submit(thenCheck = false): void {
    if (this.form().invalid) {
      this.form().markAllAsTouched();
      return;
    }
    const value = {
      ...this.engine.toEntity<ImmunizationRegistry>(this.form(), REGISTRY_ENGINE_CONFIG),
      ...this.credentialsFor(this.authMethod()),
    };
    const existing = this.registry();
    const payload = {
      ...value,
      ...(existing?.id ? {id: existing.id} : {}),
      default: this.isDefault(),
    } as ImmunizationRegistry;

    this.saving.set(true);
    this.saveError.set(null);

    const request = existing?.id
      ? this.registryService.putImmRegistry(payload)
      : this.registryService.postImmRegistry(payload);

    request.subscribe({
      next: (result) => {
        this.saving.set(false);
        this.store.dispatch(RegistryActions.loadRegistries());
        this.saved.emit(result);
        if (thenCheck) {
          this.checkRequested.emit(result);
        }
      },
      error: (error: { error?: { message?: string }; message?: string }) => {
        this.saving.set(false);
        this.saveError.set(
          error?.error?.message ?? error?.message ?? 'Could not save these settings',
        );
      },
    });
  }

  remove(): void {
    const id = this.registry()?.id;
    if (id) {
      this.deleted.emit(id);
    }
  }

  /**
   * The backend tells the methods apart by what is saved, so a token is saved
   * without a username, and None without either.
   */
  private credentialsFor(method: RegistryAuthMethod): Partial<ImmunizationRegistry> {
    if (method === 'token') return {iisUsername: ''};
    if (method === 'none') return {iisUsername: '', iisPassword: ''};
    return {};
  }
}
