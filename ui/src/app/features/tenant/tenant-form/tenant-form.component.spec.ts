import {of, throwError} from 'rxjs';
import {aTenant, ComponentHarness, renderComponent} from '../../../../testing';
import {Flavor} from '../../../core/models';
import {TenantService} from '../../../core/services';
import {initialState as tenantInitial} from '../../../core/store/tenant/tenant.reducer';
import {TenantFormComponent} from './tenant-form.component';

const FLAVORS: Flavor[] = [
  {key: 'SINGLENAME', description: 'One name', hidden: false},
  {key: 'R4', description: 'FHIR R4', hidden: false},
  {key: 'R5', description: 'Hidden', hidden: true},
];

describe('TenantFormComponent', () => {
  let tenants: jasmine.SpyObj<TenantService>;

  beforeEach(() => {
    tenants = jasmine.createSpyObj<TenantService>('TenantService', ['getRandom', 'postTenant']);
  });

  async function render(): Promise<ComponentHarness<TenantFormComponent>> {
    return renderComponent(TenantFormComponent, {
      state: {tenant: {...tenantInitial, flavors: FLAVORS}},
      providers: [{provide: TenantService, useValue: tenants}],
    });
  }

  function nameInput(): HTMLInputElement {
    return document.querySelector<HTMLInputElement>('input[id$="nameDisplay"]')!;
  }

  function type(h: ComponentHarness<TenantFormComponent>, value: string): void {
    const input = nameInput();
    input.value = value;
    input.dispatchEvent(new Event('input'));
    h.detectChanges();
  }

  function shownActive(): string[] {
    return [...document.querySelectorAll('.flavor-item--active .flavor-key')].map((el) => el.textContent!.trim());
  }

  it('follows the name as it is typed: a flavor word typed in or taken out is seen at once', async () => {
    const h = await render();
    expect(h.component.availableFlavors().map((f) => f.key)).toEqual(['SINGLENAME', 'R4']);

    type(h, 'North Clinic SINGLENAME');
    // Typed spaces become underscores.
    expect(nameInput().value).toBe('North_Clinic_SINGLENAME');
    expect(h.component.form().get('nameDisplay')?.value).toBe('North_Clinic_SINGLENAME');
    expect([...h.component.activeFlavors()]).toEqual(['SINGLENAME']);
    expect(shownActive()).toEqual(['SINGLENAME']);
    expect(h.component.selectedFlavors().map((f) => f.key)).toEqual(['SINGLENAME']);

    type(h, 'North Clinic SINGLENAMES');
    expect(h.component.activeFlavors().size).toBe(0);
    expect(shownActive()).toEqual([]);

    // Mixed separators (only from JSON or code now): the backend reads R4 (after a space, at the end), not SINGLENAME.
    h.component.form().get('nameDisplay')?.setValue('North Clinic_SINGLENAME R4');
    expect([...h.component.activeFlavors()]).toEqual(['R4']);

    type(h, 'north clinic singlename');
    expect([...h.component.activeFlavors()]).toEqual(['SINGLENAME']);
  });

  it('edits the name when a flavor is picked or unpicked, keeping the rest of it', async () => {
    const h = await render();
    type(h, 'Hospital SINGLENAME');

    h.component.onFlavorsChange([FLAVORS[0], FLAVORS[1]]);
    h.detectChanges();
    // Tenant names avoid spaces: the picker joins every word with underscores.
    expect(nameInput().value).toBe('Hospital_SINGLENAME_R4');
    expect([...h.component.activeFlavors()]).toEqual(['SINGLENAME', 'R4']);
    expect(h.component.form().get('nameDisplay')?.dirty).toBeTrue();

    h.component.onFlavorsChange([FLAVORS[1]]);
    expect(h.component.form().get('nameDisplay')?.value).toBe('Hospital_R4');

    h.component.onFlavorsChange([]);
    expect(h.component.form().get('nameDisplay')?.value).toBe('Hospital');
    expect(h.component.activeFlavors().size).toBe(0);
  });

  it('reads the flavors of a name filled in at random or from JSON', async () => {
    tenants.getRandom.and.returnValue(of(aTenant({nameDisplay: 'Random_R4'})));
    const h = await render();

    h.component.fillRandom();
    expect([...h.component.activeFlavors()]).toEqual(['R4']);

    h.component.applyJson({nameDisplay: 'From json SINGLENAME'});
    expect([...h.component.activeFlavors()]).toEqual(['SINGLENAME']);

    tenants.getRandom.and.returnValue(throwError(() => new Error('offline')));
    h.component.fillRandom();
    expect(h.component.activeFlavors().size).toBe(0);
    expect(h.component.form().get('nameDisplay')?.value).toMatch(/^[A-Z][a-z]+[A-Z][a-z]+\d{3}$/);
  });

  it('caps the alias at 30 characters and fills it at random from the button before it', async () => {
    const h = await render();
    const alias = document.querySelector<HTMLInputElement>('input[id$="alias"]')!;
    expect(alias.getAttribute('maxlength')).toBe('30');

    document.querySelector<HTMLButtonElement>('button[aria-label="Random alias"]')!.click();
    h.detectChanges();
    const value = h.component.form().get('alias')?.value as string;
    expect(value).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    expect(value.length).toBeLessThanOrEqual(30);
    expect(alias.value).toBe(value);

    // From the JSON tab: kept as given, and the form will not save it.
    h.component.applyJson({nameDisplay: 'Clinic', alias: 'x'.repeat(31)});
    expect(h.component.form().get('alias')?.hasError('maxlength')).toBeTrue();
    h.component.submit();
    expect(tenants.postTenant).not.toHaveBeenCalled();
  });
});
