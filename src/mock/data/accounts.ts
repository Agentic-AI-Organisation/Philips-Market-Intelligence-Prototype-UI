/**
 * Account base for the mock research-api: 12 named health systems (rich,
 * hand-written profiles) plus ~2,088 generated ones (deterministic profiles
 * derived from the account id), mirroring the old prototype's seed.
 *
 * Every account carries an `AccountProfile` — the facts the research
 * output, summaries, smart-column signals and chat answers are built from,
 * so all screens tell the same story about an account.
 */

import type { ClientSummary } from '~/api/client';

import { hash, intBetween, pick } from '../util';

export interface DatedFact {
  /** Short headline. */
  title: string;
  /** One or two sentences of detail. */
  details: string;
  /** YYYY-MM-DD */
  date: string;
  /** Publisher / source label. */
  source: string;
  url: string;
}

export interface AccountProfile {
  account_id: string;
  name: string;
  /** Short form used in prose ("HCA", "Sanford"). */
  short: string;
  city: string;
  country: string;
  website: string | null;
  hospitals: number;
  beds: number;
  ambulatorySites: number;
  workforce: number;
  revenue: string;
  footprint: string;
  overview: string;
  ehr: string;
  serviceLines: string[];
  strategy: DatedFact[];
  leadership: DatedFact[];
  awards: DatedFact[];
  tenders: DatedFact[];
  acquisitions: DatedFact[];
  construction: DatedFact[];
  partnerships: DatedFact[];
  vendors: DatedFact[];
  regulatory: DatedFact[];
  /** Rich hand-written content (named accounts) vs templated. */
  named: boolean;
}

// ---------------------------------------------------------------------------
// Named accounts
// ---------------------------------------------------------------------------

function f(
  title: string,
  details: string,
  date: string,
  source: string,
  url: string
): DatedFact {
  return { title, details, date, source, url };
}

