import {HttpResponse} from '@angular/common/http';
import {FormArray} from '@angular/forms';
import {of} from 'rxjs';
import {EhrPatient} from '../../../core/models';
import {PatientService} from '../../../core/services';
import {TestBed} from '@angular/core/testing';
import {aPatient, ComponentHarness, recordDispatches, renderComponent, resetFixtureIds} from '../../../../testing';
import {ClinicianActions} from '../../../core/store/clinician/clinician.actions';
import {adapter as tenantAdapter, initialState as tenantInitialState,} from '../../../core/store/tenant/tenant.reducer';
import {PatientFormComponent} from './patient-form.component';
import {PATIENT_FORM_CONFIG} from './patient-form.config';

describe('PatientFormComponent', () => {
  let h: ComponentHarness<PatientFormComponent>;

  beforeEach(async () => {
    resetFixtureIds();
    h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
    });
  });

  it('renders every configured section', () => {
    const titles = h.queryAll<HTMLElement>('app-form-card h3').map((el) => el.textContent?.trim());

    expect(titles).toEqual(PATIENT_FORM_CONFIG.map((card) => card.title));
  });

  it('keeps the section order of the previous UI', () => {
    const titles = h.queryAll<HTMLElement>('app-form-card h3').map((el) => el.textContent?.trim());

    expect(titles.slice(0, 6)).toEqual([
      'Name',
      'Identifiers / Medical record number',
      'Birth',
      'Identity',
      'Address',
      'Contact',
    ]);
  });

  it('marks birth date required, as the old form did', () => {
    expect(h.component.form().get('birthDate')?.hasError('required')).toBeTrue();
  });

  it('blocks submission while required fields are empty', () => {
    let saved = 0;
    h.component.saved.subscribe(() => (saved += 1));

    h.component.submit();

    expect(saved).toBe(0);
    expect(h.component.form().get('birthDate')?.touched).toBeTrue();
  });

  it('builds a repeating group per list section', () => {
    expect(h.component.form().get('names') instanceof FormArray).toBeTrue();
    expect(h.component.form().get('identifiers') instanceof FormArray).toBeTrue();
    expect(h.component.form().get('nextOfKinRelationships') instanceof FormArray).toBeTrue();
  });
});

describe('PatientFormComponent with registry feedback', () => {
  it('surfaces feedback against the field it refers to', async () => {
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
      inputs: {
        issues: [
          {
            content: 'Birth date is in the future',
            severity: 'WARN',
            hl7Locations: [{segmentId: 'PID', componentNumber: 7}],
          },
        ],
      },
    });

    expect(h.component.warnings()['birthDate']).toEqual(['WARN: Birth date is in the future']);
  });
});

describe('PatientFormComponent when editing', () => {
  it('populates the form from the patient being edited', async () => {
    resetFixtureIds();
    const patient = aPatient({
      id: 4,
      names: [{nameFirst: 'Ada', nameLast: 'Lovelace', nameType: 'L'}],
      sex: 'F',
    });

    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
      inputs: {patient},
    });

    expect(h.component.form().get('sex')?.value).toBe('F');
    expect((h.component.form().get('names') as FormArray).length).toBe(1);
  });
});

describe('PatientFormComponent under the SINGLENAME flavor', () => {
  it('takes one name with no name type', async () => {
    const h = await renderComponent(PatientFormComponent, {
      state: {
        route: {tenantId: 1, facilityId: 2},
        tenant: {
          ...tenantAdapter.setAll(
            [{id: 1, nameDisplay: 'SINGLENAME Hospital'}],
            tenantInitialState,
          ),
          flavors: [{key: 'SINGLENAME', description: 'One name only', hidden: false}],
        },
      },
    });

    const names = h.component.config().find((card) => card.title === 'Name')?.fields[0];

    expect(names?.singleEntry).toBeTrue();
    expect(names?.itemFields?.map((field) => field.attributeName)).not.toContain('nameType');
    // The value stays an array, so the API contract is unchanged.
    expect((h.component.form().get('names') as FormArray).length).toBe(1);
  });
});

