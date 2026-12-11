import {HttpErrorResponse} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {Store} from '@ngrx/store';
import {ConfirmationService, MessageService} from 'primeng/api';
import {ImmunizationRegistryService} from '../../core/services';
import {RegistryActions} from '../../core/store/registry/registry.actions';

/**
 * Deleting an IIS connection, from the settings page or a step-by-step guide's
 * IIS step: confirm, delete, then drop it from the store, or say why the backend
 * refused (a connection that groups or subscriptions still use answers 409 with
 * their names). Provide it beside a component-level `ConfirmationService`, whose
 * `<p-confirmdialog />` the component renders.
 */
@Injectable()
export class RegistryDeletion {
  private readonly confirmationService = inject(ConfirmationService);
  private readonly registryService = inject(ImmunizationRegistryService);
  private readonly store = inject(Store);
  private readonly messageService = inject(MessageService);

  /** Asks to confirm, then deletes; `deleted` runs once the backend has removed it. */
  confirmDelete(id: number, deleted: () => void = () => undefined): void {
    this.confirmationService.confirm({
      header: 'Delete registry',
      message: 'These connection settings will be removed. This cannot be undone.',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.delete(id, deleted),
    });
  }

  private delete(id: number, deleted: () => void): void {
    this.registryService.deleteImmRegistry(id).subscribe({
      next: () => {
        this.store.dispatch(RegistryActions.deleteRegistrySuccess({registryId: id}));
        deleted();
        this.messageService.add({severity: 'success', summary: 'Registry deleted', life: 2500});
      },
      error: (error: HttpErrorResponse) => {
        this.messageService.add({
          severity: 'error',
          summary: 'Registry not deleted',
          detail: deleteErrorText(error),
          life: 8000,
        });
      },
    });
  }
}

/** The backend answers a refused delete in plain text; anything else falls back to the http message. */
export function deleteErrorText(error: HttpErrorResponse): string {
  const body: unknown = error?.error;
  if (typeof body === 'string' && body.trim()) {
    return body.trim();
  }
  return error?.message || 'The registry could not be deleted';
}