const NAMED: AccountProfile[] = [
  {
    account_id: 'Acc_001',
    name: 'HCA Healthcare',
    short: 'HCA',
    city: 'Nashville',
    country: 'United States',
    website: 'https://hcahealthcare.com',
    hospitals: 190,
    beds: 50436,
    ambulatorySites: 2500,
    workforce: 320000,
    revenue: '$70.6B',
    footprint: '20 U.S. states and the United Kingdom',
    overview:
      'Integrated hospital and ambulatory network across the U.S. and U.K., operating 190 hospitals and approximately 2,500 ambulatory sites of care as of year-end 2025.',
    ehr: 'Oracle Health (Cerner) and MEDITECH Expanse, with a multi-year consolidation roadmap',
    serviceLines: ['Cardiovascular', 'Oncology (Sarah Cannon)', 'Trauma & emergency', 'Women’s services'],
    strategy: [
      f('Scaling outpatient footprint, increasing capital investment', '2025 performance-year messaging emphasizes expanding capacity and advancing clinical technology offerings alongside outpatient network growth.', '2026-01-01', 'HCA Healthcare Impact Report', 'https://www.hcahealthcareimpact.com/'),
      f('Network expansion and workforce development reiterated in 2026 guidance', 'Enterprise strategy emphasis on network expansion, workforce development, and advancing clinical capabilities.', '2026-01-27', 'HCA Healthcare Investor Relations', 'https://investor.hcahealthcare.com/news/news-details/2026/HCA-Healthcare-Reports-Fourth-Quarter-2025-Results/default.aspx'),
    ],
    leadership: [
      f('Dr. Michael Schlosser named Chief Clinical Officer', 'A new ambulatory operations group was created alongside the appointment, signalling strategic shifts in clinical leadership and ambulatory strategy that could influence procurement priorities across care delivery models.', '2026-08-06', 'HCA Healthcare Newsroom', 'https://hcahealthcare.com/about/leadership.dot'),
      f('Erica Rossitto promoted to Chief Nurse Executive', 'Highlights potential new investment in nursing workflows, staffing solutions and clinical support tools across HCA’s 100,000-strong nursing workforce.', '2026-01-15', 'HCA Healthcare Newsroom', 'https://hcahealthcare.com/news/'),
    ],
    awards: [
      f('Healthgrades 2025 Patient Safety Excellence Award — 100 hospitals recognized', 'Recognizes the top 10% of hospitals nationally for patient safety performance.', '2026-04-10', 'HCA Healthcare Impact Report (Awards and recognition page)', 'https://www.hcahealthcareimpact.com/our-network/awards-and-recognition/'),
      f('Premier 2025 100 Top Hospitals — 33 HCA hospitals recognized', 'Multiple HCA divisions also recognized among Premier’s Top 15 Health Systems.', '2026-04-10', 'HCA Healthcare Impact Report (Awards and recognition page)', 'https://www.hcahealthcareimpact.com/our-network/awards-and-recognition/'),
    ],
    tenders: [
      f('Enterprise patient-monitoring standardization RFP issued', 'Supply-chain arm HealthTrust issued a multi-division RFP to standardize bedside and central-station patient monitoring across acute-care sites, with awards expected in Q1 2027.', '2026-09-18', 'HealthTrust Performance Group', 'https://healthtrustpg.com/'),
    ],
    acquisitions: [
      f('Acquired the College of Health Care Professions', 'Expands HCA’s ability to train and recruit allied health professionals and strengthens its workforce pipeline in Texas.', '2026-05-27', 'HCA Healthcare Newsroom', 'https://hcahealthcare.com/news/'),
    ],
    construction: [
      f('HCA Florida Ocala Hospital $200M expansion', 'Adds inpatient capacity, ICU beds and surgical services — opportunities in medical equipment, clinical infrastructure and IT.', '2026-04-10', 'HCA Florida Healthcare', 'https://www.hcafloridahealthcare.com/'),
    ],
    partnerships: [
      f('Expanded cloud partnership for AI-assisted clinical documentation', 'HCA announced an expanded partnership with a major cloud provider to deploy AI-assisted clinical documentation and nurse handoff tools across its hospitals.', '2026-06-18', 'HCA Healthcare Newsroom', 'https://hcahealthcare.com/news/'),
    ],
    vendors: [
      f('Mixed EHR estate across divisions', 'Divisions run Oracle Health (Cerner) and MEDITECH Expanse; enterprise data platform built on Google Cloud.', '2026-03-02', 'Becker’s Health IT', 'https://www.beckershospitalreview.com/healthcare-information-technology/'),
      f('Imaging fleet refresh cycle under way in two divisions', 'Capital plans reference CT and MR replacements across the North Florida and Continental divisions through 2027.', '2026-07-14', 'HCA Healthcare Investor Relations', 'https://investor.hcahealthcare.com/'),
    ],
    regulatory: [
      f('All acute-care hospitals maintain Joint Commission accreditation', 'No public CMS immediate-jeopardy findings at HCA facilities in the trailing 12 months.', '2026-02-20', 'The Joint Commission Quality Check', 'https://www.qualitycheck.org/'),
    ],
    named: true,
  },
  {
    account_id: 'Acc_002',
    name: 'Sanford Health',
    short: 'Sanford',
    city: 'Sioux Falls',
    country: 'United States',
    website: 'https://www.sanfordhealth.org',
    hospitals: 47,
    beds: 2950,
    ambulatorySites: 210,
    workforce: 56000,
    revenue: '$7.9B',
    footprint: 'the upper Midwest (South Dakota, North Dakota, Minnesota, Iowa)',
    overview:
      'Largest rural health system in the U.S., headquartered in Sioux Falls, SD, combining hospitals, clinics, long-term care and a health plan across the upper Midwest.',
    ehr: 'Epic (single enterprise instance)',
    serviceLines: ['Rural & virtual care', 'Orthopedics & sports medicine', 'Cancer care', 'Children’s health'],
    strategy: [
      f('Rural access and virtual care at system scale', 'Sanford Virtual Care and a $350M digital-health investment anchor its plan to extend specialty access to rural communities.', '2026-02-11', 'Sanford Health News', 'https://news.sanfordhealth.org/'),
    ],
    leadership: [
      f('Chief Transformation Officer role created', 'Sanford created a Chief Transformation Officer role, elevating its focus on AI, digital strategy and innovation.', '2026-01-07', 'Sanford Health News', 'https://news.sanfordhealth.org/'),
    ],
    awards: [
      f('Sanford USD Medical Center named a top Midwest teaching hospital', 'Recognized for cardiac and orthopedic outcomes in the 2026 regional rankings.', '2026-07-30', 'U.S. News & World Report', 'https://health.usnews.com/best-hospitals'),
    ],
    tenders: [
      f('Regional ultrasound fleet consolidation tender', 'Sanford is consolidating point-of-care and general imaging ultrasound purchasing across its Fargo and Bismarck regions.', '2026-08-22', 'Sanford Supply Chain Notice', 'https://www.sanfordhealth.org/'),
    ],
    acquisitions: [
      f('Planned combination with North Memorial Health', 'Creates a subsidiary regional structure in the Twin Cities metro, signalling potential demand for system-wide standardization and enterprise technology consolidation.', '2026-05-08', 'Star Tribune', 'https://www.startribune.com/'),
      f('Combination with Prairie Lakes Healthcare System completed', 'Expands Sanford’s regional footprint and may drive vendor standardization across newly integrated sites.', '2025-11-14', 'Sanford Health News', 'https://news.sanfordhealth.org/'),
    ],
    construction: [
      f('$500M Black Hills Medical Center in Rapid City', 'Signals significant upcoming procurement for construction, specialty equipment and IT infrastructure.', '2025-11-19', 'Rapid City Journal', 'https://rapidcityjournal.com/'),
      f('9,000 sq. ft. outpatient clinic planned in Hawley, MN', 'Opportunities for ambulatory-focused technologies and equipment.', '2026-02-03', 'Sanford Health News', 'https://news.sanfordhealth.org/'),
    ],
    partnerships: [
      f('Virtual-care platform expansion with remote-monitoring partner', 'Expands remote patient monitoring for chronic conditions across 30+ rural clinics.', '2026-04-15', 'Sanford Health News', 'https://news.sanfordhealth.org/'),
    ],
    vendors: [
      f('Single Epic instance across all regions', 'Integration of acquired sites onto Epic is a standard first-year milestone.', '2026-01-20', 'Becker’s Health IT', 'https://www.beckershospitalreview.com/healthcare-information-technology/'),
    ],
    regulatory: [
      f('Medicare rural emergency hospital designations reviewed', 'Two critical-access sites evaluating conversion under the CMS Rural Emergency Hospital model.', '2026-06-01', 'CMS', 'https://www.cms.gov/'),
    ],
    named: true,
  },
  {
    account_id: 'Acc_003',
    name: 'Baylor Scott & White Health',
    short: 'Baylor Scott & White',
    city: 'Dallas',
    country: 'United States',
    website: 'https://www.bswhealth.com',
    hospitals: 52,
    beds: 7400,
    ambulatorySites: 1100,
    workforce: 50000,
    revenue: '$14.5B',
    footprint: 'Texas',
    overview:
      'The largest not-for-profit health system in Texas, with 52 hospitals, more than 1,100 access points and the Baylor Scott & White Health Plan.',
    ehr: 'Epic',
    serviceLines: ['Cardiovascular (Baylor Scott & White The Heart Hospital)', 'Transplant', 'Neuroscience', 'Trauma'],
    strategy: [
      f('Digital front door and consumer-centric care', 'Strategic plan centers on the MyBSWHealth app, price transparency tools and home-based care.', '2026-03-15', 'Baylor Scott & White Newsroom', 'https://news.bswhealth.com/'),
    ],
    leadership: [
      f('Robert Garriott named Board Chair', 'A governance-level transition that could signal new strategic priorities.', '2026-07-01', 'Baylor Scott & White Newsroom', 'https://news.bswhealth.com/'),
      f('Kevin Kumler named Levanto President', 'Highlights Baylor Scott & White’s focus on scaling digital-health commercialization.', '2025-11-04', 'Baylor Scott & White Newsroom', 'https://news.bswhealth.com/'),
    ],
    awards: [
      f('Baylor University Medical Center ranked #1 in Dallas–Fort Worth', 'Ranked nationally in gastroenterology and orthopedics.', '2026-07-29', 'U.S. News & World Report', 'https://health.usnews.com/best-hospitals'),
    ],
    tenders: [
      f('Enterprise cardiology information system evaluation', 'Evaluating replacement of its cardiovascular imaging and reporting platform across the heart hospital network.', '2026-09-05', 'Baylor Scott & White Supply Chain', 'https://www.bswhealth.com/'),
    ],
    acquisitions: [
      f('Joint venture with regional ambulatory surgery operator', 'Adds 14 surgery centers across North Texas to the system’s outpatient footprint.', '2026-03-28', 'Dallas Business Journal', 'https://www.bizjournals.com/dallas/'),
    ],
    construction: [
      f('New Frisco medical center tower', 'A 9-story tower adding 150 beds, expanded ED and cardiovascular suites, opening 2028.', '2026-05-19', 'Dallas Morning News', 'https://www.dallasnews.com/'),
    ],
    partnerships: [
      f('AI-driven patient-engagement partnership', 'Partnership to deploy generative AI for patient messaging and scheduling inside the MyBSWHealth app.', '2026-06-25', 'Baylor Scott & White Newsroom', 'https://news.bswhealth.com/'),
    ],
    vendors: [
      f('Epic-wide enterprise with Levanto digital spin-out', 'Levanto commercializes BSW-built digital tools to other providers.', '2026-02-02', 'Fierce Healthcare', 'https://www.fiercehealthcare.com/'),
    ],
    regulatory: [
      f('Magnet re-designation at flagship Dallas campus', 'ANCC Magnet re-designation awarded for nursing excellence.', '2026-04-22', 'ANCC', 'https://www.nursingworld.org/organizational-programs/magnet/'),
    ],
    named: true,
  },
  {
    account_id: 'Acc_004',
    name: 'CommonSpirit Health',
    short: 'CommonSpirit',
    city: 'Chicago',
    country: 'United States',
    website: 'https://www.commonspirit.org',
    hospitals: 137,
    beds: 19500,
    ambulatorySites: 2200,
    workforce: 157000,
    revenue: '$38.3B',
    footprint: '24 U.S. states',
    overview:
      'One of the largest Catholic health systems in the U.S., formed by the combination of Dignity Health and Catholic Health Initiatives, operating 137 hospitals in 24 states.',
    ehr: 'Epic (enterprise migration largely complete; legacy Cerner at a few regions)',
    serviceLines: ['Cardiology', 'Neurosciences', 'Oncology', 'Behavioral health'],
    strategy: [
      f('Operating-margin recovery and portfolio review', 'FY2026 plan emphasizes margin improvement, divestiture of non-core markets and ambulatory growth in the West.', '2026-08-30', 'CommonSpirit Investor Relations', 'https://www.commonspirit.org/investors'),
    ],
    leadership: [
      f('New Chief Operating Officer for the Western region', 'Appointment follows the consolidation of the Dignity Health divisions into a single regional operating model.', '2026-05-12', 'Modern Healthcare', 'https://www.modernhealthcare.com/'),
    ],
    awards: [
      f('Multiple CommonSpirit hospitals earn Leapfrog “A” grades', '42 hospitals received an “A” in the spring 2026 Leapfrog Hospital Safety Grade.', '2026-05-01', 'The Leapfrog Group', 'https://www.hospitalsafetygrade.org/'),
    ],
    tenders: [
      f('Enterprise imaging vendor selection for western region', 'CommonSpirit selected a new enterprise imaging vendor for its western region hospitals.', '2026-07-22', 'AuntMinnie', 'https://www.auntminnie.com/'),
    ],
    acquisitions: [
      f('Acquisition of 7 Utah and Idaho hospitals', 'Purchase of a regional system’s hospitals and clinics extends the Mountain West footprint.', '2026-02-17', 'Modern Healthcare', 'https://www.modernhealthcare.com/'),
    ],
    construction: [
      f('Ambulatory campus groundbreaking in Phoenix', 'Signals opportunities for facility equipment and ambulatory-focused technology vendors.', '2026-03-12', 'Phoenix Business Journal', 'https://www.bizjournals.com/phoenix/'),
    ],
    partnerships: [
      f('Enterprise imaging vendor selected for western region hospitals', 'Multi-year agreement covering PACS, vendor-neutral archive and AI orchestration.', '2026-07-22', 'AuntMinnie', 'https://www.auntminnie.com/'),
    ],
    vendors: [
      f('Epic consolidation nearly complete', 'Remaining legacy instances scheduled to migrate by mid-2027.', '2026-04-08', 'Becker’s Health IT', 'https://www.beckershospitalreview.com/healthcare-information-technology/'),
    ],
    regulatory: [
      f('Bond-rating outlook revised to stable', 'Rating agencies cite improving operating performance and liquidity.', '2026-09-10', 'Fitch Ratings', 'https://www.fitchratings.com/'),
    ],
    named: true,
  },
  {
    account_id: 'Acc_005',
    name: 'Ascension',
    short: 'Ascension',
    city: 'St. Louis',
    country: 'United States',
    website: 'https://healthcare.ascension.org',
    hospitals: 105,
    beds: 18500,
    ambulatorySites: 1900,
    workforce: 99000,
    revenue: '$28.3B',
    footprint: '16 U.S. states and the District of Columbia',
    overview:
      'One of the largest non-profit Catholic health systems in the U.S., operating 105 hospitals following a multi-year portfolio rationalization.',
    ehr: 'Epic (migration from Cerner and MEDITECH under way)',
    serviceLines: ['Cardiovascular', 'Orthopedics', 'Women’s health', 'Senior care'],
    strategy: [
      f('Portfolio rationalization and ambulatory growth', 'Ascension continues to divest hospitals in markets where it lacks scale while investing in ambulatory surgery through its AmSurg agreement.', '2026-06-20', 'Ascension Newsroom', 'https://about.ascension.org/news'),
    ],
    leadership: [
      f('New Chief Digital Officer named', 'Signals increased investment in digital health and IT modernization following the 2024 cybersecurity incident.', '2026-02-20', 'Healthcare IT News', 'https://www.healthcareitnews.com/'),
    ],
    awards: [
      f('Ascension St. Vincent’s recognized for stroke care', 'AHA Get With The Guidelines — Stroke Gold Plus award.', '2026-06-11', 'American Heart Association', 'https://www.heart.org/'),
    ],
    tenders: [
      f('Cybersecurity and network modernization RFP', 'Following its 2024 ransomware incident, Ascension issued an RFP for network segmentation and medical-device security.', '2026-04-30', 'Healthcare IT News', 'https://www.healthcareitnews.com/'),
    ],
    acquisitions: [
      f('Acquisition of ambulatory surgery centers via AmSurg agreement', 'Adds 250+ surgery centers to Ascension’s ambulatory platform.', '2025-12-05', 'Modern Healthcare', 'https://www.modernhealthcare.com/'),
    ],
    construction: [
      f('New orthopedic specialty hospital in Austin', '64-bed specialty facility focused on joint replacement and spine.', '2026-08-04', 'Austin American-Statesman', 'https://www.statesman.com/'),
    ],
    partnerships: [
      f('Enterprise cloud migration partnership', 'Moving clinical and ERP workloads to a hyperscale cloud after the cybersecurity incident.', '2026-05-27', 'Fierce Healthcare', 'https://www.fiercehealthcare.com/'),
    ],
    vendors: [
      f('Consolidating onto Epic across markets', 'Remaining Cerner and MEDITECH sites scheduled through 2027.', '2026-03-18', 'Becker’s Health IT', 'https://www.beckershospitalreview.com/healthcare-information-technology/'),
    ],
    regulatory: [
      f('HHS OCR review of 2024 cybersecurity incident', 'Ongoing regulatory review of the ransomware incident affecting patient data.', '2026-01-29', 'HHS Office for Civil Rights', 'https://www.hhs.gov/ocr/'),
    ],
    named: true,
  },
  {
    account_id: 'Acc_006',
    name: 'Trinity Health',
    short: 'Trinity',
    city: 'Livonia',
    country: 'United States',
    website: 'https://www.trinity-health.org',
    hospitals: 101,
    beds: 15000,
    ambulatorySites: 126,
    workforce: 121000,
    revenue: '$23.0B',
    footprint: '27 U.S. states',
    overview:
      'Catholic health system serving diverse communities across 27 states with 101 hospitals, 126 continuing-care locations and PACE programs.',
    ehr: 'Epic (Trinity Health “Epic Together” program)',
    serviceLines: ['Senior & continuing care (PACE)', 'Cardiology', 'Oncology', 'Primary care'],
    strategy: [
      f('Population health and value-based care growth', 'Trinity Health’s strategy expands accountable-care arrangements covering 1.6 million lives.', '2026-04-02', 'Trinity Health Newsroom', 'https://www.trinity-health.org/news'),
    ],
    leadership: [
      f('New Chief Information and Digital Officer', 'Appointment consolidates IT, digital and data under a single executive.', '2026-06-09', 'Becker’s Hospital Review', 'https://www.beckershospitalreview.com/'),
    ],
    awards: [
      f('Saint Alphonsus recognized as a Top 100 hospital', 'Recognized for clinical outcomes and operational efficiency.', '2026-04-24', 'Premier', 'https://www.premierinc.com/'),
    ],
    tenders: [
      f('Virtual nursing hardware program expansion', 'Procurement for in-room cameras and displays to expand virtual nursing to 30 additional hospitals.', '2026-07-08', 'Trinity Health Supply Chain', 'https://www.trinity-health.org/'),
    ],
    acquisitions: [
      f('Integration of Mercy Health Muskegon services', 'Consolidates services in West Michigan and standardizes clinical equipment.', '2026-01-16', 'Crain’s Detroit Business', 'https://www.crainsdetroit.com/'),
    ],
    construction: [
      f('New patient tower at Trinity Health Grand Rapids', '$300M tower adding 120 private rooms and hybrid ORs.', '2026-05-06', 'MLive', 'https://www.mlive.com/'),
    ],
    partnerships: [
      f('Virtual nursing scaled across 50 hospitals', 'Partnership with a care-collaboration vendor to scale virtual nursing.', '2026-03-24', 'Fierce Healthcare', 'https://www.fiercehealthcare.com/'),
    ],
    vendors: [
      f('Epic Together program completed', 'All acute sites now on a single Epic instance.', '2026-02-14', 'Becker’s Health IT', 'https://www.beckershospitalreview.com/healthcare-information-technology/'),
    ],
    regulatory: [
      f('CMS Hospital Star Ratings improved at 18 hospitals', 'Patient-experience gains drove improvements in 2026 Star Ratings.', '2026-07-25', 'CMS Care Compare', 'https://www.medicare.gov/care-compare/'),
    ],
    named: true,
  },
  {
    account_id: 'Acc_007',
    name: 'Providence',
    short: 'Providence',
    city: 'Renton',
    country: 'United States',
    website: 'https://www.providence.org',
    hospitals: 51,
    beds: 12000,
    ambulatorySites: 1000,
    workforce: 120000,
    revenue: '$28.7B',
    footprint: 'seven western U.S. states',
    overview:
      'Not-for-profit Catholic health system with 51 hospitals and 1,000+ clinics across Alaska, California, Montana, New Mexico, Oregon, Texas and Washington.',
    ehr: 'Epic',
    serviceLines: ['Cancer (Providence Cancer Institute)', 'Neurosciences', 'Heart & vascular', 'Behavioral health'],
    strategy: [
      f('Operational turnaround and Providence Global Center', 'Cost-reduction program plus expansion of its Hyderabad global technology center.', '2026-03-03', 'Providence Newsroom', 'https://news.providence.org/'),
    ],
    leadership: [
      f('New CEO for Southern California region', 'Leadership change follows a restructuring of regional operating units.', '2026-04-17', 'Modern Healthcare', 'https://www.modernhealthcare.com/'),
    ],
    awards: [
      f('Providence St. Vincent recognized for cardiac outcomes', 'Healthgrades America’s 50 Best Hospitals for Cardiac Surgery.', '2026-03-11', 'Healthgrades', 'https://www.healthgrades.com/'),
    ],
    tenders: [
      f('Radiology AI platform procurement', 'Evaluating an enterprise AI orchestration layer for radiology across Washington and Oregon.', '2026-08-15', 'AuntMinnie', 'https://www.auntminnie.com/'),
    ],
    acquisitions: [
      f('Divestiture of home-health business to joint venture', 'Transfers home-health operations into a JV with a national home-care operator.', '2026-02-24', 'Fierce Healthcare', 'https://www.fiercehealthcare.com/'),
    ],
    construction: [
      f('Providence Alaska Medical Center expansion', 'New surgical and imaging wing adding 8 ORs.', '2026-06-12', 'Anchorage Daily News', 'https://www.adn.com/'),
    ],
    partnerships: [
      f('Generative AI partnership for clinical documentation', 'Ambient documentation rollout to 5,000 clinicians.', '2026-05-21', 'Providence Newsroom', 'https://news.providence.org/'),
    ],
    vendors: [
      f('Single Epic instance; Workday ERP', 'Enterprise ERP on Workday; supply chain modernization ongoing.', '2026-01-12', 'Becker’s Health IT', 'https://www.beckershospitalreview.com/healthcare-information-technology/'),
    ],
    regulatory: [
      f('Washington State charity-care settlement compliance', 'Ongoing compliance monitoring under the 2024 settlement.', '2026-02-08', 'Washington State Office of the Attorney General', 'https://www.atg.wa.gov/'),
    ],
    named: true,
  },
  {
    account_id: 'Acc_008',
    name: 'Intermountain Health',
    short: 'Intermountain',
    city: 'Salt Lake City',
    country: 'United States',
    website: 'https://intermountainhealthcare.org',
    hospitals: 33,
    beds: 5100,
    ambulatorySites: 385,
    workforce: 68000,
    revenue: '$16.2B',
    footprint: 'seven western U.S. states',
    overview:
      'Not-for-profit system of 33 hospitals, 385 clinics and the SelectHealth insurance plan, serving Utah, Idaho, Nevada, Colorado, Montana, Wyoming and Kansas.',
    ehr: 'Epic (migrated from Cerner in 2024–2025)',
    serviceLines: ['Primary Children’s Hospital', 'Cardiovascular', 'Oncology', 'Telehealth'],
    strategy: [
      f('Value-based care and SelectHealth integration', 'More than half of revenue now tied to value-based arrangements.', '2026-02-26', 'Intermountain Newsroom', 'https://intermountainhealthcare.org/news'),
    ],
    leadership: [
      f('New Chief Nursing Executive appointed', 'Leads a system-wide nursing workforce program and virtual nursing expansion.', '2026-03-30', 'Intermountain Newsroom', 'https://intermountainhealthcare.org/news'),
    ],
    awards: [
      f('Intermountain Medical Center ranked #1 in Utah', 'Recognized in cardiology and pulmonology.', '2026-07-29', 'U.S. News & World Report', 'https://health.usnews.com/best-hospitals'),
    ],
    tenders: [
      f('Patient monitoring refresh across Utah hospitals', 'RFP for bedside monitors and central stations in 11 Utah hospitals.', '2026-09-12', 'Intermountain Supply Chain', 'https://intermountainhealthcare.org/'),
    ],
    acquisitions: [
      f('Integration of SCL Health completed', 'Final integration milestones for the former SCL Health hospitals in Colorado and Montana.', '2025-12-15', 'Modern Healthcare', 'https://www.modernhealthcare.com/'),
    ],
    construction: [
      f('Primary Children’s Lehi campus phase 2', 'Second phase adds inpatient beds and pediatric imaging.', '2026-04-03', 'Deseret News', 'https://www.deseret.com/'),
    ],
    partnerships: [
      f('Telehealth platform expansion to rural Nevada', 'Extends tele-critical care to 12 rural hospitals.', '2026-05-14', 'Intermountain Newsroom', 'https://intermountainhealthcare.org/news'),
    ],
    vendors: [
      f('Epic go-live completed across all regions', 'Cerner-to-Epic migration finished in 2025.', '2025-11-20', 'Becker’s Health IT', 'https://www.beckershospitalreview.com/healthcare-information-technology/'),
    ],
    regulatory: [
      f('Utah certificate-of-need exemption for new tower', 'State approved a capital project without CON review.', '2026-03-05', 'Utah Department of Health and Human Services', 'https://dhhs.utah.gov/'),
    ],
    named: true,
  },
  {
    account_id: 'Acc_009',
    name: 'Atrium Health',
    short: 'Atrium',
    city: 'Charlotte',
    country: 'United States',
    website: 'https://atriumhealth.org',
    hospitals: 40,
    beds: 7900,
    ambulatorySites: 1400,
    workforce: 75000,
    revenue: '$12.4B',
    footprint: 'North Carolina, South Carolina, Georgia and Alabama',
    overview:
      'Part of Advocate Health, Atrium Health operates 40 hospitals and 1,400 care locations across the Southeast, including Wake Forest Baptist academic medicine.',
    ehr: 'Epic',
    serviceLines: ['Levine Cancer Institute', 'Sanger Heart & Vascular', 'Levine Children’s', 'Hospital at Home'],
    strategy: [
      f('Hospital at Home and virtual care leadership', 'One of the largest hospital-at-home programs in the U.S., expanding to Georgia sites.', '2026-03-09', 'Atrium Health Newsroom', 'https://atriumhealth.org/about-us/newsroom'),
    ],
    leadership: [
      f('New President for Atrium Health Wake Forest Baptist', 'Leadership change at the academic core of the Southeast region.', '2026-06-02', 'Charlotte Business Journal', 'https://www.bizjournals.com/charlotte/'),
    ],
    awards: [
      f('Levine Cancer Institute recognized for clinical trials access', 'Recognized for extending trials to community sites.', '2026-05-15', 'ASCO', 'https://www.asco.org/'),
    ],
    tenders: [
      f('Hospital at Home device and monitoring procurement', 'Procurement for wearable monitoring kits to expand Hospital at Home capacity to 300 beds.', '2026-08-26', 'Advocate Health Supply Chain', 'https://www.advocatehealth.org/'),
    ],
    acquisitions: [
      f('Affiliation with Floyd Health integrated', 'Completes integration of Floyd Health in Rome, GA.', '2026-01-09', 'Becker’s Hospital Review', 'https://www.beckershospitalreview.com/'),
    ],
    construction: [
      f('Carolinas Medical Center bed tower', '$1.5B tower adding 600 beds and new cardiac and trauma facilities.', '2026-02-27', 'Charlotte Observer', 'https://www.charlotteobserver.com/'),
    ],
    partnerships: [
      f('Medical school partnership in Charlotte innovation district', 'Wake Forest University School of Medicine Charlotte campus opens.', '2026-07-01', 'Atrium Health Newsroom', 'https://atriumhealth.org/about-us/newsroom'),
    ],
    vendors: [
      f('Epic across Advocate Health', 'Shared Epic instance with Advocate’s Midwest region under evaluation.', '2026-04-29', 'Becker’s Health IT', 'https://www.beckershospitalreview.com/healthcare-information-technology/'),
    ],
    regulatory: [
      f('Level I trauma verification renewed at CMC', 'American College of Surgeons verification renewed.', '2026-05-20', 'American College of Surgeons', 'https://www.facs.org/'),
    ],
    named: true,
  },
  {
    account_id: 'Acc_010',
    name: 'Mayo Clinic',
    short: 'Mayo',
    city: 'Rochester',
    country: 'United States',
    website: 'https://www.mayoclinic.org',
    hospitals: 22,
    beds: 3900,
    ambulatorySites: 60,
    workforce: 83000,
    revenue: '$19.8B',
    footprint: 'Minnesota, Arizona, Florida, Wisconsin, plus international sites',
    overview:
      'Nonprofit academic medical center with campuses in Rochester, Phoenix/Scottsdale and Jacksonville, plus the Mayo Clinic Health System across the Midwest.',
    ehr: 'Epic',
    serviceLines: ['Oncology', 'Cardiology', 'Neurology & neurosurgery', 'Transplant'],
    strategy: [
      f('Bold. Forward. Unbound. — $5B Rochester transformation', 'Multi-year redesign of the Rochester campus combining new clinical buildings with AI-enabled care.', '2026-01-22', 'Mayo Clinic News Network', 'https://newsnetwork.mayoclinic.org/'),
    ],
    leadership: [
      f('New Chief Digital and AI Officer named', 'Consolidates Mayo Clinic Platform and AI programs under one executive.', '2026-03-17', 'Mayo Clinic News Network', 'https://newsnetwork.mayoclinic.org/'),
    ],
    awards: [
      f('Ranked #1 hospital in the U.S. for 2026–27', 'Ranked first nationally in more specialties than any other hospital.', '2026-07-29', 'U.S. News & World Report', 'https://health.usnews.com/best-hospitals'),
    ],
    tenders: [
      f('Proton and advanced radiation-oncology equipment program', 'Equipment selection for the new Rochester integrated oncology building.', '2026-09-24', 'Mayo Clinic Supply Chain', 'https://www.mayoclinic.org/'),
    ],
    acquisitions: [
      f('Mayo Clinic Platform data partnership expansion', 'Adds three international health systems to its de-identified data network.', '2026-05-05', 'Fierce Healthcare', 'https://www.fiercehealthcare.com/'),
    ],
    construction: [
      f('Rochester “Bold. Forward. Unbound.” clinical buildings', '2.4 million sq. ft. of new clinical space with digital-first design.', '2026-01-22', 'Mayo Clinic News Network', 'https://newsnetwork.mayoclinic.org/'),
    ],
    partnerships: [
      f('AI foundation-model collaboration for radiology', 'Co-developing radiology foundation models with a major technology company.', '2026-06-30', 'Mayo Clinic News Network', 'https://newsnetwork.mayoclinic.org/'),
    ],
    vendors: [
      f('Epic plus Mayo Clinic Platform', 'Extensive home-grown AI tooling integrated with Epic.', '2026-02-12', 'Healthcare IT News', 'https://www.healthcareitnews.com/'),
    ],
    regulatory: [
      f('FDA clearance for Mayo-developed ECG AI algorithm', 'Low-ejection-fraction detection algorithm cleared via 510(k).', '2026-04-14', 'U.S. FDA', 'https://www.fda.gov/'),
    ],
    named: true,
  },
  {
    account_id: 'Acc_011',
    name: "Guy's and St Thomas' NHS Foundation Trust",
    short: "Guy's and St Thomas'",
    city: 'London',
    country: 'United Kingdom',
    website: 'https://www.guysandstthomas.nhs.uk',
    hospitals: 5,
    beds: 2200,
    ambulatorySites: 30,
    workforce: 25000,
    revenue: '£3.1B',
    footprint: 'south-east London (Lambeth and Southwark)',
    overview:
      'One of the largest NHS foundation trusts, running Guy’s, St Thomas’, Evelina London Children’s, Royal Brompton and Harefield hospitals plus community services.',
    ehr: 'Epic (Apollo programme with King’s College Hospital)',
    serviceLines: ['Cardiorespiratory (Royal Brompton & Harefield)', 'Cancer', 'Paediatrics (Evelina)', 'Renal & transplant'],
    strategy: [
      f('Integration of Royal Brompton & Harefield', 'Building a single cardiovascular and respiratory centre on the St Thomas’ campus.', '2026-02-18', 'Guy’s and St Thomas’ News', 'https://www.guysandstthomas.nhs.uk/news'),
    ],
    leadership: [
      f('New Chief Executive appointed', 'Appointment announced following the previous CEO’s move to an NHS England national role.', '2026-05-29', 'Health Service Journal', 'https://www.hsj.co.uk/'),
    ],
    awards: [
      f('Evelina London recognized for paediatric intensive care', 'HSJ Patient Safety Award for paediatric critical care.', '2026-09-17', 'Health Service Journal', 'https://www.hsj.co.uk/'),
    ],
    tenders: [
      f('Imaging managed equipment service tender', 'Find a Tender notice for a 10-year managed equipment service covering CT, MR and interventional radiology.', '2026-08-04', 'Find a Tender Service', 'https://www.find-tender.service.gov.uk/'),
    ],
    acquisitions: [
      f('Community diagnostic centre partnership', 'Joint venture to run a community diagnostic centre in Southwark.', '2026-03-06', 'NHS England', 'https://www.england.nhs.uk/'),
    ],
    construction: [
      f('New cardiorespiratory centre on St Thomas’ campus', 'Outline business case approved for the consolidated heart and lung centre.', '2026-06-23', 'Guy’s and St Thomas’ News', 'https://www.guysandstthomas.nhs.uk/news'),
    ],
    partnerships: [
      f('Genomics and AI partnership with King’s College London', 'Joint programme on genomic medicine and AI-assisted pathology.', '2026-04-09', 'King’s College London', 'https://www.kcl.ac.uk/news'),
    ],
    vendors: [
      f('Epic “Apollo” EPR live across both trusts', 'Shared Epic EPR with King’s College Hospital NHS Foundation Trust.', '2025-12-01', 'Digital Health', 'https://www.digitalhealth.net/'),
    ],
    regulatory: [
      f('CQC inspection rates trust “Good” overall', 'Outstanding ratings retained for Evelina London services.', '2026-07-10', 'Care Quality Commission', 'https://www.cqc.org.uk/'),
    ],
    named: true,
  },
  {
    account_id: 'Acc_012',
    name: 'Charité – Universitätsmedizin Berlin',
    short: 'Charité',
    city: 'Berlin',
    country: 'Germany',
    website: 'https://www.charite.de',
    hospitals: 4,
    beds: 3100,
    ambulatorySites: 17,
    workforce: 21000,
    revenue: '€2.4B',
    footprint: 'Berlin (four campuses)',
    overview:
      'One of Europe’s largest university hospitals, with four campuses in Berlin (Mitte, Virchow, Benjamin Franklin, Buch) and a joint medical faculty of FU and HU Berlin.',
    ehr: 'Dedalus ORBIS with a planned procurement of a next-generation EHR',
    serviceLines: ['Cardiology (Deutsches Herzzentrum der Charité)', 'Neurology', 'Oncology', 'Infectious diseases'],
    strategy: [
      f('Charité 2030 strategy — digital university hospital', 'Focus on digital transformation, data-driven research and campus modernization.', '2026-01-30', 'Charité Press Office', 'https://www.charite.de/service/pressemitteilungen/'),
    ],
    leadership: [
      f('New Chief Medical Officer (Vorstand Krankenversorgung)', 'Board-level appointment responsible for patient care across all campuses.', '2026-04-01', 'Charité Press Office', 'https://www.charite.de/service/pressemitteilungen/'),
    ],
    awards: [
      f('Ranked best hospital in Germany', 'Top hospital in Germany in the 2026 Newsweek World’s Best Hospitals ranking.', '2026-03-05', 'Newsweek', 'https://www.newsweek.com/rankings/worlds-best-hospitals-2026'),
    ],
    tenders: [
      f('EU tender for next-generation EHR', 'Europe-wide tender (TED) for a new clinical information system funded under KHZG.', '2026-07-17', 'TED — Tenders Electronic Daily', 'https://ted.europa.eu/'),
    ],
    acquisitions: [
      f('Deutsches Herzzentrum der Charité merger completed', 'Integration of the German Heart Center Berlin into Charité.', '2025-12-10', 'Charité Press Office', 'https://www.charite.de/service/pressemitteilungen/'),
    ],
    construction: [
      f('New heart center building on Virchow campus', '€300M+ building for the Deutsches Herzzentrum der Charité.', '2026-05-26', 'Berliner Morgenpost', 'https://www.morgenpost.de/'),
    ],
    partnerships: [
      f('Berlin Institute of Health AI collaboration', 'Joint programme on clinical AI and data infrastructure.', '2026-06-16', 'Berlin Institute of Health', 'https://www.bihealth.org/'),
    ],
    vendors: [
      f('Dedalus ORBIS with KHZG-funded upgrades', 'Hospital Future Act (KHZG) funding supports patient-portal and medication-management upgrades.', '2026-02-25', 'kma-online', 'https://www.kma-online.de/'),
    ],
    regulatory: [
      f('KHZG digital maturity assessment', 'Charité participates in the national DigitalRadar maturity assessment.', '2026-03-19', 'DigitalRadar', 'https://www.digitalradar-krankenhaus.de/'),
    ],
    named: true,
  },
];

