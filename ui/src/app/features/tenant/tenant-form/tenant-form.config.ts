import {Tenant} from '../../../core/models';
import {FormCard, FormType} from '../../../shared/forms/form-config';

export const ALIAS_MAX_LENGTH = 30;

const ADJECTIVES = ['Sunny', 'Green', 'Blue', 'Silver', 'Golden', 'Bright', 'Clear', 'Swift', 'Grand', 'Noble'];
const NOUNS = ['Valley', 'Ridge', 'Creek', 'Harbor', 'Meadow', 'Summit', 'Grove', 'Lake', 'Pines', 'Vista'];
const pick = <T>(items: T[]): T => items[Math.floor(Math.random() * items.length)];

/** A random tenant name, when the backend's is out of reach: "SilverCreek123". */
export function randomTenantName(): string {
  return `${pick(ADJECTIVES)}${pick(NOUNS)}${Math.floor(Math.random() * 900) + 100}`;
}

/** A random alias: "Silver Creek", well under ALIAS_MAX_LENGTH. */
export function randomTenantAlias(): string {
  return `${pick(ADJECTIVES)} ${pick(NOUNS)}`;
}

export const TENANT_FORM_CONFIG: FormCard<Tenant>[] = [
  {
    title: 'Environment / Tenant',
    note: 'A sandbox works with independent testing environments, which can then include multiple facilities.',
    fields: [
      {
        type: FormType.text,
        title: 'Tenant name',
        attributeName: 'nameDisplay',
        required: true,
        span: 3,
        // Tenant names avoid spaces: flavors are underscore-separated words of the name.
        inputFilter: (text) => text.replace(/\s/g, '_'),
        hint: () => 'Spaces become underscores',
      },
      {
        type: FormType.text,
        title: 'Alias',
        attributeName: 'alias',
        span: 2,
        maxLength: ALIAS_MAX_LENGTH,
        fillRandom: randomTenantAlias,
        hint: (value) => `Shown in menus instead of the name · ${String(value ?? '').length}/${ALIAS_MAX_LENGTH}`,
      },
    ],
  },
];
