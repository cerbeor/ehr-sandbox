import {FIRST_STEPS_ROUTES} from './first-steps/first-steps.routes';
import {GROUP_STEPS_ROUTES} from './group-steps/group-steps.routes';
import {VXU_STEPS_ROUTES} from './vxu-steps/vxu-steps.routes';

describe('tutorial routes', () => {
  it('are flagged as tutorials, so the top bar hides its tenant and facility selectors', () => {
    expect(FIRST_STEPS_ROUTES[0].data).toEqual({tutorial: true});
    expect(VXU_STEPS_ROUTES[0].data).toEqual({tutorial: true});
    expect(GROUP_STEPS_ROUTES[0].data).toEqual({tutorial: true});
  });
});