// ---------------------------------------------------------------------------
// Generated accounts
// ---------------------------------------------------------------------------

const CITIES: [string, string][] = [
  ['Austin', 'United States'], ['Boston', 'United States'], ['Denver', 'United States'],
  ['Phoenix', 'United States'], ['Seattle', 'United States'], ['Atlanta', 'United States'],
  ['Omaha', 'United States'], ['Tampa', 'United States'], ['Toronto', 'Canada'],
  ['Portland', 'United States'], ['Nashville', 'United States'], ['Raleigh', 'United States'],
  ['Madison', 'United States'], ['Tucson', 'United States'], ['Vancouver', 'Canada'],
  ['Richmond', 'United States'], ['Cleveland', 'United States'], ['Sacramento', 'United States'],
  ['Lyon', 'France'], ['Munich', 'Germany'], ['Leeds', 'United Kingdom'], ['Utrecht', 'Netherlands'],
  ['Milan', 'Italy'], ['Vienna', 'Austria'], ['Porto', 'Portugal'], ['Gothenburg', 'Sweden'],
  ['Zurich', 'Switzerland'], ['Dublin', 'Ireland'], ['Krakow', 'Poland'], ['Antwerp', 'Belgium'],
  ['Osaka', 'Japan'], ['Melbourne', 'Australia'], ['Auckland', 'New Zealand'],
  ['Singapore', 'Singapore'], ['Busan', 'South Korea'], ['Perth', 'Australia'],
  ['Bogotá', 'Colombia'], ['Monterrey', 'Mexico'], ['Santiago', 'Chile'],
  ['Curitiba', 'Brazil'], ['Lima', 'Peru'], ['Rosario', 'Argentina'],
];
const PREFIXES = ['', "St. Luke's ", 'Mercy ', 'Memorial ', 'Unity ', 'Sacred Heart ', 'Riverside '];
const TYPES = [
  'Regional Medical Center', 'Health System', 'Community Hospital', 'University Hospital',
  "Children's Hospital", 'General Hospital', 'Heart Institute', 'Cancer Center',
  'Specialty Clinic', 'Rehabilitation Hospital', "Women's Hospital", 'Health Partners',
];

