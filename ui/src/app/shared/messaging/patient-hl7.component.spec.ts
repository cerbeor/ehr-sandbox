import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {renderComponent} from '../../../testing';
import {MessageComposerComponent} from './message-composer.component';
import {PatientHl7Component, patientHl7Title} from './patient-hl7.component';

const PATIENT = '/ehr/tenants/1/facilities/2/patients/3';
const context = {tenantId: 1, facilityId: 2, patientId: 3};

describe('PatientHl7Component', () => {
  afterEach(() => TestBed.inject(HttpTestingController).match(() => true));

  async function render(inputs: Record<string, unknown> = {}) {
    const h = await renderComponent(PatientHl7Component, {inputs: {context, ...inputs}});
    const composers = () =>
      h.fixture.debugElement.queryAll(By.directive(MessageComposerComponent)).map((d) => d.componentInstance as MessageComposerComponent);
    return {...h, http: TestBed.inject(HttpTestingController), composers};
  }

  it('opens on the QBP tab, generating only that message', async () => {
    const h = await render();

    expect(h.queryAll<HTMLElement>('p-tab').map((t) => t.textContent?.trim())).toEqual(['Send QBP', 'Send VXU']);
    expect(h.composers().map((c) => c.kind().label)).toEqual(['QBP']);
    expect(h.http.match(`${PATIENT}/qbp`).length).toBe(1);
    expect(h.http.match(`${PATIENT}/vxu`).length).toBe(0);
  });

  it("offers one VXU with all the patient's immunizations", async () => {
    const h = await render({initialKind: 'vxu', vaccinationCount: 3});

    const [composer] = h.composers();
    expect(composer.kind().label).toBe('VXU');
    expect(composer.vaccinationId()).toBeUndefined();
    expect(h.text('.hint')).toContain('3 immunizations');
    // The patient-level VXU: every immunization, not one.
    expect(h.http.match(`${PATIENT}/vxu`).length).toBe(1);
  });

  it('switches tabs', async () => {
    const h = await render();
    h.component.tab.set('vxu');
    h.detectChanges();
    expect(h.composers().map((c) => c.kind().label)).toEqual(['VXU']);
  });

  it("shows only an immunization's VXU when given one", async () => {
    const h = await render({vaccinationId: 11});

    expect(h.query('p-tabs')).toBeNull();
    expect(h.composers().map((c) => [c.kind().label, c.vaccinationId()])).toEqual([['VXU', 11]]);
    expect(h.http.match(`${PATIENT}/vaccinations/11/vxu`).length).toBe(1);
  });

  it('passes each send on to the host', async () => {
    const h = await render();
    let sent = 0;
    h.component.sent.subscribe(() => (sent += 1));
    h.composers()[0].sent.emit();
    expect(sent).toBe(1);
  });
});

describe('patientHl7Title', () => {
  it('titles the dialog for the patient or one immunization', () => {
    expect(patientHl7Title(undefined)).toBe('Send HL7v2 — QBP or VXU');
    expect(patientHl7Title(11)).toBe('Send VXU — vaccination update');
  });
});
