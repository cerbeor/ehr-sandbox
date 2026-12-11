import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {aHumanName, aPatient, ComponentHarness, recordDispatches, renderComponent, resetFixtureIds, RouteContext} from '../../../testing';
import {AcknowledgementObject, Feedback} from '../../core/models';
import {PatientActions} from '../../core/store/patient/patient.actions';
import {selectRouteFacilityId} from '../../core/store/router.selectors';
import {adapter as patientAdapter, initialState as patientInitial} from '../../core/store/patient/patient.reducer';
import {MessageComposerComponent} from '../../shared/messaging/message-composer.component';
import {MessagingComponent} from './messaging.component';

describe('MessagingComponent', () => {
  const patients = [
    aPatient({id: 9, names: [aHumanName({nameFirst: 'Ada', nameLast: 'Lovelace'})], birthDate: '2020-03-04' as never}),
    aPatient({id: 10, names: [], birthDate: undefined}),
  ];

  async function render(route: RouteContext = {tenantId: 1, facilityId: 2}): Promise<ComponentHarness<MessagingComponent>> {
    resetFixtureIds();
    const h = await renderComponent(MessagingComponent, {
      state: {route, patient: patientAdapter.setAll(patients, patientInitial)},
    });
    // The composers read the registries and generate their messages: not what is tested here.
    TestBed.inject(HttpTestingController).match(() => true);
    return h;
  }

  function composers(h: ComponentHarness<MessagingComponent>): MessageComposerComponent[] {
    return h.fixture.debugElement.queryAll(By.directive(MessageComposerComponent)).map((de) => de.componentInstance);
  }

  it('offers a VXU tab and a QBP tab, VXU first', async () => {
    const h = await render();

    expect(h.text('h1')).toBe('HL7v2');
    expect(h.queryAll<HTMLElement>('p-tab').map((tab) => tab.textContent?.trim())).toEqual([
      'VXU — vaccination update',
      'QBP — query by parameter',
    ]);
    expect(h.component.activeTab()).toBe('vxu');
    expect(composers(h).map((c) => c.kind().label)).toEqual([h.component.vxuKind.label, h.component.qbpKind.label]);
  });

  it("gives both composers the url's tenant and facility, and no patient", async () => {
    const h = await render();

    expect(h.component.ctx()).toEqual({tenantId: 1, facilityId: 2, patientId: -1});
    for (const composer of composers(h)) expect(composer.context()).toEqual({tenantId: 1, facilityId: 2, patientId: -1});
    expect(h.text('.patient-picker .hint')).toContain('not stored');
  });

  it("offers the facility's patients to generate from, by name and birth date", async () => {
    const h = await render();

    expect(h.component.patientOptions()).toEqual([
      {id: 9, label: `Ada Lovelace · ${new Date(2020, 2, 4).toLocaleDateString()}`},
      {id: 10, label: 'Unnamed patient'},
    ]);
  });

  it('generates from the picked patient, and back to none', async () => {
    const h = await render();

    h.component.patientId.set(9);
    h.detectChanges();
    expect(composers(h)[1].context().patientId).toBe(9);
    expect(h.text('.patient-picker .hint')).toContain('stored with it');

    h.component.patientId.set(undefined);
    expect(h.component.ctx().patientId).toBe(-1);
  });

  it("loads the facility's patients, again when the facility changes", async () => {
    const h = await render();
    const dispatched = recordDispatches(h.store);

    h.store.overrideSelector(selectRouteFacilityId, 3);
    h.store.refreshState();
    h.detectChanges();

    expect(dispatched.actions).toEqual([PatientActions.loadPatients({tenantId: 1, facilityId: 3})]);
  });

  it('takes a patient id in the url as the patient, not as a vaccination (it sent a single shot with that id)', async () => {
    const h = await render({tenantId: 1, facilityId: 2, patientId: 9});

    expect(h.component.ctx().patientId).toBe(9);
    expect(h.component.vaccinationId()).toBeUndefined();
    expect(composers(h)[0].vaccinationId()).toBeUndefined();
  });

  it("sends a single shot for a vaccination in the url, while the url's patient is picked", async () => {
    const h = await render({tenantId: 1, facilityId: 2, patientId: 9, vaccinationId: 4});

    expect(h.component.vaccinationId()).toBe(4);
    expect(composers(h)[0].vaccinationId()).toBe(4);

    h.component.patientId.set(10);
    expect(h.component.vaccinationId()).toBeUndefined();
  });

  it('switches tabs, ignoring an empty value', async () => {
    const h = await render();

    h.component.onTabChange('qbp');
    expect(h.component.activeTab()).toBe('qbp');
    h.component.onTabChange(undefined);
    expect(h.component.activeTab()).toBe('qbp');
  });

  describe('without a patient', () => {
    const ctx = {tenantId: 1, facilityId: 2, patientId: -1};

    it('generates nothing, leaving the editor to the user', async () => {
      const h = await render();
      const generated: string[] = [];

      h.component.vxuKind.generate!(ctx, undefined).subscribe((m) => generated.push(m));
      h.component.qbpKind.generate!(ctx, undefined).subscribe((m) => generated.push(m));

      expect(generated).toEqual(['', '']);
      TestBed.inject(HttpTestingController).expectNone(() => true);
    });

    it("sends the typed message to the tenant's endpoint, for the chosen IIS", async () => {
      const h = await render();
      const http = TestBed.inject(HttpTestingController);
      const answers: AcknowledgementObject<Feedback>[] = [];

      h.component.vxuKind.send(ctx, undefined, 'MSH|^~\\&|VXU', 4).subscribe((a) => answers.push(a));
      h.component.qbpKind.send(ctx, undefined, 'MSH|^~\\&|QBP', 4).subscribe((a) => answers.push(a));

      const vxu = http.expectOne((req) => req.url.endsWith('/tenants/1/vxu'));
      expect(vxu.request.method).toBe('POST');
      expect(vxu.request.body).toBe('MSH|^~\\&|VXU');
      expect(vxu.request.params.get('registryId')).toBe('4');
      vxu.flush({} as AcknowledgementObject<Feedback>);
      const qbp = http.expectOne((req) => req.url.endsWith('/tenants/1/qbp'));
      expect(qbp.request.body).toBe('MSH|^~\\&|QBP');
      qbp.flush({} as AcknowledgementObject<Feedback>);
      expect(answers.length).toBe(2);
    });

    it("keeps a patient's messages on its own endpoints", async () => {
      const h = await render();
      const http = TestBed.inject(HttpTestingController);
      const withPatient = {...ctx, patientId: 9};

      h.component.vxuKind.send(withPatient, undefined, 'MSH|', 4).subscribe();
      h.component.qbpKind.generate!(withPatient, undefined).subscribe();

      expect(http.match((req) => req.url.endsWith('/tenants/1/facilities/2/patients/9/vxu')).length).toBe(1);
      expect(http.match((req) => req.url.endsWith('/tenants/1/facilities/2/patients/9/qbp')).length).toBe(1);
    });
  });
});
