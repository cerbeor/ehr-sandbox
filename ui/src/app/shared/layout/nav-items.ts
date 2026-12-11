/**
 * Navigation model for the sidebar, resolved into links by EhrShellContext. Links are built from the tenant/facility
 * ids in the url, so every destination stays directly linkable.
 */
export interface EhrNavItem {
  label: string;
  icon: string;
  /** Route segments appended to the current context prefix. */
  path: string[];
  tooltip?: string;
  /** Where the item becomes reachable. */
  scope: 'global' | 'tenant' | 'facility';
  /** Not yet implemented — rendered but visibly marked. */
  pending?: boolean;
  /**
   * Global page that also exists under /t/:tenantId, so navigating to it
   * from inside a tenant preserves the selection.
   */
  tenantScopable?: boolean;
}

export interface EhrNavSection {
  title: string;
  scope: 'global' | 'tenant' | 'facility';
  items: EhrNavItem[];
  /** 'top': pinned links without a title; 'bottom': pinned to the sidebar's bottom (see NavSection). */
  placement?: 'top' | 'bottom';
  /** Groups shown inside this one, after its items: Facility inside Tenant, School, Messaging and Quality inside Facility. */
  sections?: EhrNavSection[];
}

export const NAV_SECTIONS: EhrNavSection[] = [
  {
    title: 'Overview',
    scope: 'global',
    placement: 'top',
    items: [
      {
        label: 'Home',
        icon: 'pi pi-home',
        path: ['/home'],
        tooltip: 'Home and introduction',
        scope: 'global',
        tenantScopable: true,
      },
      {
        label: 'All Tenants',
        icon: 'pi pi-building',
        path: ['/tenants'],
        tooltip: 'Select or create a tenant',
        scope: 'global',
        tenantScopable: true,
      },
      {
        label: 'IIS Settings',
        icon: 'pi pi-cog',
        path: ['/settings'],
        tooltip: 'IIS connection settings',
        scope: 'global',
        tenantScopable: true,
      },
    ],
  },
  {
    title: 'Tenant',
    scope: 'tenant',
    items: [
      {
        label: 'Facilities',
        icon: 'pi pi-sitemap',
        path: ['facilities'],
        tooltip: 'Facilities management',
        scope: 'tenant',
      },
      {
        label: 'Clinicians',
        icon: 'pi pi-id-card',
        path: ['clinicians'],
        tooltip: 'Clinicians management',
        scope: 'tenant',
      },
    ],
    sections: [
      {
        title: 'Facility',
        scope: 'facility',
        items: [
          {
            label: 'Dashboard',
            icon: 'pi pi-th-large',
            path: ['dashboard'],
            tooltip: 'Patients & immunizations',
            scope: 'facility',
          },
          {
            label: 'Patients',
            icon: 'pi pi-users',
            path: ['patients'],
            tooltip: 'Patient list',
            scope: 'facility',
          },
          {
            label: 'Facility details',
            icon: 'pi pi-building-columns',
            path: ['facility'],
            tooltip: 'This facility, its children and its issues',
            scope: 'facility',
          },
          {
            label: 'Groups',
            icon: 'pi pi-clone',
            path: ['groups'],
            tooltip: 'Group management',
            scope: 'facility',
          },
        ],
        sections: [
          {
            title: 'School',
            scope: 'facility',
            items: [
              {
                label: 'Classes',
                icon: 'pi pi-book',
                path: ['school-classes'],
                tooltip: 'School classes reported to the IIS',
                scope: 'facility',
              },
              {
                label: 'Students',
                icon: 'pi pi-graduation-cap',
                path: ['school-students'],
                tooltip: 'Students and their school classes',
                scope: 'facility',
              },
            ],
          },
          {
            title: 'Messaging',
            scope: 'facility',
            items: [
              {
                label: 'HL7v2',
                icon: 'pi pi-send',
                path: ['hl7v2'],
                tooltip: 'Edit and send HL7v2 messages (VXU, QBP) to an IIS',
                scope: 'facility',
              },
              {
                label: 'FHIR',
                icon: 'pi pi-share-alt',
                path: ['fhir'],
                tooltip: "Test client for this EHR's FHIR server",
                scope: 'facility',
              },
              {
                label: 'Bulk Data',
                icon: 'pi pi-database',
                path: ['bulk'],
                tooltip: 'Bulk data import testing',
                scope: 'facility',
              },
              {
                label: 'Subscriptions',
                icon: 'pi pi-bell',
                path: ['subscription'],
                tooltip: 'FHIR Subscriptions to an IIS',
                scope: 'facility',
              },
              {
                label: 'SH Links',
                icon: 'pi pi-link',
                path: ['sh-links'],
                tooltip: 'Read SMART Health Links',
                scope: 'facility',
              },
            ],
          },
          {
            title: 'Quality',
            scope: 'facility',
            items: [
              {
                label: 'Data Quality Issues',
                icon: 'pi pi-exclamation-triangle',
                path: ['feedback'],
                tooltip: 'Issues the IIS reported about this facility',
                scope: 'facility',
              },
              {
                label: 'Acknowledgments',
                icon: 'pi pi-inbox',
                path: ['ack'],
                tooltip: 'Read an HL7v2 ACK; the acknowledgements stored here',
                scope: 'facility',
              },
            ],
          },
        ],
      },
    ],
  },
  {
    title: 'Tutorials',
    scope: 'global',
    placement: 'bottom',
    items: [
      {
        label: 'First steps',
        icon: 'pi pi-flag',
        path: ['/first-steps'],
        tooltip: 'Initial configuration — tenant, facility and IIS',
        scope: 'global',
      },
      {
        label: 'VXU Step by step',
        icon: 'pi pi-send',
        path: ['/vxu-steps'],
        tooltip: 'Build a VXU message step by step',
        scope: 'global',
      },
      {
        label: 'Group Step by step',
        icon: 'pi pi-users',
        path: ['/group-steps'],
        tooltip: 'Send patients to an IIS, group them there, bulk import the group',
        scope: 'global',
      },
    ],
  },
];
