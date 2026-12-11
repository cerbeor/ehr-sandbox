import {ImmunizationRegistry} from '../../../core/models';
import {FormConfig, FormType} from '../../../shared/forms/form-config';

/**
 * IIS connection settings rendered by the form engine: identity, then the
 * three API urls. The facility id, authentication and advanced settings are cards of the
 * registry form itself (REGISTRY_ACCESS_CARD holds their controls).
 */
export const REGISTRY_FORM_CONFIG: FormConfig<ImmunizationRegistry> = [
  {
    title: 'IIS information',
    fields: [
      {type: FormType.text, title: 'Nickname', attributeName: 'name', required: true, span: 3},
      {type: FormType.textarea, title: 'Description', attributeName: 'description', span: 3},
      {
        type: FormType.text,
        title: 'Receiving facility',
        attributeName: 'receivingFacility',
        span: 3,
        hint: () => 'Sent as the MSH-6 segment of outgoing messages',
      },
    ],
  },
  {
    title: 'API URLs',
    fields: [
      {type: FormType.text, title: 'FHIR RESTful API URL', attributeName: 'iisFhirUrl', span: 3},
      {
        type: FormType.text,
        title: 'FHIR messaging URL',
        attributeName: 'iisFhirMessagingUrl',
        span: 3,
      },
      {type: FormType.text, title: 'HL7v2 SOAP URL', attributeName: 'iisHl7Url', span: 3},
    ],
  },
];

/**
 * The controls of the form's own facility, Authentication and Advanced cards: built,
 * reset and read by the engine like the others, rendered by the registry form.
 */
export const REGISTRY_ACCESS_CARD: FormConfig<ImmunizationRegistry>[number] = {
  title: 'Authentication and advanced',
  fields: [
    {type: FormType.text, title: 'Username', attributeName: 'iisUsername'},
    {type: FormType.text, title: 'Password or token', attributeName: 'iisPassword'},
    {type: FormType.text, title: 'IIS facility id', attributeName: 'iisFacilityId'},
    {type: FormType.text, title: 'Extra headers', attributeName: 'headers'},
  ],
};

/** Every control of the registry form, for the engine. */
export const REGISTRY_ENGINE_CONFIG: FormConfig<ImmunizationRegistry> = [...REGISTRY_FORM_CONFIG, REGISTRY_ACCESS_CARD];
