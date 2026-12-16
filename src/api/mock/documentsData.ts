import type {
  DocumentFeature,
  DocumentScope,
  DocumentVisibility,
} from '../documents';

/**
 * The UI prototype's seeded documents (synthetic samples on HCA – Acc_001,
 * Sanford – Acc_002 and Mayo Clinic – Acc_010, plus four organization
 * documents). `owner: 'me'` = the signed-in user.
 */

export const PEOPLE = {
  priya: { user_id: 'priya.menon@philips.com', name: 'Menon, Priya' },
  daniel: { user_id: 'daniel.brooks@philips.com', name: 'Brooks, Daniel' },
  laura: { user_id: 'laura.kim@philips.com', name: 'Kim, Laura' },
} as const;

export interface DocumentSeed {
  id: string;
  scope: DocumentScope;
  account_id: string | null;
  name: string;
  ext: 'pdf' | 'txt' | 'csv';
  size_kb: number;
  visibility: DocumentVisibility;
  use_in: DocumentFeature[];
  instructions?: string;
  owner: 'me' | keyof typeof PEOPLE;
  days_ago: number;
  failed?: string;
  /** File body; "## " lines are headings in the generated PDF. */
  text: string;
}

export const DOCUMENT_SEEDS: DocumentSeed[] = [
  {
    id: 'doc-hca-plan',
    scope: 'account',
    account_id: 'Acc_001',
    name: 'HCA – FY27 Account Plan',
    ext: 'pdf',
    size_kb: 1840,
    visibility: 'private',
    use_in: ['chat', 'smart_columns'],
    instructions:
      'Use for questions about our FY27 targets, priorities and the imaging refresh.',
    owner: 'me',
    days_ago: 18,
    text: [
      '## Summary',
      'This account plan covers HCA Healthcare for fiscal year 2027.',
      'Our FY27 bookings target for HCA is $42M, up 12% on FY26, with imaging and patient monitoring as the two growth areas.',
      '## Priorities',
      'HCA intends to replace six CT scanners and two MR systems at its Nashville campuses within the next 18 months, funded from the FY27 capital plan.',
      'The TriStar division is evaluating ultrasound fleet standardization across 14 hospitals, with a decision expected in Q2 2027.',
      'The patient monitoring agreement for the Florida division is due for renewal in March 2027 and covers 2,300 beds.',
      '## Competitive situation',
      'Siemens Healthineers renewed the MR service agreement at TriStar Centennial in 2025; it runs through 2028.',
      'GE HealthCare is piloting an AI ultrasound workflow at two Florida hospitals.',
      '## Relationships',
      'The CIO, Marcus Hale, sponsors the enterprise imaging consolidation and prefers vendor-neutral archives.',
      'The next executive briefing is planned for January 2027 in Nashville.',
      '## Risks',
      'Budget pressure from labor costs may push the MR replacement into FY28.',
    ].join('\n'),
  },
  {
    id: 'doc-hca-mpa',
    scope: 'account',
    account_id: 'Acc_001',
    name: 'HCA Master Purchase Agreement 2026',
    ext: 'pdf',
    size_kb: 3260,
    visibility: 'public',
    use_in: ['chat'],
    instructions: 'Use for contract terms, pricing tiers and renewal dates.',
    owner: 'priya',
    days_ago: 40,
    text: [
      '## Agreement',
      'This Master Purchase Agreement between Philips and HCA Healthcare was signed on 3 February 2026 and runs for five years, until 2 February 2031.',
      '## Pricing',
      'Imaging systems receive a 14% discount off list price, patient monitoring receives 11% and enterprise informatics software receives 9%.',
      'Volume rebates of 2% apply once annual purchases exceed $25M.',
      '## Terms',
      'Either party must give 180 days written notice before the renewal date to renegotiate pricing.',
      'Service response time for critical imaging systems is 4 hours on site.',
      'Payment terms are net 60 days from invoice.',
    ].join('\n'),
  },
  {
    id: 'doc-hca-notes',
    scope: 'account',
    account_id: 'Acc_001',
    name: 'CIO meeting notes – 12 Nov',
    ext: 'txt',
    size_kb: 3,
    visibility: 'private',
    use_in: ['chat'],
    owner: 'me',
    days_ago: 13,
    text: [
      'CIO call - 12 Nov 2026',
      'Attendees: Marcus Hale (CIO), Dana Ortiz (VP Imaging) and our account team.',
      'Marcus confirmed the enterprise imaging consolidation will go to the board in February 2027.',
      'They want a single vendor-neutral archive across all divisions by the end of 2028.',
      'Dana raised concerns about CT downtime during the replacement program, so they need a phased rollout plan.',
      'Action: send a reference architecture and two customer references by 1 December.',
    ].join('\n'),
  },
  {
    id: 'doc-hca-scan',
    scope: 'account',
    account_id: 'Acc_001',
    name: 'Scanned signature pages',
    ext: 'pdf',
    size_kb: 7420,
    visibility: 'public',
    use_in: ['chat'],
    owner: 'daniel',
    days_ago: 6,
    failed:
      'We couldn’t read any text in this file. It may be a scanned image or password-protected. Upload a searchable PDF instead.',
    text: 'Signature pages (scanned image).',
  },
  {
    id: 'doc-mayo-proposal',
    scope: 'account',
    account_id: 'Acc_010',
    name: 'Mayo Clinic – Enterprise Imaging Proposal',
    ext: 'pdf',
    size_kb: 5120,
    visibility: 'public',
    use_in: ['chat', 'smart_columns'],
    instructions:
      'Use when discussing the enterprise imaging opportunity or the proposal timeline.',
    owner: 'laura',
    days_ago: 25,
    text: [
      '## Proposal',
      'Philips proposed an enterprise imaging platform for Mayo Clinic covering radiology, cardiology and pathology across the Rochester, Arizona and Florida campuses.',
      'The proposal includes replacing 4 MR systems and 3 CT scanners in Rochester over the next 18 months.',
      '## Commercials',
      'The total proposal value is $68M over seven years, including service.',
      '## Timeline',
      "Mayo's evaluation committee will shortlist vendors in January 2027 and award the contract in April 2027.",
      '## Competition',
      'Siemens Healthineers and GE HealthCare were also invited to bid; Canon Medical declined.',
    ].join('\n'),
  },
  {
    id: 'doc-sanford-quote',
    scope: 'account',
    account_id: 'Acc_002',
    name: 'Sanford – Q4 quote lines',
    ext: 'csv',
    size_kb: 2,
    visibility: 'private',
    use_in: ['chat'],
    owner: 'me',
    days_ago: 9,
    text: [
      'Item,Quantity,Unit price (USD),Discount,Status',
      'EPIQ Elite ultrasound,6,182000,12%,Quoted',
      'IntelliVue MX750 patient monitor,40,21000,10%,Negotiating',
      'Incisive CT 128,1,1150000,14%,Awaiting budget approval',
    ].join('\n'),
  },
  {
    id: 'doc-org-portfolio',
    scope: 'organization',
    account_id: null,
    name: 'Philips Product Portfolio 2026',
    ext: 'pdf',
    size_kb: 9800,
    visibility: 'public',
    use_in: ['chat', 'smart_columns'],
    instructions:
      "Use when recommending Philips products or matching an account's needs to solutions.",
    owner: 'laura',
    days_ago: 60,
    text: [
      '## Imaging',
      'Philips CT systems include the Incisive and Spectral CT families; Spectral CT provides spectral data on every scan.',
      'Philips MR systems with BlueSeal helium-free magnets remove the need for helium refills.',
      '## Ultrasound',
      'EPIQ and Affiniti ultrasound systems cover general imaging, cardiology and point of care.',
      '## Monitoring',
      'IntelliVue patient monitors and the Capsule device integration platform support enterprise patient monitoring.',
      '## Informatics',
      'Philips enterprise imaging includes a vendor-neutral archive, a diagnostic viewer and AI workflow orchestration.',
    ].join('\n'),
  },
  {
    id: 'doc-org-battlecard',
    scope: 'organization',
    account_id: null,
    name: 'Competitive Battlecard – Imaging',
    ext: 'pdf',
    size_kb: 2210,
    visibility: 'public',
    use_in: ['chat', 'smart_columns'],
    instructions:
      'Use for competitor comparisons against GE HealthCare, Siemens Healthineers and Canon Medical.',
    owner: 'laura',
    days_ago: 45,
    text: [
      '## How to position',
      'Against Siemens Healthineers, lead with helium-free MR operations and lower total cost of ownership.',
      'Against GE HealthCare, lead with Spectral CT image quality and the enterprise imaging workflow.',
      'Against Canon Medical, lead with service coverage and enterprise informatics integration.',
      '## Account notes',
      'At Mayo Clinic, Siemens Healthineers holds the MR service contract for the Rochester campus through 2027.',
      'At Sanford Health, GE HealthCare won the 2025 ultrasound refresh for the Fargo region.',
      'At HCA Healthcare, Canon Medical is piloting CT systems in two TriStar hospitals.',
    ].join('\n'),
  },
  {
    id: 'doc-org-tenders',
    scope: 'organization',
    account_id: null,
    name: 'Key Account Tender Calendar 2027',
    ext: 'pdf',
    size_kb: 640,
    visibility: 'public',
    use_in: ['chat', 'smart_columns'],
    instructions:
      'Use for questions about upcoming tenders, RFPs and procurement deadlines at key accounts.',
    owner: 'laura',
    days_ago: 20,
    text: [
      '## Upcoming tenders',
      'Mayo Clinic: the enterprise imaging tender for the Rochester campus closes in April 2027.',
      'HCA Healthcare: an RFP for patient monitoring across the Florida division is expected in Q2 2027.',
      'Sanford Health: a procurement notice for six ultrasound systems was published in November 2026.',
      'Baylor Scott & White Health: the cardiology information system tender was awarded to a competitor in October 2026.',
      'CommonSpirit Health: an open tender for interventional X-ray equipment runs until March 2027.',
    ].join('\n'),
  },
  {
    id: 'doc-org-playbook',
    scope: 'organization',
    account_id: null,
    name: 'Enterprise Sales Playbook',
    ext: 'pdf',
    size_kb: 1350,
    visibility: 'public',
    use_in: ['chat'],
    owner: 'me',
    days_ago: 70,
    text: [
      '## Discovery',
      'Start every enterprise opportunity with a discovery workshop covering clinical, IT and financial stakeholders.',
      '## Qualification',
      'Qualify opportunities on budget, decision process, timeline and competitive situation before proposing.',
      '## Proposals',
      'Executive proposals should lead with outcomes, a phased plan and a total cost of ownership view.',
    ].join('\n'),
  },
];

