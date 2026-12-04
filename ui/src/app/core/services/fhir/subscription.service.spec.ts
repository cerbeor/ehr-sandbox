import {firstValueFrom} from 'rxjs';
import {createHttpHarness, HttpHarness} from '../../../../testing';
import {SubscriptionService} from './subscription.service';

const BASE = '/ehr/tenants/1/facilities/2';

describe('SubscriptionService', () => {
  let h: HttpHarness<SubscriptionService>;

  beforeEach(() => (h = createHttpHarness(SubscriptionService)));
  afterEach(() => h.verify());

  it("reads the facility's subscription, null when it has none", async () => {
    const result = firstValueFrom(h.service.readSubscription(1, 2));
    h.expectOne('GET', `${BASE}/subscription`).flush(null);

    expect(await result).toBeNull();
  });

  it('asks for a sample for an IIS and a topic', async () => {
    const result = firstValueFrom(h.service.readSample(1, 2, 3, '/SubscriptionTopic/group'));
    h.expectOne('GET', `${BASE}/subscription/sample?registryId=3&topic=/SubscriptionTopic/group`).flush('{"resourceType":"Subscription"}');

    expect(await result).toBe('{"resourceType":"Subscription"}');
  });

  it('subscribes to a topic with a POST and no body, as the old UI did', async () => {
    const result = firstValueFrom(h.service.subscribe(1, 2, 3, '/SubscriptionTopic/data-quality-issues'));
    const request = h.expectOne('POST', `${BASE}/fhir-client/subscription?topic=/SubscriptionTopic/data-quality-issues&registryId=3`);
    expect(request.request.body).toBeNull();
    request.flush('{"id":"Subscription/9","created":true}');

    expect((await result).ok).toBeTrue();
  });

  it('sends a written subscription as typed, created or updated', async () => {
    const created = firstValueFrom(h.service.sendSubscription('POST', 1, 2, 3, '{not json'));
    const post = h.expectOne('POST', `${BASE}/fhir-client/subscription?registryId=3`);
    expect(post.request.body).toBe('{not json');
    post.flush('');

    const updated = firstValueFrom(h.service.sendSubscription('PUT', 1, 2, 3, '{}'));
    h.expectOne('PUT', `${BASE}/fhir-client/subscription?registryId=3`).flush('', {status: 400, statusText: 'Bad Request'});

    expect((await created).ok).toBeTrue();
    expect((await updated).ok).toBeFalse();
    expect(h.service.route('PUT', 1, 2)).toBe('PUT /tenants/1/facilities/2/fhir-client/subscription');
  });
});