const GENERATED_COUNT = 2088;

interface GeneratedSeed {
  account_id: string;
  name: string;
  city: string;
  country: string;
  type: string;
}

const generatedSeeds: GeneratedSeed[] = Array.from(
  { length: GENERATED_COUNT },
  (_, i) => {
    const [city, country] = CITIES[i % CITIES.length];
    const type = TYPES[Math.floor(i / CITIES.length) % TYPES.length];
    const prefix =
      PREFIXES[Math.floor(i / (CITIES.length * TYPES.length)) % PREFIXES.length];
    return {
      account_id: `Acc_${String(13 + i).padStart(4, '0')}`,
      name: `${prefix}${city} ${type}`,
      city,
      country,
      type,
    };
  }
);

const PEOPLE = [
  'Dr. Maria Alvarez', 'James Whitfield', 'Dr. Priya Raman', 'Thomas Becker',
  'Laura Chen', 'Dr. Samuel Okafor', 'Elena Rossi', 'Michael Durand',
  'Dr. Hannah Lindqvist', 'Carlos Mendoza', "Sarah O'Neill", 'Dr. Kenji Watanabe',
];
const ROLES = [
  'Chief Executive Officer', 'Chief Medical Officer', 'Chief Information Officer',
  'Chief Nursing Officer', 'Chief Financial Officer', 'Chief Operating Officer',
];
const EHRS = ['Epic', 'Oracle Health (Cerner)', 'MEDITECH Expanse', 'Dedalus ORBIS', 'Altera Sunrise'];
const SERVICE_LINES = [
  'Cardiology', 'Oncology', 'Orthopedics', 'Neurosciences', 'Women’s health',
  'Pediatrics', 'Emergency & trauma', 'Imaging & diagnostics', 'Behavioral health',
];
const PROJECTS = [
  'a new outpatient imaging center', 'a 120-bed patient tower', 'a hybrid operating-room suite',
  'an emergency department expansion', 'a cardiac catheterization lab upgrade',
  'a new ambulatory surgery center',
];
const TENDERS = [
  'patient monitoring replacement', 'CT and MR fleet refresh', 'ultrasound standardization',
  'enterprise imaging (PACS/VNA) replacement', 'cardiology information system', 'virtual nursing hardware',
];
const PARTNERS = [
  'remote patient monitoring', 'AI-assisted radiology triage', 'ambient clinical documentation',
  'tele-ICU coverage', 'cloud data platform',
];