describe('PatientFormComponent under a plain tenant', () => {
  it('keeps the repeating name list and the name type', async () => {
    const h = await renderComponent(PatientFormComponent, {
      state: {
        route: {tenantId: 1, facilityId: 2},
        tenant: {
          ...tenantAdapter.setAll([{id: 1, nameDisplay: 'General Hospital'}], tenantInitialState),
          flavors: [{key: 'SINGLENAME', description: 'One name only', hidden: false}],
        },
      },
    });

    const names = h.component.config().find((card) => card.title === 'Name')?.fields[0];

    expect(names?.singleEntry).toBeFalsy();
    expect(names?.itemFields?.map((field) => field.attributeName)).toContain('nameType');
  });
});

describe('PatientFormComponent fill random', () => {
  /**
   * "Fill random" replaces the whole model, including the repeating
   * sections. Those are FormArrays whose controls are rebuilt, so the list
   * views must re-render rather than keep the previous entries.
   */
  async function renderWithRandom(random: Partial<EhrPatient>) {
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
    });
    const patientService = h.fixture.debugElement.injector.get(PatientService);
    spyOn(patientService, 'readRandom').and.returnValue(of(random as EhrPatient));
    return h;
  }

  it('replaces every section of the form, including repeating ones', async () => {
    const h = await renderWithRandom({
      names: [{nameFirst: 'Random', nameLast: 'Person', nameType: 'L'}],
      identifiers: [
        {value: 'RND-111', system: 'urn:oid:9', type: 'MR'},
        {value: 'RND-222', system: 'urn:oid:8', type: 'SS'},
      ],
      sex: 'M',
      birthDate: '2001-05-05' as unknown as Date,
    });

    h.component.fillRandom();
    h.detectChanges();

    const identifiers = h.component.form().get('identifiers') as FormArray;
    expect(identifiers.length).toBe(2);
    expect(identifiers.at(0).get('value')?.value).toBe('RND-111');
    expect(identifiers.at(1).get('value')?.value).toBe('RND-222');
    expect(h.component.form().get('sex')?.value).toBe('M');
  });

  it('renders the generated identifiers in the DOM', async () => {
    const h = await renderWithRandom({
      identifiers: [{value: 'RND-111', system: 'urn:oid:9', type: 'MR'}],
    });

    h.component.fillRandom();
    h.detectChanges();

    const values = h.queryAll<HTMLInputElement>('input').map((input) => input.value);
    expect(values).toContain('RND-111');
  });

  it('discards entries the generated patient does not have', async () => {
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
      inputs: {
        patient: aPatient({
          id: 1,
          identifiers: [{value: 'OLD-1'}, {value: 'OLD-2'}, {value: 'OLD-3'}],
        }),
      },
    });
    const patientService = h.fixture.debugElement.injector.get(PatientService);
    spyOn(patientService, 'readRandom').and.returnValue(
      of({names: [], identifiers: [{value: 'ONLY-ONE'}]} as EhrPatient),
    );
    expect((h.component.form().get('identifiers') as FormArray).length).toBe(3);

    h.component.fillRandom();
    h.detectChanges();

    const identifiers = h.component.form().get('identifiers') as FormArray;
    expect(identifiers.length).toBe(1);
    expect(identifiers.at(0).get('value')?.value).toBe('ONLY-ONE');
    const stale = h.queryAll<HTMLInputElement>('input').map((input) => input.value);
    expect(stale).not.toContain('OLD-1');
  });
});

describe('PatientFormComponent fill random availability', () => {
  function randomButton(h: ComponentHarness<PatientFormComponent>): HTMLButtonElement | undefined {
    return h
      .queryAll<HTMLButtonElement>('button')
      .find((button) => (button.textContent ?? '').includes('Fill random'));
  }

  it('offers Fill random when creating a patient', async () => {
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
    });

    expect(h.component.isCreating()).toBeTrue();
    expect(randomButton(h)).toBeDefined();
  });

  it('hides Fill random when editing an existing patient', async () => {
    resetFixtureIds();
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
      inputs: {patient: aPatient({id: 7})},
    });

    expect(h.component.isCreating()).toBeFalse();
    expect(randomButton(h)).toBeUndefined();
  });
});

