import {of, throwError} from 'rxjs';
import {aRegistry, ComponentHarness, renderComponent, resetFixtureIds} from '../../../../testing';
import {ImmunizationRegistry} from '../../../core/models';
import {ImmunizationRegistryService} from '../../../core/services';
import {RegistryFormComponent} from './registry-form.component';
import {REGISTRY_FORM_CONFIG} from './registry-form.config';

describe('RegistryFormComponent', () => {
  let h: ComponentHarness<RegistryFormComponent>;

  beforeEach(async () => {
    resetFixtureIds();
    h = await renderComponent(RegistryFormComponent, {});
  });

  it('renders the configured sections', () => {
    const titles = h.queryAll<HTMLElement>('app-form-card h3').map((el) => el.textContent?.trim());

    expect(titles).toEqual(REGISTRY_FORM_CONFIG.map((card) => card.title));
  });

  it('requires a nickname', () => {
    expect(h.component.form().get('name')?.hasError('required')).toBeTrue();
  });

  it('offers neither fill random nor lifting required rules', () => {
    // Settings describe local configuration, not data sent to a registry.
    const labels = h.queryAll<HTMLElement>('button').map((b) => b.textContent ?? '');

    expect(labels.some((l) => l.includes('Fill random'))).toBeFalse();
    expect(h.query('p-toggleswitch')).toBeNull();
  });

  it('blocks saving without a nickname', () => {
    let saved = 0;
    h.component.saved.subscribe(() => (saved += 1));

    h.component.submit();

    expect(saved).toBe(0);
  });
});

describe('RegistryFormComponent saving', () => {
  const existing = aRegistry({id: 4, name: 'Localhost', default: false});

  async function render(registry?: ImmunizationRegistry) {
    resetFixtureIds();
    const h = await renderComponent(RegistryFormComponent, {
      ...(registry ? {inputs: {registry}} : {}),
    });
    const service = h.fixture.debugElement.injector.get(ImmunizationRegistryService);
    return {h, service};
  }

  it('creates a registry that has no id yet', async () => {
    const {h, service} = await render();
    const post = spyOn(service, 'postImmRegistry').and.returnValue(of(aRegistry({id: 7})));
    h.component.form().get('name')?.setValue('New IIS');

    h.component.submit();

    expect(post).toHaveBeenCalled();
    expect((post.calls.mostRecent().args[0] as ImmunizationRegistry).name).toBe('New IIS');
  });

  it('updates an existing registry, keeping its id', async () => {
    const {h, service} = await render(existing);
    const put = spyOn(service, 'putImmRegistry').and.returnValue(of(existing));

    h.component.submit();

    expect((put.calls.mostRecent().args[0] as ImmunizationRegistry).id).toBe(4);
  });

  it('sends the default flag from the checkbox, not the form', async () => {
    const {h, service} = await render(existing);
    const put = spyOn(service, 'putImmRegistry').and.returnValue(of(existing));
    h.component.isDefault.set(true);

    h.component.submit();

    expect((put.calls.mostRecent().args[0] as ImmunizationRegistry).default).toBeTrue();
  });

  it('asks for a connection check only when requested', async () => {
    const {h, service} = await render(existing);
    spyOn(service, 'putImmRegistry').and.returnValue(of(existing));
    let checks = 0;
    h.component.checkRequested.subscribe(() => (checks += 1));

    h.component.submit();
    expect(checks).toBe(0);

    h.component.submit(true);
    expect(checks).toBe(1);
  });

  it('surfaces a save failure instead of closing silently', async () => {
    const {h, service} = await render(existing);
    spyOn(service, 'putImmRegistry').and.returnValue(
      throwError(() => ({error: {message: 'Server refused'}})),
    );

    h.component.submit();

    expect(h.component.saveError()).toBe('Server refused');
    expect(h.component.saving()).toBeFalse();
  });

  it('emits the id to delete, leaving confirmation to the page', async () => {
    const {h} = await render(existing);
    const deleted: number[] = [];
    h.component.deleted.subscribe((id) => deleted.push(id));

    h.component.remove();

    expect(deleted).toEqual([4]);
  });
});

