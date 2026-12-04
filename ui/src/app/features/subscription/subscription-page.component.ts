import {ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal, signal, untracked} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Store} from '@ngrx/store';
import {DataColumn, DataRow, DataTableComponent} from '@cerbeor/sandbox-ui/ui';
import {FhirRestResponse} from '@cerbeor/sandbox-ui/fhir';
import {ButtonModule} from 'primeng/button';
import {MessageModule} from 'primeng/message';
import {SelectModule} from 'primeng/select';
import {TabsModule} from 'primeng/tabs';
import {TagModule} from 'primeng/tag';
import {EhrSubscription} from '../../core/models';
import {SUBSCRIPTION_TOPICS, SubscriptionService} from '../../core/services/fhir/subscription.service';
import {selectCurrentFacility} from '../../core/store/facility/facility.selectors';
import {RegistryActions} from '../../core/store/registry/registry.actions';
import {selectAllRegistries, selectCurrentRegistryId} from '../../core/store/registry/registry.selectors';
import {selectRouteFacilityId, selectRouteTenantId} from '../../core/store/router.selectors';
import {FhirCustomSender, FhirPostComponent} from '../../shared/fhir-send/fhir-post.component';
import {FhirResponseComponent} from '../../shared/fhir-send/fhir-response.component';
import {recordSearchText} from '../../shared/util/search-text';
import {DashboardPanelComponent} from '../dashboard/dashboard-panel/dashboard-panel.component';

interface SubscriptionRow extends DataRow {
  searchText: string;
  name: string;
  status: string;
  topic: string;
  iis: string;
  endpoint: string;
  events: number | undefined;
}

type ManualMethod = 'POST' | 'PUT';

/**
 * The old UI's Subscription dashboard: subscribe the facility to an IIS
 * topic, see the subscription it holds, or write the Subscription by hand
 * from the sample the backend generates. Every send goes to the IIS picked
 * at the top; the backend stores the subscription the IIS answers with.
 */
