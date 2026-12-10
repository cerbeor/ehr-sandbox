import {ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked} from '@angular/core';
import {Store} from '@ngrx/store';
import {MenuItem, MessageService} from 'primeng/api';
import {ButtonModule} from 'primeng/button';
import {DialogModule} from 'primeng/dialog';
import {MenuModule} from 'primeng/menu';
import {ProgressSpinnerModule} from 'primeng/progressspinner';
import {TagModule} from 'primeng/tag';
import {TooltipModule} from 'primeng/tooltip';
import {Subscription} from 'rxjs';
import {BulkImportStatus} from '../../../core/models';
import {GroupService} from '../../../core/services/group.service';
import {selectGroupEntities} from '../../../core/store/group/group.selectors';
import {selectRouteFacilityId, selectRouteTenantId} from '../../../core/store/router.selectors';
import {BulkCompareDialogComponent, BulkCompareTarget} from './bulk-compare-dialog.component';
import {
  clockTime,
  exchangeSource,
  exchangeTag,
  failedStep,
  fileName,
  importBlocker,
  importPhase,
  ManifestEntry,
  MAX_ATTEMPTS,
  POLL_MS,
  readManifest,
  recordLabel,
  relativeTime,
  urlPath,
} from './bulk-import-state';

interface Preview {
  loading: boolean;
  total?: number;
  lines?: string[];
  error?: string;
}

/** How many records a file preview lists. */
const PREVIEW_LINES = 5;

/**
 * A group's bulk import from its IIS, as an asynchronous client: Start asks
 * the IIS for the group's data ($export, through the backend, which then asks
 * the IIS until the files are ready); the panel reads the backend's status by
 * itself while it waits, shows where the import is as a timeline, offers one
 * main action per state (the others in a menu), and lists the manifest's
 * files with a preview of each. Review and merge opens the old UI's merging
 * menu (BulkCompareDialogComponent).
 */
