import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {of, throwError} from 'rxjs';
import {anAcknowledgement, aRegistry, renderComponent} from '../../../testing';
import {MessageComposerComponent} from './message-composer.component';
import {MessageKindConfig} from './message-kind.config';
import {initialState as registryInitial} from '../../core/store/registry/registry.reducer';

describe('MessageComposerComponent', () => {
  const context = {tenantId: 1, facilityId: 2, patientId: 3};

  async function render(
    inputs: Record<string, unknown> = {},
    registries = [aRegistry({id: 4, receivingFacility: 'NEWIIS'})],
    currentRegistryId: number | null = null,
  ) {
    const send = jasmine.createSpy('send').and.returnValue(of(anAcknowledgement()));
    const kind: MessageKindConfig = {
      label: 'VXU',
      placeholder: 'HL7',
      send,
      generate: () => of('MSH|^~\\&|EHR|FAC|IIS|OLD|20260101||VXU^V04|1|P|2.5.1'),
    };
    const h = await renderComponent(MessageComposerComponent, {
      inputs: {context, kind, ...inputs},
      state: {registry: {...registryInitial, selectedId: currentRegistryId} as never},
    });
    TestBed.inject(HttpTestingController).expectOne('/ehr/registry').flush(registries);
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

  it('keeps an MSH-6 typed on purpose, rewriting it only when another IIS is picked', async () => {
    const h = await render({}, [aRegistry({id: 4, receivingFacility: 'NEWIIS'}), aRegistry({id: 5, receivingFacility: 'OTHER'})]);

    h.component.hl7.set('MSH|^~\\&|EHR|FAC|IIS|WRONG|20260101||VXU^V04|1|P|2.5.1');
    h.detectChanges();
    expect(h.component.hl7()).toContain('|WRONG|');

    h.component.selectedRegistryId.set(5);
    h.detectChanges();
    expect(h.component.hl7()).toContain('|OTHER|');
  });

  it('puts Reset then Send at the right edge of the action row, after its hints', async () => {
    const h = await render({}, []);

    const row = h.query<HTMLElement>('.composer-actions')!;
    expect(row.firstElementChild?.classList).toContain('composer-info');
    expect(row.querySelector('.composer-info .composer-no-iis')).not.toBeNull();
    expect(Array.from(row.querySelectorAll(':scope > p-button')).map((b) => b.textContent?.trim())).toEqual(['Reset', 'Send']);
  });

  it('shows the generated message in the HL7 editor', async () => {
    const h = await render();
    await h.fixture.whenStable();

    // MSH-6 already names the IIS it will go to (the only one, as none is picked).
    expect(h.text('sui-code-editor .cm-content')).toContain('MSH|^~\\&|EHR|FAC|IIS|NEWIIS|');
  });

  it("sends to the app's current IIS when none is picked, and says which", async () => {
    const h = await render({}, [aRegistry({id: 4, name: 'IIS A', default: true}), aRegistry({id: 6, name: 'IIS B'})], 6);

    h.component.send();

    expect(h.send.calls.mostRecent().args[3]).toBe(6);
    expect(h.component.registryPlaceholder()).toBe('Current IIS (IIS B)');
  });

  it("falls back to the user's default IIS", async () => {
    const h = await render({}, [aRegistry({id: 4, name: 'IIS A'}), aRegistry({id: 6, name: 'IIS B', default: true})]);
    expect(h.component.targetRegistryId()).toBe(6);
  });

  it('falls back to the first IIS when there is no default, nor a current one it knows', async () => {
    const h = await render({}, [aRegistry({id: 4, name: 'IIS A'}), aRegistry({id: 6, name: 'IIS B'})], 99);
    expect(h.component.targetRegistryId()).toBe(4);
  });

  it('cannot send without any IIS connection, and says so', async () => {
    const h = await render({}, []);

    const send = h.queryAll<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === 'Send');
    expect(send?.disabled).toBeTrue();
    expect(h.text('.composer-no-iis')).toContain('No IIS connection to send to');
    expect(h.component.registryPlaceholder()).toBe('No IIS connection');
  });
});