@Component({
  selector: 'app-subscription-page',
  standalone: true,
  imports: [
    FormsModule,
    ButtonModule,
    MessageModule,
    SelectModule,
    TabsModule,
    TagModule,
    DataTableComponent,
    DashboardPanelComponent,
    FhirPostComponent,
    FhirResponseComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page">
      <header class="page-header">
        <div class="page-title">
          <h1>Subscriptions</h1>
          @if (facility(); as current) {
            <span class="subtitle">in {{ current.nameDisplay }}</span>
          }
        </div>
        <p-button label="Refresh" icon="pi pi-refresh" severity="secondary" [text]="true" [loading]="loading()" (onClick)="load()" />
      </header>
      <p class="intro">
        A FHIR Subscription asks an IIS to notify this facility when something it follows changes: the
        data quality issues of what the facility sent, its groups, its patients. The IIS posts its
        notifications to this EHR's FHIR server, at the endpoint the subscription names.
      </p>

      <div class="field">
        <label for="subscription-registry">Target IIS</label>
        <p-select
          inputId="subscription-registry"
          [options]="registryOptions()"
          optionLabel="name"
          optionValue="id"
          [ngModel]="registryId()"
          (ngModelChange)="registryId.set($event ?? undefined)"
          placeholder="Pick an IIS"
          emptyMessage="No IIS connection: add one in Settings"
        />
      </div>

      <p-tabs value="manage">
        <p-tablist>
          <p-tab value="manage">Manage subscriptions</p-tab>
          <p-tab value="manual">Write a subscription</p-tab>
        </p-tablist>
        <p-tabpanels>
          <p-tabpanel value="manage">
            <div class="grid">
              <app-dashboard-panel title="Subscribe to the IIS" icon="pi pi-bell">
                <div class="panel-content">
                  <div class="field">
                    <label for="subscription-topic">Topic</label>
                    <!-- Editable: a sandbox may subscribe to a topic the IIS does not offer. -->
                    <p-select
                      inputId="subscription-topic"
                      [options]="topics"
                      [editable]="true"
                      [ngModel]="topic()"
                      (ngModelChange)="topic.set($event ?? '')"
                      placeholder="Pick or type a topic"
                    />
                  </div>
                  <div class="actions">
                    <p-button
                      label="Subscribe"
                      icon="pi pi-send"
                      [loading]="subscribing()"
                      [disabled]="!registryId() || !topic().trim()"
                      (onClick)="subscribe()"
                    />
                    @if (!registryId()) {
                      <small class="hint">Pick a target IIS first.</small>
                    }
                  </div>
                  <small class="hint">Sends the IIS a Subscription for this facility on this topic.</small>
                  @if (subscribeResponse(); as response) {
                    <app-fhir-response [response]="response" />
                  }
                </div>
              </app-dashboard-panel>

              <app-dashboard-panel title="This facility's subscription" icon="pi pi-list" [count]="rows().length" [loading]="loading()">
                @if (error(); as message) {
                  <div class="panel-content"><p-message severity="error" [text]="message" /></div>
                }
                <sui-data-table
                  [rows]="rows()"
                  [columns]="columns"
                  [loading]="loading()"
                  [paginated]="false"
                  [clickable]="false"
                  [searchFields]="['searchText']"
                  searchPlaceholder="Search subscriptions"
                  emptyMessage="This facility has no subscription yet."
                  loadingMessage="Loading the subscription…"
                >
                  <ng-template #cell let-row let-column="column">
                    @switch (column.field) {
                      @case ('status') {
                        @if (row.status) {
                          <p-tag [value]="row.status" [severity]="row.status === 'active' ? 'success' : 'secondary'" [rounded]="true" />
                        } @else {
                          <span class="muted">—</span>
                        }
                      }
                      @case ('endpoint') {
                        <span class="url">{{ row.endpoint || '—' }}</span>
                      }
                      @case ('events') {
                        {{ row.events ?? '—' }}
                      }
                      @default {
                        {{ row[column.field] || '—' }}
                      }
                    }
                  </ng-template>
                </sui-data-table>
              </app-dashboard-panel>
            </div>
          </p-tabpanel>

          <p-tabpanel value="manual">
            <div class="manual">
              <p class="intro">
                The Subscription the backend generates for this facility and IIS, on the topic picked
                in Manage subscriptions. Edit it as you like: it is sent as typed.
              </p>
              <div class="field">
                <label for="subscription-method">Operation</label>
                <p-select
                  inputId="subscription-method"
                  [options]="methods"
                  optionLabel="label"
                  optionValue="value"
                  [ngModel]="method()"
                  (ngModelChange)="method.set($event)"
                />
              </div>
              <app-fhir-post
                [context]="context()"
                [registryId]="registryId()"
                [resource]="sample()"
                [loading]="sampleLoading()"
                [loadError]="sampleError()"
                [sender]="sender()"
                (sent)="load()"
              />
            </div>
          </p-tabpanel>
        </p-tabpanels>
      </p-tabs>
    </div>
  `,
  styleUrl: './subscription-page.component.scss',
})
export class SubscriptionPageComponent {
  private readonly store = inject(Store);
  private readonly subscriptions = inject(SubscriptionService);

  readonly topics = [...SUBSCRIPTION_TOPICS];
  readonly methods: {label: string; value: ManualMethod}[] = [
    {label: 'Create (POST)', value: 'POST'},
    {label: 'Update or create (PUT)', value: 'PUT'},
  ];

  readonly tenantId = this.store.selectSignal(selectRouteTenantId);
  readonly facilityId = this.store.selectSignal(selectRouteFacilityId);
  readonly facility = this.store.selectSignal(selectCurrentFacility);
  private readonly registries = this.store.selectSignal(selectAllRegistries);
  private readonly currentRegistryId = this.store.selectSignal(selectCurrentRegistryId);

  readonly registryOptions = computed(() =>
    this.registries().map((r) => ({id: r.id, name: r.name || `Registry ${r.id}`})),
  );
  /** Starts on the app's current IIS; changing it here changes only this page. */
  readonly registryId = linkedSignal<number | undefined>(() => this.currentRegistryId() ?? undefined);
  readonly topic = signal<string>(SUBSCRIPTION_TOPICS[0]);
  readonly method = signal<ManualMethod>('POST');

  readonly subscription = signal<EhrSubscription | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | undefined>(undefined);

  readonly subscribing = signal(false);
  readonly subscribeResponse = signal<FhirRestResponse | null>(null);

  readonly sample = signal('');
  readonly sampleLoading = signal(false);
  readonly sampleError = signal<string | null>(null);

  readonly context = computed(() => ({tenantId: this.tenantId(), facilityId: this.facilityId()}));

  readonly sender = computed<FhirCustomSender>(() => {
    const method = this.method();
    const tenantId = this.tenantId();
    const facilityId = this.facilityId();
    return {
      label: this.subscriptions.route(method, tenantId, facilityId),
      send: (body, registryId) => this.subscriptions.sendSubscription(method, tenantId, facilityId, registryId, body),
    };
  });

  readonly columns: DataColumn[] = [
    {field: 'name', header: 'Name'},
    {field: 'status', header: 'Status', width: '7rem'},
    {field: 'topic', header: 'Topic'},
    {field: 'iis', header: 'IIS'},
    {field: 'endpoint', header: 'Notified at'},
    {field: 'events', header: 'Events since start', width: '9rem'},
  ];

  readonly rows = computed<SubscriptionRow[]>(() => {
    const subscription = this.subscription();
    if (!subscription) return [];
    const registry = subscription.immunizationRegistry;
    const iis =
      typeof registry === 'object'
        ? (registry.name ?? '')
        : (this.registries().find((r) => r.id === registry)?.name ?? (registry ? `Registry ${registry}` : ''));
    return [
      {
        id: Number(subscription.identifier) || 1,
        searchText: recordSearchText(subscription, iis),
        name: subscription.name ?? '',
        status: subscription.status ?? '',
        topic: subscription.topic ?? '',
        iis,
        endpoint: subscription.notificationUrlLocation ?? '',
        events: subscription.subscriptionInfo?.eventsSinceSubscriptionStart,
      },
    ];
  });

  constructor() {
    this.store.dispatch(RegistryActions.loadRegistries());

    effect(() => {
      if (this.tenantId() > 0 && this.facilityId() > 0) untracked(() => this.load());
    });

    // The sample depends on the facility, the IIS and the topic; it only reads, nothing is sent.
    effect((onCleanup) => {
      const tenantId = this.tenantId();
      const facilityId = this.facilityId();
      const registryId = this.registryId();
      const topic = this.topic().trim();
      if (!(tenantId > 0 && facilityId > 0 && registryId)) {
        this.sample.set('');
        return;
      }
      this.sampleLoading.set(true);
      this.sampleError.set(null);
      const request = this.subscriptions.readSample(tenantId, facilityId, registryId, topic || undefined).subscribe({
        next: (sample) => {
          this.sample.set(sample);
          this.sampleLoading.set(false);
        },
        error: (err) => {
          this.sampleError.set(`The sample could not be generated: ${err?.message ?? err}`);
          this.sampleLoading.set(false);
        },
      });
      onCleanup(() => request.unsubscribe());
    });
  }

  /** The subscription the backend holds for this facility. */
  load(): void {
    this.loading.set(true);
    this.error.set(undefined);
    this.subscriptions.readSubscription(this.tenantId(), this.facilityId()).subscribe({
      next: (subscription) => {
        this.subscription.set(subscription ?? null);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(`The subscription could not be loaded: ${err?.message ?? err}`);
        this.loading.set(false);
      },
    });
  }

  subscribe(): void {
    const registryId = this.registryId();
    const topic = this.topic().trim();
    if (!registryId || !topic) return;
    this.subscribing.set(true);
    this.subscribeResponse.set(null);
    this.subscriptions.subscribe(this.tenantId(), this.facilityId(), registryId, topic).subscribe((response) => {
      this.subscribeResponse.set(response);
      this.subscribing.set(false);
      this.load();
    });
  }
}