@Component({
  selector: 'app-bulk-importer',
  standalone: true,
  imports: [ButtonModule, DialogModule, MenuModule, ProgressSpinnerModule, TagModule, TooltipModule, BulkCompareDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bulk-importer" [attr.data-phase]="phase()">
      <ol class="timeline" aria-label="Import progress">
        <li [class]="stepClass(1)">
          <span class="dot"><i [class]="stepIcon(1)"></i></span>
          <div>
            <span class="title">Export requested</span>
            <span class="detail">{{ requestedDetail() }}</span>
          </div>
        </li>
        <li [class]="stepClass(2)">
          <span class="dot">
            @if (phase() === 'running') {
              <p-progress-spinner strokeWidth="6" ariaLabel="Waiting for the IIS" />
            } @else {
              <i [class]="stepIcon(2)"></i>
            }
          </span>
          <div>
            <span class="title">IIS preparing the files</span>
            <span class="detail">{{ preparingDetail() }}</span>
          </div>
        </li>
        <li [class]="stepClass(3)">
          <span class="dot"><i [class]="stepIcon(3)"></i></span>
          <div>
            <span class="title">Files ready</span>
            <span class="detail">{{ filesDetail() }}</span>
          </div>
        </li>
        <li [class]="stepClass(4)">
          <span class="dot"><i [class]="stepIcon(4)"></i></span>
          <div>
            <span class="title">Review and merge</span>
            <span class="detail">{{ phase() === 'ready' ? 'Compare with this facility’s records, then import' : '' }}</span>
          </div>
        </li>
      </ol>

      <div class="actions">
        @switch (phase()) {
          @case ('idle') {
            <p-button label="Start import" icon="pi pi-play" size="small" [disabled]="!!blocker() || starting()" [loading]="starting()" (onClick)="kickoff()" />
          }
          @case ('running') {
            <span class="live"><span class="pulse"></span>Checking every {{ pollSeconds }} s</span>
            <p-button label="Ask the IIS now" icon="pi pi-sync" size="small" severity="secondary" [outlined]="true" (onClick)="checkStatus(true)" />
            <p-button label="Cancel the export" icon="pi pi-ban" size="small" severity="danger" [text]="true" [loading]="cancelling()" [disabled]="cancelling()" (onClick)="cancel()" />
          }
          @case ('cancelled') {
            <p-button label="Start a new import" icon="pi pi-play" size="small" [disabled]="!!blocker() || starting()" [loading]="starting()" (onClick)="kickoff()" />
          }
          @case ('failed') {
            <p-button label="Start a new import" icon="pi pi-play" size="small" [disabled]="!!blocker() || starting()" [loading]="starting()" (onClick)="kickoff()" />
            @if (importStatus()?.checkUrl) {
              <p-button label="Ask the IIS again" icon="pi pi-sync" size="small" severity="secondary" [outlined]="true" (onClick)="checkStatus(true)" />
            }
          }
          @case ('ready') {
            <p-button label="Review and merge" icon="pi pi-arrow-right-arrow-left" size="small" [disabled]="!manifest()?.files?.length" (onClick)="compare()" />
          }
        }
        @if (menuItems().length) {
          <p-button icon="pi pi-ellipsis-h" size="small" severity="secondary" [text]="true" ariaLabel="More import actions" (onClick)="menu.toggle($event)" />
          <p-menu #menu [model]="menuItems()" [popup]="true" appendTo="body" />
        }
      </div>
      @if (phase() === 'failed') {
        <div class="failure" role="alert">
          <i class="pi pi-times-circle"></i>
          <div>
            <span class="title">{{ failureTitle() }}</span>
            <pre class="reason">{{ importStatus()?.error || 'The EHR gave no reason.' }}</pre>
          </div>
        </div>
      }
      @if (blocker(); as reason) {
        <p class="blocker"><i class="pi pi-info-circle"></i>{{ reason }}</p>
      }

      @if (manifest(); as m) {
        <table class="files">
          <thead>
            <tr><th>Resource</th><th>Count</th><th>File</th><th class="sr-only">Preview</th></tr>
          </thead>
          <tbody>
            @for (file of m.files; track file.url) {
              <tr>
                <td><p-tag [value]="file.type" severity="secondary" [rounded]="true" /></td>
                <td>{{ previews()[file.url]?.total ?? file.count ?? '—' }}</td>
                <td class="file" [pTooltip]="file.url" tooltipPosition="top">{{ fileName(file.url) }}</td>
                <td class="preview-toggle">
                  <p-button
                    [icon]="openPreview() === file.url ? 'pi pi-chevron-up' : 'pi pi-eye'"
                    size="small"
                    severity="secondary"
                    [text]="true"
                    [ariaLabel]="'Preview ' + fileName(file.url)"
                    (onClick)="togglePreview(file)"
                  />
                </td>
              </tr>
              @if (openPreview() === file.url) {
                <tr class="preview-row">
                  <td colspan="4">
                    @if (previews()[file.url]; as p) {
                      @if (p.loading) {
                        <span class="muted">Reading the file…</span>
                      } @else if (p.error) {
                        <span class="error">{{ p.error }}</span>
                      } @else if (!p.lines?.length) {
                        <span class="muted">No records in this file.</span>
                      } @else {
                        <ul>
                          @for (line of p.lines; track $index) { <li>{{ line }}</li> }
                        </ul>
                        @if ((p.total ?? 0) > p.lines!.length) {
                          <span class="muted">and {{ p.total! - p.lines!.length }} more</span>
                        }
                      }
                    }
                  </td>
                </tr>
              }
            } @empty {
              <tr><td colspan="4" class="muted">The IIS listed no files.</td></tr>
            }
          </tbody>
        </table>
        @if (m.errors.length) {
          <p class="file-errors"><i class="pi pi-exclamation-triangle"></i>The IIS also listed {{ m.errors.length }} error file{{ m.errors.length > 1 ? 's' : '' }} ({{ m.errors.map(fileNameOf).join(', ') }}): see the manifest.</p>
        }
      }

      @if (exchanges().length) {
        <section class="exchanges">
          <button
            pButton
            type="button"
            class="log-toggle"
            size="small"
            severity="secondary"
            [text]="true"
            [attr.aria-expanded]="logOpen()"
            aria-controls="bulk-exchange-log"
            (click)="logOpen.set(!logOpen())"
          >
            <i [class]="logOpen() ? 'pi pi-chevron-down' : 'pi pi-chevron-right'" pButtonIcon></i>
            <span pButtonLabel>Exchanges with the IIS ({{ exchanges().length }})</span>
          </button>
          @if (logOpen()) {
            <ol id="bulk-exchange-log" class="log" aria-label="Exchanges with the IIS, newest first">
              @for (exchange of exchanges(); track $index) {
                <li [class.log-note]="!exchange.method">
                  <span class="when">{{ clockTime(exchange.time) }}</span>
                  <span class="who">{{ exchangeSource(exchange) }}</span>
                  <p-tag [value]="exchangeTag(exchange).value" [severity]="exchangeTag(exchange).severity" />
                  <div class="what">
                    @if (exchange.method) {
                      <span class="request" [pTooltip]="exchange.url" tooltipPosition="top">{{ exchange.method }} {{ urlPath(exchange.url) }}</span>
                    }
                    <span class="summary">{{ exchange.summary }}</span>
                    @if (exchange.body) {
                      <details>
                        <summary>The IIS's answer</summary>
                        <pre>{{ exchange.body }}</pre>
                      </details>
                    }
                  </div>
                  <span class="took">{{ exchange.method ? (exchange.durationMs ?? 0) + ' ms' : '' }}</span>
                </li>
              }
            </ol>
          }
        </section>
      }
    </div>

    <p-dialog header="Export manifest" [visible]="resultOpen()" (visibleChange)="resultOpen.set($event)" [modal]="true" [style]="{width: 'min(900px, 96vw)'}">
      <pre class="json-view">{{ resultText() }}</pre>
    </p-dialog>

    <app-bulk-compare-dialog [target]="compareTarget()" (closed)="compareTarget.set(null)" />
  `,
  styleUrl: './bulk-importer.component.scss',
})
export class BulkImporterComponent {
  private readonly store = inject(Store);
  private readonly groupService = inject(GroupService);
  private readonly messageService = inject(MessageService);

  readonly groupId = input.required<number>();
  /** The tenant and facility, when not the url's (the group steps tutorial has none in its url). */
  readonly tenantId = input<number | undefined>(undefined);
  readonly facilityId = input<number | undefined>(undefined);
  private readonly routeTenantId = this.store.selectSignal(selectRouteTenantId);
  private readonly routeFacilityId = this.store.selectSignal(selectRouteFacilityId);
  protected readonly effectiveTenantId = computed(() => this.tenantId() ?? this.routeTenantId());
  protected readonly effectiveFacilityId = computed(() => this.facilityId() ?? this.routeFacilityId());
  private readonly groupEntities = this.store.selectSignal(selectGroupEntities);
  private readonly group = computed(() => this.groupEntities()[this.groupId()]);

  readonly pollSeconds = POLL_MS / 1000;
  readonly fileName = fileName;
  readonly fileNameOf = (entry: ManifestEntry) => fileName(entry.url);
  readonly clockTime = clockTime;
  readonly exchangeSource = exchangeSource;
  readonly exchangeTag = exchangeTag;
  readonly urlPath = urlPath;

  readonly importStatus = signal<BulkImportStatus | null>(null);
  readonly phase = computed(() => importPhase(this.importStatus()));
  readonly manifest = computed(() => readManifest(this.importStatus()?.result));
  /** Why Start is off for this group (no IIS, or no identifier from it). */
  readonly blocker = computed(() => (['idle', 'failed', 'cancelled'].includes(this.phase()) ? importBlocker(this.group()) : null));
  readonly failureTitle = computed(() =>
    failedStep(this.importStatus()) === 1 ? 'The IIS did not start the export' : 'The import stopped while the IIS prepared the files',
  );
  readonly starting = signal(false);
  readonly cancelling = signal(false);
  /** When this panel asked for the export, or the backend's Started time. */
  readonly requestedAt = signal<number | undefined>(undefined);
  /** Ticks while the panel is shown, for the "… ago" times. */
  readonly now = signal(Date.now());

  readonly resultOpen = signal(false);
  /** The import's exchanges with the IIS, newest first, and whether they show. */
  readonly exchanges = computed(() => [...(this.importStatus()?.exchanges ?? [])].reverse());
  readonly logOpen = signal(false);
  readonly resultText = computed(() => this.importStatus()?.result ?? '');
  readonly compareTarget = signal<BulkCompareTarget | null>(null);
  /** File previews by url, and the one shown. */
  readonly previews = signal<Record<string, Preview>>({});
  readonly openPreview = signal<string | null>(null);

  readonly requestedDetail = computed(() => {
    if (this.phase() === 'idle') return 'Not started';
    if (this.phase() === 'failed' && failedStep(this.importStatus()) === 1) return 'Refused';
    const at = relativeTime(this.requestedAt(), this.now());
    return at ? `Asked ${at}` : 'Requested';
  });
  readonly preparingDetail = computed(() => {
    const status = this.importStatus();
    const attempts = status?.lastAttemptCount ?? 0;
    const last = relativeTime(status?.lastAttemptTime, this.now());
    switch (this.phase()) {
      case 'running':
        return attempts ? `Asked ${attempts} of ${MAX_ATTEMPTS} times${last ? ` · last ${last}` : ''}` : 'Waiting for its first answer';
      case 'cancelled':
        return `Cancelled after ${attempts} check${attempts === 1 ? '' : 's'}${last ? ` · ${last}` : ''}`;
      case 'failed':
        return failedStep(status) === 2 ? `Failed after ${attempts} check${attempts === 1 ? '' : 's'}${last ? ` · ${last}` : ''}` : '';
      case 'ready':
        return 'Done';
      default:
        return '';
    }
  });
  readonly filesDetail = computed(() => {
    const m = this.manifest();
    if (this.phase() !== 'ready') return '';
    if (!m) return 'The IIS answered, but not with a manifest: see it in the menu.';
    const files = `${m.files.length} file${m.files.length === 1 ? '' : 's'}`;
    const at = relativeTime(m.transactionTime, this.now());
    return at ? `${files} · exported ${at}` : files;
  });

  /** The actions a state does not show as its main button. */
  readonly menuItems = computed<MenuItem[]>(() => {
    const phase = this.phase();
    const items: MenuItem[] = [];
    if (phase === 'ready') {
      items.push({label: 'View the manifest', icon: 'pi pi-code', command: () => this.viewResult()});
      items.push({label: 'Ask the IIS again', icon: 'pi pi-sync', command: () => this.checkStatus(true)});
    }
    if (phase === 'ready') {
      items.push({label: 'Start a new import', icon: 'pi pi-play', disabled: !!importBlocker(this.group()), command: () => this.kickoff()});
    }
    return items;
  });

  private pollTimer: ReturnType<typeof setTimeout> | undefined;
  private statusRead: Subscription | undefined;

  constructor() {
    const clock = setInterval(() => this.now.set(Date.now()), 5000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(clock);
      this.stopPolling();
    });

    // Another group: forget the previous one's import, then read this one's (the backend keeps it).
    effect(() => {
      const {tenantId, facilityId, groupId} = this.ctx();
      untracked(() => {
        this.stopPolling();
        this.importStatus.set(null);
        this.requestedAt.set(undefined);
        this.resultOpen.set(false);
        this.compareTarget.set(null);
        this.previews.set({});
        this.openPreview.set(null);
        if (tenantId > 0 && facilityId > 0 && groupId > 0) this.checkStatus(false);
      });
    });
  }

  private ctx() {
    return {tenantId: this.effectiveTenantId(), facilityId: this.effectiveFacilityId(), groupId: this.groupId()};
  }

  stepClass(step: number): string {
    const phase = this.phase();
    if (phase === 'failed') {
      const at = failedStep(this.importStatus());
      return step < at ? 'step step--done' : step === at ? 'step step--failed' : 'step';
    }
    if (phase === 'cancelled') return step === 1 ? 'step step--done' : step === 2 ? 'step step--cancelled' : 'step';
    const reached = {idle: 0, running: 1, ready: 3}[phase];
    if (step <= reached) return 'step step--done';
    if (step === reached + 1 && phase !== 'idle') return 'step step--active';
    return 'step';
  }

  stepIcon(step: number): string {
    const cls = this.stepClass(step);
    if (cls.includes('done')) return 'pi pi-check';
    if (cls.includes('failed')) return 'pi pi-times';
    if (cls.includes('cancelled')) return 'pi pi-ban';
    return step === 4 && this.phase() === 'ready' ? 'pi pi-arrow-right-arrow-left' : 'pi pi-circle';
  }

  /**
   * Asks the IIS for the group's data. The backend answers the IIS's HTTP code,
   * not a status, so the status is read right after.
   */
  kickoff(): void {
    const {tenantId, facilityId, groupId} = this.ctx();
    if (tenantId <= 0 || facilityId <= 0 || groupId <= 0 || importBlocker(this.group())) return;
    this.stopPolling();
    this.starting.set(true);
    this.groupService.groupBulkImportKickoff(tenantId, facilityId, groupId).subscribe({
      next: () => {
        this.starting.set(false);
        this.requestedAt.set(Date.now());
        this.previews.set({});
        this.openPreview.set(null);
        this.checkStatus(false);
      },
      error: (err) => {
        this.starting.set(false);
        this.messageService.add({severity: 'error', summary: 'Import failed to start', detail: err?.message ?? String(err), life: 3500});
      },
    });
  }

  /** Reads the status (forced: the backend asks the IIS now), then keeps reading while the IIS prepares the files. */
  checkStatus(force: boolean): void {
    const {tenantId, facilityId, groupId} = this.ctx();
    if (tenantId <= 0 || facilityId <= 0 || groupId <= 0) return;
    this.stopPolling();
    const read = force
      ? this.groupService.groupBulkImportStatusForceRefresh(tenantId, facilityId, groupId)
      : this.groupService.getGroupBulkImportStatus(tenantId, facilityId, groupId);
    this.statusRead = read.subscribe({
      next: (status) => this.show(status, groupId),
      error: (err) => this.messageService.add({severity: 'error', summary: 'Status check failed', detail: err?.message ?? String(err), life: 3500}),
    });
  }

  /**
   * Cancels the export while the IIS prepares the files. The IIS may refuse:
   * the import then goes on (the refusal is in its exchanges).
   */
  cancel(): void {
    const {tenantId, facilityId, groupId} = this.ctx();
    if (tenantId <= 0 || facilityId <= 0 || groupId <= 0 || this.phase() !== 'running') return;
    this.stopPolling();
    this.cancelling.set(true);
    this.groupService.groupBulkImportCancel(tenantId, facilityId, groupId).subscribe({
      next: (status) => {
        this.cancelling.set(false);
        this.show(status, groupId);
        if (this.phase() === 'running') {
          const last = status?.exchanges?.at(-1);
          const detail = last ? `${last.status ? last.status + ': ' : ''}${last.summary ?? ''}` : undefined;
          this.messageService.add({severity: 'warn', summary: 'The IIS did not cancel the export', detail, life: 5000});
        }
      },
      error: (err) => {
        this.cancelling.set(false);
        this.messageService.add({severity: 'error', summary: 'Cancel failed', detail: err?.error?.message ?? err?.message ?? String(err), life: 3500});
        this.checkStatus(false);
      },
    });
  }

  /** Shows a status read for a group, and keeps reading while the IIS prepares the files. */
  private show(status: BulkImportStatus | null | undefined, groupId: number): void {
    // A status of another group, read before the switch: dropped.
    if (groupId !== this.groupId()) return;
    this.importStatus.set(status ?? null);
    if (status?.status === 'Started' && status.lastAttemptTime && !this.requestedAt()) this.requestedAt.set(status.lastAttemptTime);
    this.now.set(Date.now());
    if (this.phase() === 'running') this.pollTimer = setTimeout(() => this.checkStatus(false), POLL_MS);
  }

  viewResult(): void {
    if (this.importStatus()?.result) this.resultOpen.set(true);
  }

  compare(): void {
    const {tenantId, facilityId, groupId} = this.ctx();
    const result = this.importStatus()?.result;
    if (tenantId <= 0 || facilityId <= 0 || groupId <= 0 || !result) return;
    const name = this.group()?.name;
    this.compareTarget.set({tenantId, facilityId, groupId, label: name || `Group ${groupId}`, result});
  }

  /** Shows a file's first records, read once by the backend (nothing is saved). */
  togglePreview(file: ManifestEntry): void {
    if (this.openPreview() === file.url) {
      this.openPreview.set(null);
      return;
    }
    this.openPreview.set(file.url);
    if (this.previews()[file.url] && !this.previews()[file.url].error) return;
    const {tenantId, facilityId, groupId} = this.ctx();
    const set = (preview: Preview) => this.previews.update((all) => ({...all, [file.url]: preview}));
    set({loading: true});
    this.groupService.getGroupBulkViewResult(tenantId, facilityId, groupId, file.url).subscribe({
      next: (records) => {
        const list = Array.isArray(records) ? records : [];
        set({loading: false, total: list.length, lines: list.slice(0, PREVIEW_LINES).map(recordLabel)});
      },
      error: (err) => set({loading: false, error: `Could not read the file: ${err?.message ?? err}`}),
    });
  }

  private stopPolling(): void {
    clearTimeout(this.pollTimer);
    this.pollTimer = undefined;
    this.statusRead?.unsubscribe();
    this.statusRead = undefined;
  }
}