describe('RegistryFormComponent authentication', () => {
  async function render(registry: ImmunizationRegistry) {
    resetFixtureIds();
    const h = await renderComponent(RegistryFormComponent, {inputs: {registry}});
    const service = h.fixture.debugElement.injector.get(ImmunizationRegistryService);
    const put = spyOn(service, 'putImmRegistry').and.returnValue(of(registry));
    return {h, put, saved: () => put.calls.mostRecent().args[0] as ImmunizationRegistry};
  }

  function pickMethod(h: ComponentHarness<RegistryFormComponent>, label: string): void {
    const option = h.queryAll<HTMLElement>('p-selectbutton [role=radio], p-selectbutton button, p-selectbutton .p-togglebutton')
      .find((el) => el.textContent?.trim() === label);
    expect(option).withContext(label).toBeDefined();
    option!.click();
    h.detectChanges();
  }

  /**
   * The pressed option. ngModel writes a microtask after a render, and the
   * select button's options are ngModel-bound toggle buttons: two rounds.
   */
  async function methodChecked(h: ComponentHarness<RegistryFormComponent>): Promise<string | undefined> {
    for (let round = 0; round < 2; round++) {
      await h.fixture.whenStable();
      h.detectChanges();
    }
    return h.queryAll<HTMLElement>('p-selectbutton [aria-pressed=true]').map((el) => el.textContent?.trim())[0];
  }

  it('opens on the method the saved credentials imply', async () => {
    const {h} = await render(aRegistry({id: 4, iisUsername: '', iisPassword: 'a.jwt'}));

    expect(h.component.authMethod()).toBe('token');
    expect(await methodChecked(h)).toBe('Bearer token');
    expect(h.query('#registry-token')).not.toBeNull();
    expect(h.query('#registry-username')).toBeNull();
  });

  it('masks the password, with a reveal toggle', async () => {
    const {h} = await render(aRegistry({id: 4, iisUsername: 'ehr', iisPassword: 'secret'}));

    const input = h.query<HTMLInputElement>('#registry-password')!;
    expect(input.type).toBe('password');
    expect(input.value).toBe('secret');
    expect(h.query('p-password [data-pc-section="maskicon"], p-password .p-password-toggle-mask-icon, p-password svg')).not.toBeNull();
  });

  it('masks a token, revealing it whole in a multi-line box', async () => {
    const {h} = await render(aRegistry({id: 4, iisUsername: '', iisPassword: 'a.long.jwt'}));

    expect(h.query<HTMLInputElement>('input#registry-token')!.type).toBe('password');

    h.click('.token-field p-button button');

    const box = h.query<HTMLTextAreaElement>('textarea#registry-token')!;
    expect(box.value).toBe('a.long.jwt');
    expect(h.query('input#registry-token')).toBeNull();
  });

  it('saves Basic auth as entered', async () => {
    const {h, saved} = await render(aRegistry({id: 4, iisUsername: 'ehr', iisPassword: 'secret'}));

    h.component.submit();

    expect(saved().iisUsername).toBe('ehr');
    expect(saved().iisPassword).toBe('secret');
  });

  it('warns when a Basic username is left empty', async () => {
    const {h} = await render(aRegistry({id: 4, iisUsername: 'ehr', iisPassword: 'secret'}));

    h.component.form().get('iisUsername')!.setValue('');
    h.detectChanges();

    expect(h.text('.hint--warn')).toContain('sent as a Bearer token');
  });

  it('saves a token without the username, so the backend sends it as Bearer', async () => {
    const {h, saved} = await render(aRegistry({id: 4, iisUsername: 'ehr', iisPassword: 'old'}));

    pickMethod(h, 'Bearer token');
    h.component.form().get('iisPassword')!.setValue('a.jwt');
    h.component.submit();

    expect(saved().iisUsername).toBe('');
    expect(saved().iisPassword).toBe('a.jwt');
  });

  it('saves None without any credentials', async () => {
    const {h, saved} = await render(aRegistry({id: 4, iisUsername: 'ehr', iisPassword: 'secret'}));

    pickMethod(h, 'None');
    h.component.submit();

    expect(h.text('.card-body p.hint')).toContain('No credentials are sent');
    expect(saved().iisUsername).toBe('');
    expect(saved().iisPassword).toBe('');
  });

  it('keeps the extra headers folded in Advanced, saying how many there are', async () => {
    const {h} = await render(aRegistry({id: 4, iisFacilityId: 'IIS-7', headers: 'A: 1\nB: 2'}));

    expect(h.query('#registry-advanced')).toBeNull();
    expect(h.text('.advanced-summary')).toBe('2 extra headers');

    h.click('.advanced-toggle');

    expect(h.queryAll('app-header-rows .header-row').length).toBe(2);
    expect(h.query('.advanced-toggle')!.getAttribute('aria-expanded')).toBe('true');
  });

  it('shows the facility id in its own card, with the FHIR url it makes', async () => {
    const {h} = await render(aRegistry({id: 4, iisFhirUrl: 'http://iis/fhir/', iisFacilityId: 'IIS-7'}));

    expect(h.query<HTMLInputElement>('#registry-facility-id')!.value).toBe('IIS-7');
    expect(h.text('.url-preview')).toBe('http://iis/fhir/IIS-7/…');
    expect(h.text('.url-preview mark')).toBe('IIS-7');
  });

  it('follows the facility id and FHIR url as they are typed', async () => {
    const {h} = await render(aRegistry({id: 4, iisFhirUrl: 'http://iis/fhir', iisFacilityId: ''}));

    expect(h.text('.facility-uses')).toContain('No facility id sent.');
    expect(h.query('.facility-uses .hint--warn')).toBeNull();
    expect(h.text('.facility-uses')).toContain('No tenant');
    expect(h.text('.url-preview')).toBe('http://iis/fhir/…');

    h.component.form().get('iisFacilityId')!.setValue('T1');
    h.detectChanges();
    expect(h.text('.url-preview')).toBe('http://iis/fhir/T1/…');

    h.component.form().get('iisFhirUrl')!.setValue('');
    h.detectChanges();
    expect(h.text('.facility-uses')).toContain('No FHIR RESTful API URL set.');
  });

  it('says the SOAP facility id is only sent with Username & password', async () => {
    const {h} = await render(aRegistry({id: 4, iisUsername: 'ehr', iisPassword: 'pw', iisFacilityId: 'IIS-7'}));

    expect(h.text('.facility-uses')).toContain('Sent as the facility id, with the username and password');

    pickMethod(h, 'Bearer token');

    expect(h.text('.facility-uses .hint--warn')).toContain('only goes with Username & password');
  });

  it('saves the facility id and the headers', async () => {
    const {h, saved} = await render(aRegistry({id: 4, headers: 'A: 1'}));
    h.click('.advanced-toggle');

    h.component.form().get('iisFacilityId')!.setValue('IIS-9');
    const value = h.query<HTMLInputElement>('.header-value')!;
    value.value = '2';
    value.dispatchEvent(new Event('input'));
    h.component.submit();

    expect(saved().iisFacilityId).toBe('IIS-9');
    expect(saved().headers).toBe('A: 2');
  });
});
