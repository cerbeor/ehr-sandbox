import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {ComponentHarness, renderComponent, RouteContext} from '../../../testing';
import {MessageComposerComponent} from '../../shared/messaging/message-composer.component';
import {MessagingComponent} from './messaging.component';

describe('MessagingComponent', () => {
  async function render(route: RouteContext = {tenantId: 1, facilityId: 2}): Promise<ComponentHarness<MessagingComponent>> {
    const h = await renderComponent(MessagingComponent, {state: {route}});
    // The composers read the registries and generate their messages: not what is tested here.
    TestBed.inject(HttpTestingController).match(() => true);
    return h;
  }

  function composers(h: ComponentHarness<MessagingComponent>): MessageComposerComponent[] {
    return h.fixture.debugElement.queryAll(By.directive(MessageComposerComponent)).map((de) => de.componentInstance);
  }

  it('offers a VXU tab and a QBP tab, VXU first', async () => {
    const h = await render();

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
  });

  it('takes a patient id in the url as the patient, not as a vaccination (it sent a single shot with that id)', async () => {
    const h = await render({tenantId: 1, facilityId: 2, patientId: 9});

    expect(h.component.ctx().patientId).toBe(9);
    expect(h.component.vaccinationId()).toBeUndefined();
    expect(composers(h)[0].vaccinationId()).toBeUndefined();
  });

  it('sends a single shot for a vaccination in the url', async () => {
    const h = await render({tenantId: 1, facilityId: 2, patientId: 9, vaccinationId: 4});

    expect(h.component.vaccinationId()).toBe(4);
    expect(composers(h)[0].vaccinationId()).toBe(4);
  });

  it('switches tabs, ignoring an empty value', async () => {
    const h = await render();

    h.component.onTabChange('qbp');
    expect(h.component.activeTab()).toBe('qbp');
    h.component.onTabChange(undefined);
    expect(h.component.activeTab()).toBe('qbp');
  });
});
