import {Routes} from '@angular/router';
import {routes as APP_ROUTES} from '../../../app.routes';
import {facilitySwitchCommands, groupSwitchCommands, patientSwitchCommands, tenantSwitchCommands} from './context-url';

/**
 * The top bar's switches against the app's real route table: from every page
 * of the app, switching tenant, facility, patient or group must land on a
 * route that exists. An unknown url matches the catch-all `**`, which sends
 * the user to the home page: that is how switching facility with a patient
 * picked on the dashboard (…/dashboard/patients/9 → …/dashboard/patients)
 * ended on the home page.
 */

/** A route with its lazy children loaded (not its component: only paths matter here). */
interface LoadedRoute {
  path: string;
  redirect: boolean;
  children: LoadedRoute[];
}

async function load(routes: Routes): Promise<LoadedRoute[]> {
  const loaded: LoadedRoute[] = [];
  for (const route of routes) {
    let children: Routes = route.children ?? [];
    if (route.loadChildren) {
      const lazy = await (route.loadChildren as () => Promise<Routes>)();
      children = [...children, ...lazy];
    }
    loaded.push({path: route.path ?? '', redirect: route.redirectTo !== undefined, children: await load(children)});
  }
  return loaded;
}


function parts(route: LoadedRoute): string[] {
  return route.path.split('/').filter((part) => part.length > 0);
}

/**
 * Whether `segments` reach a route of `routes` other than the catch-all, in
 * the router's order: the first route whose path fits wins.
 */
function matches(routes: LoadedRoute[], segments: string[]): boolean {
  for (const route of routes) {
    if (route.path === '**') return false;
    const own = parts(route);
    if (own.length > segments.length) continue;
    const fits = own.every((part, i) => part.startsWith(':') || part === segments[i]);
    if (!fits) continue;
    const rest = segments.slice(own.length);
    if (route.redirect) {
      // Only the empty-path redirects of this app: they apply to an exact match.
      if (rest.length === 0) return true;
      continue;
    }
    // As Angular's router: nothing left is a match, even when no child has an empty path
    // (the dashboard, with only patients/:patientId under it).
    if (rest.length === 0) return true;
    if (matches(route.children, rest)) return true;
  }
  return false;
}

const SAMPLE_IDS: Record<string, string> = {tenantId: '1', facilityId: '2', patientId: '9', groupId: '4'};

/** A concrete url for every route of the table, ids filled in. */
function urls(routes: LoadedRoute[], prefix: string[] = []): string[][] {
  const found: string[][] = [];
  for (const route of routes) {
    if (route.path === '**' || route.redirect) continue;
    const own = parts(route).map((part) => (part.startsWith(':') ? (SAMPLE_IDS[part.slice(1)] ?? '7') : part));
    const here = [...prefix, ...own];
    if (own.length > 0) found.push(here);
    found.push(...urls(route.children, here));
  }
  return found;
}

function urlOf(commands: unknown[]): string[] {
  return commands.map(String).join('/').split('/').filter((segment) => segment.length > 0);
}

describe('context-url against the app routes', () => {
  let table: LoadedRoute[];
  let pages: string[];

  beforeAll(async () => {
    table = await load(APP_ROUTES);
    pages = [...new Set(urls(table).map((segments) => '/' + segments.join('/')))];
  });

  function unknown(build: (url: string) => unknown[]): string[] {
    return pages
      .map((url) => [url, urlOf(build(url))] as const)
      .filter(([, target]) => !matches(table, target))
      .map(([url, target]) => `${url} → /${target.join('/')}`);
  }

  it('knows every page of the app, the dashboard with a picked patient included', () => {
    expect(pages).toContain('/t/1/f/2/dashboard/patients/9');
    expect(pages).toContain('/t/1/f/2/patients/9');
    expect(pages).toContain('/t/1/f/2/groups/4/details');
    expect(pages).toContain('/t/1/clinicians');
    expect(pages.length).toBeGreaterThan(20);
    for (const url of pages) {
      expect(matches(table, url.split('/').filter(Boolean))).withContext(url).toBeTrue();
    }
  });

  it('tells an unknown url: the catch-all would send it home', () => {
    expect(matches(table, ['t', '1', 'f', '5', 'dashboard', 'patients'])).toBeFalse();
    expect(matches(table, ['t', '1', 'f', '5', 'nowhere'])).toBeFalse();
    expect(matches(table, ['t', '1', 'f', '5', 'dashboard'])).toBeTrue();
    expect(matches(table, ['t', '1', 'f', '5'])).toBeTrue();
  });

  it('switching facility from any page lands on a route', () => {
    expect(unknown((url) => facilitySwitchCommands(url, 1, 5))).toEqual([]);
  });

  it('switching tenant from any page lands on a route, with or without a last used facility', () => {
    expect(unknown((url) => tenantSwitchCommands(url, 7))).toEqual([]);
    expect(unknown((url) => tenantSwitchCommands(url, 7, 5))).toEqual([]);
  });

  it('switching patient or group from any page lands on a route', () => {
    expect(unknown((url) => patientSwitchCommands(url, 1, 2, 12))).toEqual([]);
    expect(unknown((url) => groupSwitchCommands(1, 2, 6, url))).toEqual([]);
  });
});

