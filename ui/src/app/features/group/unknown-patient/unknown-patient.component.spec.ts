import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {ComponentHarness, renderComponent, resetFixtureIds} from '../../../../testing';
import {FhirSendDialogComponent} from '../../../shared/fhir-send/fhir-send-dialog.component';
import {MessageComposerComponent} from '../../../shared/messaging/message-composer.component';
import {isUnknownPatientError, UnknownPatient, UnknownPatientComponent} from './unknown-patient.component';

const REASON = 'HTTP 400 : Patient with identifier bd1ad37d-f14a-2d7c-23bc-81c0994bbad6 is unknown';

describe('isUnknownPatientError', () => {
  it("recognises the IIS's unknown-patient answer", () => {
    expect(isUnknownPatientError(REASON)).toBeTrue();
    expect(isUnknownPatientError('HAPI-0389: patient with identifier 123 IS UNKNOWN to this IIS')).toBeTrue();
  });

  it('leaves other failures alone', () => {
    expect(isUnknownPatientError('HTTP 400 : Group is unknown')).toBeFalse();
    expect(isUnknownPatientError('Connect to localhost:8080 refused')).toBeFalse();
    expect(isUnknownPatientError('')).toBeFalse();
    expect(isUnknownPatientError(undefined)).toBeFalse();
  });
});

describe('UnknownPatientComponent', () => {
  const patient: UnknownPatient = {tenantId: 1, facilityId: 2, patientId: 31, name: 'Ada Lovelace', reason: REASON};
  let h: ComponentHarness<UnknownPatientComponent>;

  beforeEach(async () => {
    resetFixtureIds();
    h = await renderComponent(UnknownPatientComponent, {
      inputs: {patient, registryId: 4},
      state: {route: {tenantId: 1, facilityId: 2}},
    });
  });

  function click(label: string): void {
    h.queryAll<HTMLButtonElement>('p-button button').find((b) => b.textContent?.includes(label))!.click();
    h.detectChanges();
  }

  it("names the patient and shows the IIS's answer", () => {
    expect(h.text('p')).toContain('Ada Lovelace');
    expect(h.text('.reason')).toBe(REASON);
    expect(h.text('.note')).toContain('may take a little while before they can be added');
  });

  it("opens the FHIR send dialog for the patient, on the group's IIS", () => {
    click('Send FHIR Patient');
    const dialog = h.fixture.debugElement.query(By.directive(FhirSendDialogComponent)).componentInstance as FhirSendDialogComponent;
    expect(dialog.target()).toEqual({tenantId: 1, facilityId: 2, patientId: 31, mode: 'resource'});
    expect(dialog.registryId()).toBe(4);
    TestBed.inject(HttpTestingController).match(() => true);
  });

  it("opens the VXU composer for the patient (all immunizations), on the group's IIS", () => {
    click('Send VXU');
    const composer = h.fixture.debugElement.query(By.directive(MessageComposerComponent))
      .componentInstance as MessageComposerComponent;
    expect(composer.context()).toEqual({tenantId: 1, facilityId: 2, patientId: 31});
    expect(composer.kind().label).toBe('VXU');
    expect(composer.vaccinationId()).toBeUndefined();
    expect(composer.registryId()).toBe(4);
    TestBed.inject(HttpTestingController).match(() => true);
  });

  it('asks to add the patient again, or closes', () => {
    let retried = 0;
    let closed = 0;
    h.component.retry.subscribe(() => (retried += 1));
    h.component.closed.subscribe(() => (closed += 1));
    click('Add to group again');
    click('Close');
    expect([retried, closed]).toEqual([1, 1]);
  });
});