/**
 * Sample documents given to every other account the first time it's opened,
 * so any real account has something to try the feature on. The prototype's
 * HCA documents (plus Sanford's quote lines) without account names.
 * `account_id` is filled in per account; ids get the account id appended.
 */
export const ACCOUNT_TEMPLATE_SEEDS: Omit<DocumentSeed, 'account_id'>[] = [
  {
    id: 'doc-sample-plan',
    scope: 'account',
    name: 'FY27 Account Plan',
    ext: 'pdf',
    size_kb: 1840,
    visibility: 'private',
    use_in: ['chat', 'smart_columns'],
    instructions:
      'Use for questions about our FY27 targets, priorities and the imaging refresh.',
    owner: 'me',
    days_ago: 18,
    text: [
      '## Summary',
      'This account plan covers the account for fiscal year 2027.',
      'Our FY27 bookings target is up 12% on FY26, with imaging and patient monitoring as the two growth areas.',
      '## Priorities',
      'The account intends to replace six CT scanners and two MR systems within the next 18 months, funded from the FY27 capital plan.',
      'Ultrasound fleet standardization is being evaluated, with a decision expected in Q2 2027.',
      'The patient monitoring agreement is due for renewal in March 2027.',
      '## Competitive situation',
      'Siemens Healthineers holds the MR service agreement through 2028.',
      'GE HealthCare is piloting an AI ultrasound workflow.',
      '## Risks',
      'Budget pressure from labor costs may push the MR replacement into FY28.',
    ].join('\n'),
  },
  {
    id: 'doc-sample-mpa',
    scope: 'account',
    name: 'Master Purchase Agreement 2026',
    ext: 'pdf',
    size_kb: 3260,
    visibility: 'public',
    use_in: ['chat'],
    instructions: 'Use for contract terms, pricing tiers and renewal dates.',
    owner: 'priya',
    days_ago: 40,
    text: [
      '## Agreement',
      'This Master Purchase Agreement was signed on 3 February 2026 and runs for five years, until 2 February 2031.',
      '## Pricing',
      'Imaging systems receive a 14% discount off list price, patient monitoring receives 11% and enterprise informatics software receives 9%.',
      'Volume rebates of 2% apply once annual purchases exceed $25M.',
      '## Terms',
      'Either party must give 180 days written notice before the renewal date to renegotiate pricing.',
      'Payment terms are net 60 days from invoice.',
    ].join('\n'),
  },
  {
    id: 'doc-sample-notes',
    scope: 'account',
    name: 'CIO meeting notes – 12 Nov',
    ext: 'txt',
    size_kb: 3,
    visibility: 'private',
    use_in: ['chat'],
    owner: 'me',
    days_ago: 13,
    text: [
      'CIO call - 12 Nov 2026',
      'The CIO confirmed the enterprise imaging consolidation will go to the board in February 2027.',
      'They want a single vendor-neutral archive across all sites by the end of 2028.',
      'Action: send a reference architecture and two customer references by 1 December.',
    ].join('\n'),
  },
  {
    id: 'doc-sample-scan',
    scope: 'account',
    name: 'Scanned signature pages',
    ext: 'pdf',
    size_kb: 7420,
    visibility: 'public',
    use_in: ['chat'],
    owner: 'daniel',
    days_ago: 6,
    failed:
      'We couldn’t read any text in this file. It may be a scanned image or password-protected. Upload a searchable PDF instead.',
    text: 'Signature pages (scanned image).',
  },
  {
    id: 'doc-sample-quote',
    scope: 'account',
    name: 'Q4 quote lines',
    ext: 'csv',
    size_kb: 2,
    visibility: 'private',
    use_in: ['chat'],
    owner: 'me',
    days_ago: 9,
    text: [
      'Item,Quantity,Unit price (USD),Discount,Status',
      'EPIQ Elite ultrasound,6,182000,12%,Quoted',
      'IntelliVue MX750 patient monitor,40,21000,10%,Negotiating',
      'Incisive CT 128,1,1150000,14%,Awaiting budget approval',
    ].join('\n'),
  },
];
