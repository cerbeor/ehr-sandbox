import {Router} from '@angular/router';
import {renderComponent} from '../../../testing';
import {HomeComponent} from './home.component';

describe('HomeComponent', () => {
  it('outside a tenant, offers to pick one', async () => {
    const h = await render();

    const select = h.queryAll<HTMLElement>('p-button').find((b) => b.textContent?.includes('Select a tenant'));
    expect(select).toBeDefined();
    expect(h.query('p-button a, p-button button')).not.toBeNull();
    expect(h.text('.hero')).not.toContain('Go to dashboard');
  });

  it("inside a tenant, links to that tenant's pages", async () => {
    const h = await render(7);
    const navigate = spyOn(h.fixture.debugElement.injector.get(Router), 'navigateByUrl').and.resolveTo(true);

    const button = h.queryAll<HTMLElement>('p-button').find((b) => b.textContent?.includes('Go to dashboard'))!;
    button.querySelector<HTMLElement>('button, a')!.click();

    expect(navigate).toHaveBeenCalled();
    expect(String(navigate.calls.mostRecent().args[0])).toBe('/t/7');
  });

  it('warns that it is for test data only and lists what the sandbox does', async () => {
    const h = await render();

    expect(h.text('p-message')).toContain('test purposes only');
    const titles = h.queryAll<HTMLElement>('.capability h3').map((el) => el.textContent?.trim());
    expect(titles).toEqual(h.component.capabilities.map((c) => c.title));
    expect(titles.length).toBe(6);
  });

  it('opens the repository in a new tab, without giving it this window', async () => {
    const h = await render();
    const open = spyOn(window, 'open');

    h.queryAll<HTMLElement>('p-button').find((b) => b.textContent?.includes('GitHub'))!.querySelector('button')!.click();

    expect(open).toHaveBeenCalledWith('https://github.com/immregistries/EHR-Sandbox', '_blank', 'noopener');
  });

  function render(tenantId?: number) {
    return renderComponent(HomeComponent, {state: {route: tenantId ? {tenantId} : {}}});
  }
});