function dateDaysAgo(days: number): string {
  // Fixed reference point so generated content doesn't drift between reloads
  // of the same day, but stays recent relative to the prototype's "today".
  const ref = Date.UTC(2026, 10, 20);
  return new Date(ref - days * 86_400_000).toISOString().slice(0, 10);
}

function generatedProfile(seed: GeneratedSeed): AccountProfile {
  const id = seed.account_id;
  const s = (k: string) => `${id}:${k}`;
  const hospitals = seed.type === 'Health System' || seed.type === 'Health Partners'
    ? intBetween(4, 18, s('hosp'))
    : 1;
  const beds = hospitals === 1 ? intBetween(80, 650, s('beds')) : hospitals * intBetween(140, 320, s('beds'));
  const workforce = Math.round((beds * intBetween(9, 15, s('wf'))) / 10) * 10;
  const domain = seed.name.toLowerCase().replace(/[^a-z]+/g, '');
  const site = `https://www.${domain}.example.org`;
  const person = pick(PEOPLE, s('person'));
  const role = pick(ROLES, s('role'));
  const project = pick(PROJECTS, s('project'));
  const tender = pick(TENDERS, s('tender'));
  const partner = pick(PARTNERS, s('partner'));
  const ehr = pick(EHRS, s('ehr'));
  const lines = [0, 1, 2].map((k) => SERVICE_LINES[(hash(s('sl')) + k * 3) % SERVICE_LINES.length]);
  const d = (k: string, max = 300) => dateDaysAgo(intBetween(5, max, s(k)));
  const news = `${site}/news`;
  const local = `${seed.city} Business Journal`;
  return {
    account_id: id,
    name: seed.name,
    short: seed.name,
    city: seed.city,
    country: seed.country,
    website: site,
    hospitals,
    beds,
    ambulatorySites: intBetween(3, 60, s('amb')),
    workforce,
    revenue: `$${(beds * 0.0021 + 0.1).toFixed(1)}B`,
    footprint: `the ${seed.city} metropolitan area`,
    overview: `${seed.name} is a ${hospitals > 1 ? `${hospitals}-hospital health system` : seed.type.toLowerCase()} serving the ${seed.city} region with ${beds.toLocaleString('en-US')} licensed beds.`,
    ehr,
    serviceLines: lines,
    strategy: [
      f(`Growth plan focused on ${lines[0].toLowerCase()} and ambulatory access`, `${seed.name}'s strategic plan prioritizes ${lines[0].toLowerCase()} growth and shifting procedures to outpatient settings.`, d('strat'), `${seed.name} Newsroom`, news),
    ],
    leadership: [
      f(`${person} appointed ${role}`, `The appointment follows a leadership transition and may reset purchasing priorities for ${role === 'Chief Information Officer' ? 'IT and digital programs' : 'clinical operations'}.`, d('lead', 200), `${seed.name} Newsroom`, news),
    ],
    awards: [
      f(`${seed.name} recognized for patient safety`, 'Received an “A” Hospital Safety Grade in the latest Leapfrog release.', d('award'), 'The Leapfrog Group', 'https://www.hospitalsafetygrade.org/'),
    ],
    tenders: [
      f(`Tender issued for ${tender}`, `${seed.name} published a request for proposals covering ${tender} across its facilities.`, d('tender', 150), local, `${site}/procurement`),
    ],
    acquisitions: hash(s('acq')) % 3 === 0
      ? [f(`${seed.name} affiliates with a regional physician group`, 'The affiliation adds outpatient clinics and specialist capacity to the network.', d('acq'), local, news)]
      : [],
    construction: [
      f(`Plans for ${project}`, `${seed.name} announced ${project}, with construction expected to begin within 12 months.`, d('build'), local, news),
    ],
    partnerships: [
      f(`New ${partner} partnership`, `${seed.name} signed a multi-year agreement to deploy ${partner}.`, d('partner'), `${seed.name} Newsroom`, news),
    ],
    vendors: [
      f(`Runs ${ehr} as its EHR`, `Clinical systems are anchored on ${ehr}; imaging runs on a mixed-vendor fleet.`, d('vendor'), 'KLAS Research', 'https://klasresearch.com/'),
    ],
    regulatory: [
      f('Accreditation maintained', `${seed.name} maintained full accreditation at its most recent survey.`, d('reg'), 'Accreditation body', 'https://www.jointcommission.org/'),
    ],
    named: false,
  };
}

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

