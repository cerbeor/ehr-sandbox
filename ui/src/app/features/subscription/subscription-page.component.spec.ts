import {of, throwError} from 'rxjs';
import {aFacility, aRegistry, ComponentHarness, renderComponent} from '../../../testing';
import {SubscriptionService} from '../../core/services/fhir/subscription.service';
import {adapter as facilityAdapter, initialState as facilityInitial} from '../../core/store/facility/facility.reducer';
import {adapter as registryAdapter, initialState as registryInitial} from '../../core/store/registry/registry.reducer';
import {SubscriptionPageComponent} from './subscription-page.component';

describe('SubscriptionPageComponent', () => {
  let service: jasmine.SpyObj<SubscriptionService>;

  beforeEach(() => {
    service = jasmine.createSpyObj<SubscriptionService>('SubscriptionService', [
      'readSubscription',
      'readSample',
      'subscribe',
      'sendSubscription',
      'route',
    ]);
    service.readSubscription.and.returnValue(
      of({
        identifier: '4',
        name: 'EHR n4 North clinic',
        status: 'active',
        topic: '/SubscriptionTopic/data-quality-issues',
        notificationUrlLocation: 'http://localhost:8080/ehr/fhir/R5/4',
        immunizationRegistry: 3,
        subscriptionInfo: {eventsSinceSubscriptionStart: 5},
      }),
    );
    service.readSample.and.returnValue(of('{"resourceType":"Subscription"}'));
    service.route.and.returnValue('POST /tenants/2/facilities/4/fhir-client/subscription');
  });

  async function render(): Promise<ComponentHarness<SubscriptionPageComponent>> {
    return renderComponent(SubscriptionPageComponent, {
      state: {
        route: {tenantId: 2, facilityId: 4},
        facility: facilityAdapter.setAll([aFacility({id: 4, nameDisplay: 'North clinic'})], facilityInitial),
        registry: {...registryAdapter.setAll([aRegistry({id: 3, name: 'State IIS'})], registryInitial), selectedId: 3},
      },
      providers: [{provide: SubscriptionService, useValue: service}],
    });
  }

  it("shows the facility's subscription and the IIS it was sent to", async () => {
    const h = await render();
    const [row] = h.component.rows();

    expect(service.readSubscription).toHaveBeenCalledWith(2, 4);
    expect([row.name, row.status, row.iis, row.events]).toEqual(['EHR n4 North clinic', 'active', 'State IIS', 5]);
    expect(h.text('tbody')).toContain('http://localhost:8080/ehr/fhir/R5/4');
  });

  it('generates the sample for the current IIS and the topic, sending nothing', async () => {
    const h = await render();

    expect(service.readSample).toHaveBeenCalledWith(2, 4, 3, '/SubscriptionTopic/data-quality-issues');
    expect(h.component.sample()).toBe('{"resourceType":"Subscription"}');
    expect(service.subscribe).not.toHaveBeenCalled();
    expect(service.sendSubscription).not.toHaveBeenCalled();
  });

  it('subscribes to the picked topic on the picked IIS, then reloads the subscription', async () => {
    service.subscribe.and.returnValue(
      of({ok: true, status: 200, statusText: 'OK', contentType: null, location: null, body: '{}'}),
    );
    const h = await render();
    h.component.topic.set('/SubscriptionTopic/group');

    h.component.subscribe();

    expect(service.subscribe).toHaveBeenCalledWith(2, 4, 3, '/SubscriptionTopic/group');
    expect(h.component.subscribeResponse()?.ok).toBeTrue();
    expect(service.readSubscription).toHaveBeenCalledTimes(2);
  });

  it('sends a written subscription with the picked operation', async () => {
    service.sendSubscription.and.returnValue(of({ok: true, status: 200, statusText: 'OK', contentType: null, location: null, body: ''}));
    const h = await render();
    h.component.method.set('PUT');

    h.component.sender().send('{"resourceType":"Subscription"}', 3).subscribe();

    expect(service.sendSubscription).toHaveBeenCalledWith('PUT', 2, 4, 3, '{"resourceType":"Subscription"}');
  });

  it('reads nothing and sends nothing without an IIS', async () => {
    const h = await renderComponent(SubscriptionPageComponent, {
      state: {route: {tenantId: 2, facilityId: 4}},
      providers: [{provide: SubscriptionService, useValue: service}],
    });

    h.component.subscribe();

    expect(service.readSample).not.toHaveBeenCalled();
    expect(service.subscribe).not.toHaveBeenCalled();
    expect(h.component.sample()).toBe('');
    expect(h.text('.hint')).toContain('Pick a target IIS first.');
  });

  it('says when the subscription or the sample cannot be read', async () => {
    service.readSubscription.and.returnValue(throwError(() => new Error('offline')));
    service.readSample.and.returnValue(throwError(() => new Error('no registry')));

    const h = await render();

    expect(h.component.error()).toBe('The subscription could not be loaded: offline');
    expect(h.component.sampleError()).toBe('The sample could not be generated: no registry');
  });

  it('shows no row for a facility without a subscription, and names an IIS sent as an object', async () => {
    service.readSubscription.and.returnValue(of(null));
    const h = await render();
    expect(h.component.rows()).toEqual([]);
    expect(h.text('tbody')).toContain('This facility has no subscription yet.');

    h.component.subscription.set({name: 'x', immunizationRegistry: aRegistry({id: 8, name: 'County IIS'})});
    expect(h.component.rows()[0].iis).toBe('County IIS');
    h.component.subscription.set({name: 'y', immunizationRegistry: 99});
    expect(h.component.rows()[0].iis).toBe('Registry 99');
  });
});