describe('PatientFormComponent layout', () => {
  it('gives each repeating field a row of its own', async () => {
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
    });

    const nameCard = h
      .queryAll<HTMLElement>('app-form-card')
      .find((card) => card.querySelector('h3')?.textContent?.trim() === 'Name');

    // Names is a list, so it occupies a list-row; the scalar fields that
    // follow it share a separate field-row.
    expect(nameCard?.querySelectorAll('.list-row').length).toBe(1);
    expect(nameCard?.querySelectorAll('.field-row').length).toBe(1);
  });

  it('widens cards that contain a repeating field', async () => {
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
    });

    const wide = h
      .queryAll<HTMLElement>('app-form-card.card--wide')
      .map((card) => card.querySelector('h3')?.textContent?.trim());

    expect(wide).toContain('Name');
    expect(wide).toContain('Identifiers / Medical record number');
    // Birth holds only scalar fields, so it stays in the responsive grid.
    expect(wide).not.toContain('Birth');
  });
});

describe('PatientFormComponent date fields', () => {
  it('shows the birth date of the patient being edited', async () => {
    resetFixtureIds();
    // The API sends dates as strings; p-datepicker needs a Date.
    const patient = aPatient({id: 3, birthDate: '1985-12-09' as unknown as Date});

    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
      inputs: {patient},
    });

    const value = h.component.form().get('birthDate')?.value;
    expect(value instanceof Date).toBeTrue();
    expect((value as Date).getDate()).toBe(9);
  });

  it('shows a generated birth date after fill random', async () => {
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
    });
    const patientService = h.fixture.debugElement.injector.get(PatientService);
    spyOn(patientService, 'readRandom').and.returnValue(
      of({names: [], birthDate: '2001-07-04'} as unknown as EhrPatient),
    );

    h.component.fillRandom();
    h.detectChanges();

    const value = h.component.form().get('birthDate')?.value;
    expect(value instanceof Date).toBeTrue();
    expect((value as Date).getDate()).toBe(4);
  });
});

describe('PatientFormComponent dialog layout', () => {
  it('scrolls its body separately from the footer', async () => {
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
    });

    // The footer sits outside the scrolling body, so it stays visible
    // however long the form is.
    const body = h.query<HTMLElement>('.form-dialog-body');
    const footer = h.query<HTMLElement>('app-form-footer');

    expect(body).not.toBeNull();
    expect(footer).not.toBeNull();
    expect(body?.contains(footer!)).toBeFalse();
  });

  it('puts the lift option and save actions in the footer, Fill random on the tab row', async () => {
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
    });

    expect(h.query('.form-toolbar')).toBeNull();
    const footerText = h.query<HTMLElement>('app-form-footer')?.textContent ?? '';
    expect(footerText).toContain('Lift required-field rules');
    expect(footerText).not.toContain('Fill random');
    expect(footerText).toContain('Create patient');
    expect(h.query<HTMLElement>('app-entity-form .fill-random')?.textContent).toContain('Fill random');
  });

  it('fills the form from the tab row button', async () => {
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
    });
    const fill = spyOn(h.component, 'fillRandom');

    h.query<HTMLButtonElement>('app-entity-form .fill-random button')!.click();

    expect(fill).toHaveBeenCalledTimes(1);
  });
});