function toSummary(p: { account_id: string; name: string; city: string; country: string; website: string | null }, named: boolean): ClientSummary {
  return {
    account_id: p.account_id,
    hospital_name: p.name,
    location: { city: p.city, country: p.country },
    website: named ? p.website : null,
    has_logo: false,
  };
}

/** Every account, in server order (account_id ascending). */
export const ACCOUNTS: ClientSummary[] = [
  ...NAMED.map((p) => toSummary(p, true)),
  ...generatedSeeds.map((s) => toSummary({ ...s, website: null }, false)),
];

const accountIndex = new Map(ACCOUNTS.map((a, i) => [a.account_id, i]));
const namedById = new Map(NAMED.map((p) => [p.account_id, p]));
const generatedById = new Map(generatedSeeds.map((s) => [s.account_id, s]));
const profileCache = new Map<string, AccountProfile>();

export const NAMED_ACCOUNT_IDS = NAMED.map((p) => p.account_id);

export function findAccount(accountId: string): ClientSummary | undefined {
  const i = accountIndex.get(accountId);
  return i === undefined ? undefined : ACCOUNTS[i];
}

/** Position in ACCOUNTS (stable), or -1. */
export function indexOfAccount(accountId: string): number {
  return accountIndex.get(accountId) ?? -1;
}

