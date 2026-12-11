import {ChangeDetectionStrategy, Component, computed, input, output, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {ButtonModule} from 'primeng/button';
import {IconFieldModule} from 'primeng/iconfield';
import {InputIconModule} from 'primeng/inputicon';
import {InputTextModule} from 'primeng/inputtext';
import {TagModule} from 'primeng/tag';
import {ImmunizationRegistry} from '../../../core/models';
import {authMethodTag, registryAuthMethod, registryHost, registryProtocols} from '../registry-summary';

interface RegistryEntry {
  registry: ImmunizationRegistry;
  id: number | undefined;
  name: string;
  host: string;
  protocols: string[];
  auth: {tag: string; icon: string};
  searchText: string;
}

/**
 * The IIS connections to pick from, on the settings page and in the
 * step-by-step guides' IIS step: a search box and a New button on top, then
 * each connection with its host, the protocols its urls allow and how it
 * authenticates.
 */
@Component({
  selector: 'app-registry-list',
  standalone: true,
  imports: [FormsModule, ButtonModule, IconFieldModule, InputIconModule, InputTextModule, TagModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="registry-list">
      <div class="list-tools">
        <p-iconfield class="search">
          <p-inputicon styleClass="pi pi-search" />
          <input
            pInputText
            type="search"
            placeholder="Search"
            aria-label="Search IIS connections"
            [ngModel]="query()"
            (ngModelChange)="query.set($event)"
          />
        </p-iconfield>
        <p-button icon="pi pi-plus" label="New" size="small" ariaLabel="New IIS connection" (onClick)="create.emit()" />
      </div>

      <nav class="entries" aria-label="IIS connections">
        @for (entry of entries(); track entry.id) {
          <button
            type="button"
            class="registry"
            [class.registry--active]="entry.id === selectedId()"
            [attr.aria-current]="entry.id === selectedId() ? 'true' : null"
            (click)="pick.emit(entry.registry)"
          >
            <span class="registry-head">
              <span class="registry-name">{{ entry.name }}</span>
              @if (entry.registry.default) {
                <p-tag value="default" severity="success" [rounded]="true" />
              }
            </span>
            <span class="registry-host" [class.muted]="!entry.host">{{ entry.host || 'No URL yet' }}</span>
            <span class="registry-tags">
              @for (protocol of entry.protocols; track protocol) {
                <span class="chip">{{ protocol }}</span>
              }
              <span class="chip chip--auth"><i [class]="entry.auth.icon" aria-hidden="true"></i>{{ entry.auth.tag }}</span>
            </span>
          </button>
        } @empty {
          <p class="empty">{{ emptyText() }}</p>
        }
      </nav>
    </div>
  `,
  styleUrl: './registry-list.component.scss',
})
export class RegistryListComponent {
  readonly registries = input.required<ImmunizationRegistry[]>();
  readonly selectedId = input<number | undefined>(undefined);
  readonly loading = input(false);
  /** Shown when there is no connection at all. */
  readonly emptyMessage = input('No IIS connections yet. Create one to connect to an IIS.');

  readonly pick = output<ImmunizationRegistry>();
  readonly create = output<void>();

  readonly query = signal('');

  private readonly all = computed<RegistryEntry[]>(() =>
    this.registries().map((registry) => {
      const host = registryHost(registry);
      const protocols = registryProtocols(registry);
      const auth = authMethodTag(registryAuthMethod(registry));
      const name = registry.name || 'Unnamed registry';
      return {
        registry,
        id: registry.id,
        name,
        host,
        protocols,
        auth,
        searchText: [name, registry.description, registry.iisFhirUrl, registry.iisFhirMessagingUrl, registry.iisHl7Url, ...protocols, auth.tag]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
      };
    }),
  );

  readonly entries = computed(() => {
    const words = this.query().toLowerCase().split(/\s+/).filter(Boolean);
    return words.length ? this.all().filter((entry) => words.every((word) => entry.searchText.includes(word))) : this.all();
  });

  readonly emptyText = computed(() => {
    if (this.loading()) return 'Loading IIS connections…';
    if (this.query().trim() && this.registries().length) return `No IIS connection matches “${this.query().trim()}”.`;
    return this.emptyMessage();
  });
}
