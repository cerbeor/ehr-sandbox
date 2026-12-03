import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {of, throwError} from 'rxjs';
import {anAcknowledgement, aRegistry, renderComponent} from '../../../testing';
import {MessageComposerComponent} from './message-composer.component';
import {MessageKindConfig} from './message-kind.config';

describe('MessageComposerComponent', () => {
  const context = {tenantId: 1, facilityId: 2, patientId: 3};

  async function render(inputs: Record<string, unknown> = {}) {
    const send = jasmine.createSpy('send').and.returnValue(of(anAcknowledgement()));
    const kind: MessageKindConfig = {
      label: 'VXU',
      placeholder: 'HL7',
      send,
      generate: () => of('MSH|^~\\&|EHR|FAC|IIS|OLD|20260101||VXU^V04|1|P|2.5.1'),
    };
    const h = await renderComponent(MessageComposerComponent, {inputs: {context, kind, ...inputs}});
    TestBed.inject(HttpTestingController)
      .expectOne('/ehr/registry')
      .flush([aRegistry({id: 4, receivingFacility: 'NEWIIS'})]);
    h.detectChanges();
    return {...h, send};
  }

  it('sends to the registry it was given', async () => {
    const h = await render({registryId: 4, showRegistryControls: false});

    h.component.send();

    expect(h.send.calls.mostRecent().args[3]).toBe(4);
    expect(h.component.hl7()).toContain('|NEWIIS|');
  });

  it('tells the host after each send, answered or failed', async () => {
    const h = await render({registryId: 4});
    let sent = 0;
    h.component.sent.subscribe(() => (sent += 1));

    h.component.send();
    h.send.and.returnValue(throwError(() => ({error: 'IIS down'})));
    h.component.send();

    expect(sent).toBe(2);
    expect(h.component.error()).toBe('IIS down');
  });

  it('shows the generated message in the HL7 editor', async () => {
    const h = await render();
    await h.fixture.whenStable();

    expect(h.text('sui-code-editor .cm-content')).toContain('MSH|^~\\&|EHR|FAC|IIS|OLD|');
  });

  it('sends to the default registry when none is given', async () => {
    const h = await render();

    h.component.send();

    expect(h.send.calls.mostRecent().args[3]).toBeUndefined();
    expect(h.component.hl7()).toContain('|OLD|');
  });
});