// ---------------------------------------------------------------------------
// Custom ("additional") accounts — user-added accounts outside the CRM sync
// (research-api /additional-accounts). Registered into ACCOUNTS so every
// existing handler (account page, research, contacts, chat, documents) works
// for them; whether one is *visible* is decided by ./accountScope.ts.
// ---------------------------------------------------------------------------

const customIds = new Set<string>();

export function isCustomAccount(accountId: string): boolean {
  return customIds.has(accountId);
}

/** Adds a custom account (profile generated like the synthetic accounts). */
export function registerCustomAccount(input: {
  account_id: string;
  name: string;
  city: string | null;
  country: string | null;
  website: string | null;
}): ClientSummary {
  const summary: ClientSummary = {
    account_id: input.account_id,
    hospital_name: input.name,
    location: { city: input.city ?? '', country: input.country ?? '' },
    website: input.website,
    has_logo: false,
  };
  customIds.add(input.account_id);
  accountIndex.set(input.account_id, ACCOUNTS.length);
  ACCOUNTS.push(summary);
  generatedById.set(input.account_id, {
    account_id: input.account_id,
    name: input.name,
    city: input.city ?? '',
    country: input.country ?? '',
    type: 'Health System',
  });
  return summary;
}

/** Changes a custom account's details in place. */
export function updateCustomAccount(
  accountId: string,
  fields: { name?: string; city?: string | null; country?: string | null; website?: string | null }
): void {
  const summary = findAccount(accountId);
  if (!summary || !customIds.has(accountId)) return;
  if (fields.name !== undefined) summary.hospital_name = fields.name;
  if (fields.city !== undefined) summary.location = { ...summary.location, city: fields.city ?? '' };
  if (fields.country !== undefined) summary.location = { ...summary.location, country: fields.country ?? '' };
  if (fields.website !== undefined) summary.website = fields.website;
  const seed = generatedById.get(accountId);
  if (seed) {
    seed.name = summary.hospital_name;
    seed.city = fields.city !== undefined ? (fields.city ?? '') : seed.city;
    seed.country = fields.country !== undefined ? (fields.country ?? '') : seed.country;
  }
  profileCache.delete(accountId);
}

/** Removes a custom account everywhere (ACCOUNTS keeps its order). */
export function unregisterCustomAccount(accountId: string): void {
  const i = accountIndex.get(accountId);
  if (i === undefined || !customIds.has(accountId)) return;
  ACCOUNTS.splice(i, 1);
  accountIndex.clear();
  ACCOUNTS.forEach((a, index) => accountIndex.set(a.account_id, index));
  customIds.delete(accountId);
  generatedById.delete(accountId);
  profileCache.delete(accountId);
}

export function profileFor(accountId: string): AccountProfile | undefined {
  const named = namedById.get(accountId);
  if (named) return named;
  const cached = profileCache.get(accountId);
  if (cached) return cached;
  const seed = generatedById.get(accountId);
  if (!seed) return undefined;
  const profile = generatedProfile(seed);
  profileCache.set(accountId, profile);
  return profile;
}