describe('PatientFormComponent JSON tab', () => {
  /** The tab panel renders lazily, so open it before reading the editor. */
  async function openJsonTab(h: ComponentHarness<PatientFormComponent>): Promise<string> {
    const tab = h
      .queryAll<HTMLElement>('p-tab')
      .find((element) => element.textContent?.trim() === 'JSON');
    tab?.click();
    h.detectChanges();
    await h.fixture.whenStable();
    h.detectChanges();
    return h.query<HTMLTextAreaElement>('.json-editor')?.value ?? '';
  }

  it('reflects the form as it stands', async () => {
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
      inputs: {patient: aPatient({id: 3, sex: 'F'})},
    });

    expect(await openJsonTab(h)).toContain('"sex": "F"');
  });

  /** The JSON view must follow the form, not snapshot it once. */
  it('shows a value typed into the form', async () => {
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
    });

    h.component.form().get('motherMaiden')?.setValue('Byron');
    h.detectChanges();

    expect(await openJsonTab(h)).toContain('Byron');
  });

  it('shows the generated record after fill random', async () => {
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
    });
    const patientService = h.fixture.debugElement.injector.get(PatientService);
    spyOn(patientService, 'readRandom').and.returnValue(
      of({names: [], motherMaiden: 'RandomMaiden', sex: 'M'} as unknown as EhrPatient),
    );

    h.component.fillRandom();
    h.detectChanges();

    expect(await openJsonTab(h)).toContain('RandomMaiden');
  });

  it('updates after fill random even while the JSON tab is open', async () => {
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
    });
    const patientService = h.fixture.debugElement.injector.get(PatientService);
    spyOn(patientService, 'readRandom').and.returnValue(
      of({names: [], motherMaiden: 'SecondDraw'} as unknown as EhrPatient),
    );
    await openJsonTab(h);

    h.component.fillRandom();
    h.detectChanges();
    await h.fixture.whenStable();
    h.detectChanges();

    expect(h.query<HTMLTextAreaElement>('.json-editor')?.value).toContain('SecondDraw');
  });
});

describe('PatientFormComponent populate option', () => {
  function populateOption(h: ComponentHarness<PatientFormComponent>): HTMLElement | null {
    return h.query<HTMLElement>('.form-footer p-checkbox');
  }

  async function renderCreating() {
    resetFixtureIds();
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
    });
    const service = h.fixture.debugElement.injector.get(PatientService);
    const post = spyOn(service, 'postPatient').and.returnValue(of(new HttpResponse({body: '55'})));
    // Satisfy required rules so submit goes through.
    h.component.liftRequired.set(true);
    h.detectChanges();
    return {h, post};
  }

  it('offers populating with random vaccinations beside Create when creating', async () => {
    const {h} = await renderCreating();

    expect(populateOption(h)?.closest('.option')?.textContent).toContain(
      'Populate with random vaccinations',
    );
  });

  it('hides the populate option when editing', async () => {
    resetFixtureIds();
    const h = await renderComponent(PatientFormComponent, {
      state: {route: {tenantId: 1, facilityId: 2}},
      inputs: {patient: aPatient({id: 7})},
    });

    expect(populateOption(h)).toBeNull();
  });

  it('sends populate=true with the new patient when checked', async () => {
    const {h, post} = await renderCreating();

    h.component.populate.set(true);
    h.component.submit();

    expect(post).toHaveBeenCalledTimes(1);
    const params = post.calls.mostRecent().args[3];
    expect(params?.get('populate')).toBe('true');
  });

  it('sends no populate parameter when unchecked', async () => {
    const {h, post} = await renderCreating();

    h.component.submit();

    expect(post).toHaveBeenCalledTimes(1);
    expect(post.calls.mostRecent().args[3]).toBeUndefined();
  });
});

/**
 * Its clinician fields offer the clinicians of the tenant it saves into. On
 * /vxu-steps the url has no tenant, so the url-based refresh did nothing and
 * the fields offered no clinicians, or those of the last tenant visited.
 */
describe('PatientFormComponent clinicians', () => {
  it("loads the url tenant's clinicians", async () => {
    const h = await renderComponent(PatientFormComponent, {state: {route: {tenantId: 1, facilityId: 2}}});
    const dispatched = recordDispatches(h.store);

    // The first instance dispatched before the recorder existed: create another.
    TestBed.createComponent(PatientFormComponent).detectChanges();

    expect(dispatched.actions).toContain(ClinicianActions.loadClinicians({tenantId: 1}));
  });

  it('loads the clinicians of the tenant it is given, with no tenant in the url', async () => {
    const h = await renderComponent(PatientFormComponent);
    const dispatched = recordDispatches(h.store);

    TestBed.createComponent(PatientFormComponent).detectChanges();
    expect(dispatched.actions).not.toContain(jasmine.objectContaining({type: ClinicianActions.loadClinicians.type}));

    h.fixture.componentRef.setInput('tenantId', 7);
    h.detectChanges();
    expect(dispatched.actions).toContain(ClinicianActions.loadClinicians({tenantId: 7}));
  });
});
