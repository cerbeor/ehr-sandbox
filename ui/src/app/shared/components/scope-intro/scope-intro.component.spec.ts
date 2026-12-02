import {renderComponent} from '../../../../testing';
import {ScopeIntroComponent} from './scope-intro.component';

const KEY = 'ehr.scope-intro.spec';

describe('ScopeIntroComponent', () => {
  afterEach(() => localStorage.removeItem(KEY));

  async function render(inputs: Record<string, unknown> = {}) {
    return renderComponent(ScopeIntroComponent, {
      inputs: {level: 'tenant', title: 'What a tenant is', question: 'What is a tenant?', storageKey: 'spec', ...inputs},
    });
  }

  it('shows its level, title and facts in the level colour', async () => {
    const h = await render({facts: [{label: 'Tenants', value: 3}]});

    expect(h.fixture.nativeElement.classList).toContain('scope-tenant');
    expect(h.text('.eyebrow')).toBe('Tenant level');
    expect(h.text('h2')).toBe('What a tenant is');
    expect(h.text('dd')).toBe('3');
  });

  it('names the facility level', async () => {
    const h = await render({level: 'facility'});

    expect(h.fixture.nativeElement.classList).toContain('scope-facility');
    expect(h.text('.eyebrow')).toBe('Facility level');
  });

  it('folds into a question button, remembered for next time, and unfolds again', async () => {
    const h = await render();

    h.click('p-button.fold button');
    expect(h.query('.intro')).toBeNull();
    expect(h.text('.unfold')).toBe('What is a tenant?');
    expect(localStorage.getItem(KEY)).toBe('folded');

    h.click('.unfold');
    expect(h.query('.intro')).not.toBeNull();
    expect(localStorage.getItem(KEY)).toBe('open');
  });

  it('without a storage key, folds for this page only', async () => {
    const h = await render({storageKey: undefined});

    h.click('p-button.fold button');

    expect(h.query('.unfold')).not.toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('starts folded when it was folded before', async () => {
    localStorage.setItem(KEY, 'folded');
    const h = await render();

    expect(h.query('.intro')).toBeNull();
    expect(h.query('.unfold')).not.toBeNull();
  });
});
