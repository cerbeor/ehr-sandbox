import {ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal} from '@angular/core';
import {ConfirmationService} from 'primeng/api';
import {ButtonModule} from 'primeng/button';
import {ConfirmDialogModule} from 'primeng/confirmdialog';
import {ImmunizationRegistry} from '../../core/models';
import {RegistryFormComponent} from '../../features/settings/registry-form/registry-form.component';
import {RegistryCheckComponent} from '../../features/settings/registry-check/registry-check.component';
import {RegistryDeletion} from '../../features/settings/registry-deletion';
import {RegistryListComponent} from '../../features/settings/registry-list/registry-list.component';

/**
 * The IIS connection step used by both the settings page and the global wizard.
 * Presents the shared `app-registry-list` (search, New, select) beside a
 * `registry-detail` that hosts `RegistryFormComponent` in edit/create/placeholder modes.
 *
 * The host owns persistence/navigation — this component owns only the browsing
 * state (`selectedId`/`draft`/`checking`), mirroring what `settings-page` already did.
 * The highlighted registry starts from `currentRegistryId` (the store's current
 * registry); picking or saving one emits `registrySelected` so the host can make
 * it current. Its Delete confirms and deletes as the settings page does
 * (`RegistryDeletion`).
 * Keeping it here removes the duplication between `vxu-steps` and `settings-page`.
 */
@Component({
  selector: 'app-registry-step',
  standalone: true,
  imports: [ButtonModule, ConfirmDialogModule, RegistryFormComponent, RegistryCheckComponent, RegistryListComponent],
  providers: [ConfirmationService, RegistryDeletion],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="step-panel">
      <p>{{ description() }}</p>

      <div class="registry-step">
        <app-registry-list
          [registries]="registries()"
          [selectedId]="selectedRegistryId()"
          [loading]="registriesLoading()"
          emptyMessage="No IIS connections yet. Create one, or skip to use whatever the IIS defaults to."
          (pick)="pickRegistry($event)"
          (create)="startNewRegistry()"
        />

        <div class="registry-detail">
          @if (editingRegistry(); as reg) {
            <app-registry-form [registry]="reg" (saved)="onRegistrySaved($event)" (checkRequested)="onRegistryCheck($event)" (duplicate)="duplicateRegistry()" (deleted)="onRegistryDelete($event)" />
          } @else if (creatingRegistry()) {
            <app-registry-form [registry]="draftRegistry()" (saved)="onRegistrySaved($event)" />
          } @else {
            <p class="empty">Pick an IIS connection, or create one with New.</p>
          }
        </div>
      </div>

      @if (checkingRegistry(); as registry) {
        <app-registry-check [registry]="registry" />
      }

      <div class="step-actions">
        @if (showSkip()) {
          <p-button label="Skip — use default" severity="secondary" [text]="true" icon="pi pi-forward" (onClick)="skipped.emit()" />
        }
        @if (canContinue()) {
          <p-button label="Continue" icon="pi pi-arrow-right" (onClick)="continued.emit()" />
        }
      </div>

      <p-confirmdialog />
    </div>
  `,
  styles: `
    .step-panel { display: flex; flex-direction: column; gap: 1rem; padding: 1rem 0; }
    .step-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .registry-step { display: grid; grid-template-columns: minmax(220px, 280px) 1fr; gap: 1rem; align-items: start; }
    @media (max-width: 640px) { .registry-step { grid-template-columns: 1fr; } }
    .registry-detail { min-width: 0; }
    .empty { color: var(--p-text-muted-color); font-size: 0.9rem; }
  `,
})
export class RegistryStepComponent {
  private readonly registryDeletion = inject(RegistryDeletion);

  readonly registries = input.required<ImmunizationRegistry[]>();
  readonly registriesLoading = input(false);
  /** Human-readable lead above the split. */
  readonly description = input('Configure the remote IIS to send to. The default registry is used when this step is skipped.');
  /** Show Skip button (settings page may not want it). */
  readonly showSkip = input(true);
  /** Gate the Continue button (caller can hide it until a registry is picked, etc.). */
  readonly canContinue = input(true);
  /** The registry to highlight on entry, e.g. the store's current registry. */
  readonly currentRegistryId = input<number | null | undefined>(undefined);

  readonly skipped = output<void>();
  readonly continued = output<void>();
  readonly registrySelected = output<ImmunizationRegistry>();

  readonly selectedRegistryId = linkedSignal<number | undefined>(() => this.currentRegistryId() ?? undefined);
  readonly draftRegistry = signal<ImmunizationRegistry | undefined>(undefined);
  readonly checkingRegistry = signal<ImmunizationRegistry | undefined>(undefined);

  readonly creatingRegistry = computed(() => this.draftRegistry() !== undefined);
  readonly editingRegistry = computed(() => {
    const draft = this.draftRegistry();
    if (draft) return undefined;
    const id = this.selectedRegistryId();
    return id !== undefined ? this.registries().find(r => r.id === id) : undefined;
  });

  pickRegistry(registry: ImmunizationRegistry): void {
    this.draftRegistry.set(undefined);
    this.selectedRegistryId.set(registry.id);
    this.registrySelected.emit(registry);
  }

  startNewRegistry(): void {
    this.selectedRegistryId.set(undefined);
    this.draftRegistry.set({});
  }

  onRegistrySaved(registry: ImmunizationRegistry): void {
    this.draftRegistry.set(undefined);
    this.selectedRegistryId.set(registry.id);
    this.registrySelected.emit(registry);
  }

  onRegistryCheck(registry: ImmunizationRegistry): void {
    this.checkingRegistry.set(registry);
  }

  duplicateRegistry(): void {
    const current = this.editingRegistry();
    if (!current) return;
    this.selectedRegistryId.set(undefined);
    this.draftRegistry.set({...current, id: undefined, default: false, name: `${current.name ?? 'Registry'} copy`});
  }

  /** Deletes once confirmed; the store drops the registry, and the host's current one if it was. */
  onRegistryDelete(id: number): void {
    this.registryDeletion.confirmDelete(id, () => {
      if (this.selectedRegistryId() === id) {
        this.selectedRegistryId.set(undefined);
      }
    });
  }
}
