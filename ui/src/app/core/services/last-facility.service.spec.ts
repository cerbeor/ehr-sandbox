import {TestBed} from '@angular/core/testing';
import {LAST_FACILITY_KEY, LastFacilityService} from './last-facility.service';

describe('LastFacilityService', () => {
  let service: LastFacilityService;

  beforeEach(() => {
    localStorage.removeItem(LAST_FACILITY_KEY);
    service = TestBed.inject(LastFacilityService);
  });

  afterEach(() => localStorage.removeItem(LAST_FACILITY_KEY));

  it('remembers one facility per tenant, across instances', () => {
    service.remember(1, 2);
    service.remember(7, 9);
    service.remember(1, 4);

    TestBed.resetTestingModule();
    const again = TestBed.inject(LastFacilityService);

    expect(again.get(1)).toBe(4);
    expect(again.get(7)).toBe(9);
    expect(again.get(3)).toBeUndefined();
  });

  it('forgets a facility only if it is the remembered one', () => {
    service.remember(1, 2);

    service.forget(1, 5);
    expect(service.get(1)).toBe(2);

    service.forget(1, 2);
    expect(service.get(1)).toBeUndefined();
  });

  it('ignores ids that cannot be a selection', () => {
    service.remember(0, 2);
    service.remember(1, -1);

    expect(localStorage.getItem(LAST_FACILITY_KEY)).toBeNull();
  });

  it('starts again from an unreadable or unexpected stored value', () => {
    localStorage.setItem(LAST_FACILITY_KEY, '{not json');
    expect(service.get(1)).toBeUndefined();

    localStorage.setItem(LAST_FACILITY_KEY, JSON.stringify({1: 'two', 7: [3]}));
    expect(service.get(1)).toBeUndefined();
    expect(service.get(7)).toBeUndefined();

    service.remember(1, 2);
    expect(service.get(1)).toBe(2);
  });
});
