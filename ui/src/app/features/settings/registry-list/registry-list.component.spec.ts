import {aRegistry, ComponentHarness, renderComponent, resetFixtureIds} from '../../../../testing';
import {ImmunizationRegistry} from '../../../core/models';
import {RegistryListComponent} from './registry-list.component';

describe('RegistryListComponent', () => {
  const registries: ImmunizationRegistry[] = [
    aRegistry({id: 1, name: 'Localhost', default: true, iisFhirUrl: 'http://localhost:8082/iis/fhir', iisHl7Url: 'http://localhost:8082/iis/soap'}),
    aRegistry({id: 2, name: 'State IIS', iisFhirUrl: 'https://iis.state.gov/fhir', iisHl7Url: '', iisUsername: '', iisPassword: 'a.jwt'}),
    aRegistry({id: 3, name: '', iisFhirUrl: '', iisHl7Url: '', iisUsername: ''}),
  ];

  let h: ComponentHarness<RegistryListComponent>;

  beforeEach(async () => {
    resetFixtureIds();
    h = await renderComponent(RegistryListComponent, {inputs: {registries, selectedId: 2}});
  });

  function entries(): HTMLElement[] {
    return h.queryAll<HTMLElement>('.registry');
  }

  function search(text: string): void {
    const input = h.query<HTMLInputElement>('input[type=search]')!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    h.detectChanges();
  }

  it('shows each connection with its host, protocols and authentication', () => {
    const [local, state, empty] = entries();

    expect(local.querySelector('.registry-host')?.textContent?.trim()).toBe('localhost:8082');
    expect(Array.from(local.querySelectorAll('.chip')).map((c) => c.textContent?.trim())).toEqual(['FHIR', 'HL7v2', 'Basic']);
    expect(local.textContent).toContain('default');
    expect(Array.from(state.querySelectorAll('.chip')).map((c) => c.textContent?.trim())).toEqual(['FHIR', 'Token']);
    expect(empty.querySelector('.registry-name')?.textContent?.trim()).toBe('Unnamed registry');
    expect(empty.querySelector('.registry-host')?.textContent?.trim()).toBe('No URL yet');
    expect(empty.textContent).toContain('No auth');
  });

  it('highlights the selected connection', () => {
    expect(h.text('.registry--active .registry-name')).toBe('State IIS');
    expect(h.query('.registry--active')?.getAttribute('aria-current')).toBe('true');
  });

  it('emits the picked connection and the New request', () => {
    const picked: ImmunizationRegistry[] = [];
    let created = 0;
    h.component.pick.subscribe((r) => picked.push(r));
    h.component.create.subscribe(() => (created += 1));

    entries()[0].click();
    h.click('.list-tools p-button button');

    expect(picked.map((r) => r.id)).toEqual([1]);
    expect(created).toBe(1);
  });

  it('filters on every word typed, across name, urls and tags', () => {
    search('state');
    expect(entries().map((e) => e.querySelector('.registry-name')?.textContent?.trim())).toEqual(['State IIS']);

    search('hl7v2 localhost');
    expect(entries().length).toBe(1);

    search('token');
    expect(h.text('.registry--active .registry-name')).toBe('State IIS');
  });

  it('says when nothing matches the search', () => {
    search('nowhere');

    expect(entries().length).toBe(0);
    expect(h.text('.empty')).toBe('No IIS connection matches “nowhere”.');
  });
});

describe('RegistryListComponent without connections', () => {
  it('shows the empty message, or loading', async () => {
    const h = await renderComponent(RegistryListComponent, {inputs: {registries: [], emptyMessage: 'Nothing here.'}});

    expect(h.text('.empty')).toBe('Nothing here.');

    h.fixture.componentRef.setInput('loading', true);
    h.detectChanges();

    expect(h.text('.empty')).toBe('Loading IIS connections…');
  });
});
