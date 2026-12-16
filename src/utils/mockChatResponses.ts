import type { ChatResponse } from '~/api/client';

interface MockResponse {
  keywords: string[];
  response: ChatResponse;
}

const mockResponses: MockResponse[] = [
  {
    keywords: ['hospital', 'bed', 'ambulance', 'facility', 'facilities'],
    response: {
      answer:
        "As of December 31, 2025, HCA Healthcare operates 190 hospitals, of which 179 are general acute care hospitals with a total of 50,436 licensed beds. Additionally, HCA Healthcare has approximately 2,500 ambulatory sites of care, which include surgery centers, freestanding emergency rooms, urgent care centers, and physician clinics. This information highlights the scale of HCA's integrated healthcare network. \n\n[1][2]",
      sources: [
        {
          index: 1,
          title:
            'Hospitals, ambulatory sites, and bed count disclosed for year-end 2025 (SEC 10-K)',
          citations: [
            {
              url: 'https://www.sec.gov/Archives/edgar/data/860730/000119312526044769/hca-20251231.htm',
              date: '2026-02-10',
              source:
                'U.S. Securities and Exchange Commission (SEC) - HCA Healthcare, Inc. Form 10-K for fiscal year ended 2025-12-31',
            },
          ],
          research_group: 'organizational_profile',
          sub_requirement: 'organizational_footprint',
          recency: 'within_24_months',
        },
        {
          index: 2,
          title:
            'Ambulatory sites of care scale (approximately 2,500) and geographic coverage (19 states + U.K.)',
          citations: [
            {
              url: 'https://investor.hcahealthcare.com/financials/quarterly-results/default.aspx',
              date: 'Not found',
              source:
                'HCA Healthcare Investor Relations - Quarterly Results (footprint statement as of December 31, 2025)',
            },
            {
              url: 'https://www.sec.gov/Archives/edgar/data/860730/000119312526023323/hca-ex99_1.htm',
              date: '2026-02-10',
              source:
                'U.S. Securities and Exchange Commission (SEC) - EX-99.1 (earnings release exhibit) noting footprint as of December 31, 2025',
            },
          ],
          research_group: 'organizational_profile',
          sub_requirement: 'organizational_footprint',
          recency: 'within_24_months',
        },
      ],
    },
  },
  {
    keywords: ['2025', 'happened', 'event', 'year'],
    response: {
      answer:
        "In 2025, HCA Healthcare made significant strides in various areas of operation and recognition. The organization reported delivering approximately 47 million patient encounters across its network, comprising 190 hospitals and 2,500 outpatient facilities. This growth was supported by increased capital investments aimed at enhancing access, expanding capacity, and advancing clinical technology offerings, signaling a strategic focus on outpatient network growth and workforce development.\n\nHealthgrades recognized 100 HCA Healthcare hospitals with the 2025 Patient Safety Excellence Award, demonstrating the organization's commitment to safety performance as a strategic priority. Additionally, HCA's year-end financial disclosures indicated it operated 190 hospitals with 50,436 licensed beds, including behavioral and rehabilitation facilities, showcasing the scale of its inpatient footprint.\n\nIn terms of patient volume, HCA reported 2,297,065 admissions for the fiscal year, reinforcing its high-volume operational activity. The company employed around 320,000 colleagues, emphasizing its large workforce capacity for managing organizational changes and initiatives.\n\nFurthermore, 33 HCA Healthcare hospitals were recognized on Premier's 2025 100 Top Hospitals list, affirming the company's focus on clinical outcomes, operational efficiency, and community impact. This recognition, along with the Healthgrades award, highlights the strategic objectives HCA aligns with its operational and growth priorities. \n\nOverall, HCA Healthcare's activities in 2025 reflect a robust approach to network expansion, workforce investment, and commitment to patient safety and quality of care. [1][2][3][6][5][10]",
      sources: [
        {
          index: 1,
          title:
            'Impact Report messaging (2025 performance year): scaling outpatient footprint, increasing capital investment, expanding capacity, and advancing clinical technology offerings',
          citations: [
            {
              url: 'https://www.hcahealthcareimpact.com/',
              date: '2026-01-01',
              source:
                'HCA Healthcare Impact Report (Annual Impact Report site)',
            },
          ],
          research_group: 'growth_and_corporate_events',
          sub_requirement: 'strategy_transformation_themes',
          recency: 'within_24_months',
        },
        {
          index: 2,
          title:
            'Healthgrades recognized 100 HCA Healthcare hospitals as 2025 Patient Safety Excellence Award recipients (top 10% of hospitals)',
          citations: [
            {
              url: 'https://www.hcahealthcareimpact.com/our-network/awards-and-recognition/',
              date: '2026-04-10',
              source:
                'HCA Healthcare Impact Report (Awards and recognition page)',
            },
          ],
          research_group: 'news_signals_and_procurement_watch',
          sub_requirement: 'awards_recognitions',
          recency: 'within_24_months',
        },
        {
          index: 3,
          title:
            'Hospitals, ambulatory sites, and bed count disclosed for year-end 2025 (SEC 10-K)',
          citations: [
            {
              url: 'https://www.sec.gov/Archives/edgar/data/860730/000119312526044769/hca-20251231.htm',
              date: '2026-02-10',
              source:
                'U.S. Securities and Exchange Commission (SEC) - HCA Healthcare, Inc. Form 10-K for fiscal year ended 2025-12-31',
            },
          ],
          research_group: 'organizational_profile',
          sub_requirement: 'organizational_footprint',
          recency: 'within_24_months',
        },
        {
          index: 5,
          title:
            'Workforce size disclosure (approximately 320,000 colleagues) tied to 2025 impact reporting',
          citations: [
            {
              url: 'https://www.hcahealthcareimpact.com/',
              date: 'Not found',
              source:
                'HCA Healthcare Impact Report (homepage statement regarding colleagues)',
            },
          ],
          research_group: 'organizational_profile',
          sub_requirement: 'organizational_footprint',
          recency: 'within_24_months',
        },
        {
          index: 6,
          title:
            'Patient volume indicators: admissions and annual patient encounters',
          citations: [
            {
              url: 'https://www.stocktitan.net/sec-filings/HCA/10-k-hca-healthcare-inc-files-annual-report-6f405829484f.html',
              date: '2026-02-10',
              source:
                'Stock Titan - summary coverage of HCA Healthcare, Inc. annual report filing (includes admissions figure reported for year-end 2025)',
            },
            {
              url: 'https://www.hcahealthcare.com/about/media-resources',
              date: 'Not found',
              source:
                'HCA Healthcare - Media resources (learning health system and annual patient encounters statement)',
            },
            {
              url: 'https://hcahealthcaretoday.com/2026/04/10/hca-healthcare-releases-2026-impact-report/',
              date: '2026-04-10',
              source:
                'HCA Healthcare Today - HCA Healthcare releases 2026 Impact Report (describing 2025 activity and patient encounters)',
            },
            {
              url: 'https://www.hcahealthcareimpact.com/',
              date: 'Not found',
              source:
                'HCA Healthcare Impact Report site (work and accomplishments in 2025; colleague count and context)',
            },
          ],
          research_group: 'organizational_profile',
          sub_requirement: 'organizational_footprint',
          recency: 'within_24_months',
        },
        {
          index: 10,
          title:
            'Premier recognized 33 HCA Healthcare hospitals on its 2025 100 Top Hospitals list and recognized multiple HCA divisions among Top 15 Health Systems',
          citations: [
            {
              url: 'https://www.hcahealthcareimpact.com/our-network/awards-and-recognition/',
              date: '2026-04-10',
              source:
                'HCA Healthcare Impact Report (Awards and recognition page)',
            },
          ],
          research_group: 'news_signals_and_procurement_watch',
          sub_requirement: 'awards_recognitions',
          recency: 'within_24_months',
        },
      ],
    },
  },
  {
    keywords: [
      'workforce',
      'employee',
      'colleague',
      'staff',
      'patient',
      'encounter',
    ],
    response: {
      answer:
        "The workforce size of HCA Healthcare is approximately 320,000 colleagues. In terms of patient volume, HCA reports delivering about 47 million annual patient encounters through its network, which includes 190 hospitals and approximately 2,500 outpatient facilities. These metrics indicate both a large workforce capable of supporting extensive patient care and a high patient throughput across HCA's facilities. \n\n[2][5]",
      sources: [
        {
          index: 2,
          title:
            'Workforce size disclosure (approximately 320,000 colleagues) tied to 2025 impact reporting',
          citations: [
            {
              url: 'https://www.hcahealthcareimpact.com/',
              date: 'Not found',
              source:
                'HCA Healthcare Impact Report (homepage statement regarding colleagues)',
            },
          ],
          research_group: 'organizational_profile',
          sub_requirement: 'organizational_footprint',
          recency: 'within_24_months',
        },
        {
          index: 5,
          title:
            'Impact Report messaging (2025 performance year): scaling outpatient footprint, increasing capital investment, expanding capacity, and advancing clinical technology offerings',
          citations: [
            {
              url: 'https://www.hcahealthcareimpact.com/',
              date: '2026-01-01',
              source:
                'HCA Healthcare Impact Report (Annual Impact Report site)',
            },
          ],
          research_group: 'growth_and_corporate_events',
          sub_requirement: 'strategy_transformation_themes',
          recency: 'within_24_months',
        },
      ],
    },
  },
  {
    keywords: ['growth', 'expand', 'expansion', 'area', 'event'],
    response: {
      answer:
        "The recent growth events for HCA Healthcare involve significant expansion of its outpatient facilities and an overall increase in its network footprint. In 2025, HCA Healthcare highlighted the scaling of its outpatient services, with approximately 2,500 outpatient facilities across 19 states in the U.S. and the U.K., contributing to about 47 million patient encounters. This extensive network supports their focus on enhancing access to care and advancing clinical technology offerings. Further, the organization is continuing on a path of network expansion and workforce development, with strategic investments aimed at strengthening clinical capabilities. \n\nAdditionally, HCA Healthcare's operational metrics indicate robust patient volume, with over 2.29 million admissions reported for the fiscal year ending in 2025. This reinforces the growing demand for healthcare services across its comprehensive network of hospitals and outpatient sites. Furthermore, the company continues to invest in its workforce and clinical innovation, indicating a commitment to ongoing growth in its operations and service delivery capabilities.\n\nOverall, HCA Healthcare's growth is concentrated on expanding its outpatient services and improving its internal capacities to handle increased patient volumes and operational demands. [1][2][3][4][9][10]",
      sources: [
        {
          index: 1,
          title:
            'Impact Report messaging (2025 performance year): scaling outpatient footprint, increasing capital investment, expanding capacity, and advancing clinical technology offerings',
          citations: [
            {
              url: 'https://www.hcahealthcareimpact.com/',
              date: '2026-01-01',
              source:
                'HCA Healthcare Impact Report (Annual Impact Report site)',
            },
          ],
          research_group: 'growth_and_corporate_events',
          sub_requirement: 'strategy_transformation_themes',
          recency: 'within_24_months',
        },
        {
          index: 2,
          title:
            'Enterprise strategy emphasis: network expansion, workforce development, and advancing clinical capabilities (as reiterated in 2026 guidance communications)',
          citations: [
            {
              url: 'https://investor.hcahealthcare.com/news/news-details/2026/HCA-Healthcare-Reports-Fourth-Quarter-2025-Results-and-Provides-2026-Guidance/default.aspx',
              date: '2026-01-27',
              source:
                'HCA Healthcare Investor Relations (Business Wire-hosted release)',
            },
          ],
          research_group: 'growth_and_corporate_events',
          sub_requirement: 'strategy_transformation_themes',
          recency: 'within_24_months',
        },
        {
          index: 3,
          title:
            'Patient volume indicators: admissions and annual patient encounters',
          citations: [
            {
              url: 'https://www.stocktitan.net/sec-filings/HCA/10-k-hca-healthcare-inc-files-annual-report-6f405829484f.html',
              date: '2026-02-10',
              source:
                'Stock Titan - summary coverage of HCA Healthcare, Inc. annual report filing (includes admissions figure reported for year-end 2025)',
            },
            {
              url: 'https://www.hcahealthcare.com/about/media-resources',
              date: 'Not found',
              source:
                'HCA Healthcare - Media resources (learning health system and annual patient encounters statement)',
            },
            {
              url: 'https://hcahealthcaretoday.com/2026/04/10/hca-healthcare-releases-2026-impact-report/',
              date: '2026-04-10',
              source:
                'HCA Healthcare Today - HCA Healthcare releases 2026 Impact Report (describing 2025 activity and patient encounters)',
            },
            {
              url: 'https://www.hcahealthcareimpact.com/',
              date: 'Not found',
              source:
                'HCA Healthcare Impact Report site (work and accomplishments in 2025; colleague count and context)',
            },
          ],
          research_group: 'organizational_profile',
          sub_requirement: 'organizational_footprint',
          recency: 'within_24_months',
        },
        {
          index: 4,
          title:
            'Ambulatory sites of care scale (approximately 2,500) and geographic coverage (19 states + U.K.)',
          citations: [
            {
              url: 'https://investor.hcahealthcare.com/financials/quarterly-results/default.aspx',
              date: 'Not found',
              source:
                'HCA Healthcare Investor Relations - Quarterly Results (footprint statement as of December 31, 2025)',
            },
            {
              url: 'https://www.sec.gov/Archives/edgar/data/860730/000119312526023323/hca-ex99_1.htm',
              date: '2026-02-10',
              source:
                'U.S. Securities and Exchange Commission (SEC) - EX-99.1 (earnings release exhibit) noting footprint as of December 31, 2025',
            },
          ],
          research_group: 'organizational_profile',
          sub_requirement: 'organizational_footprint',
          recency: 'within_24_months',
        },
        {
          index: 9,
          title:
            'Workforce size disclosure (approximately 320,000 colleagues) tied to 2025 impact reporting',
          citations: [
            {
              url: 'https://www.hcahealthcareimpact.com/',
              date: 'Not found',
              source:
                'HCA Healthcare Impact Report (homepage statement regarding colleagues)',
            },
          ],
          research_group: 'organizational_profile',
          sub_requirement: 'organizational_footprint',
          recency: 'within_24_months',
        },
        {
          index: 10,
          title:
            'HCA Healthcare corporate profile and core service focus (integrated hospital + ambulatory network across the U.S. and U.K.)',
          citations: [
            {
              url: 'https://investor.hcahealthcare.com/corporate-profile/default.aspx',
              date: 'Not found',
              source: 'HCA Healthcare Investor Relations - Corporate Profile',
            },
            {
              url: 'https://www.hcahealthcare.com/about/media-resources',
              date: 'Not found',
              source: 'HCA Healthcare - Media resources',
            },
          ],
          research_group: 'organizational_profile',
          sub_requirement: 'hospital_overview',
          recency: 'within_24_months',
        },
      ],
    },
  },
];

const defaultResponse: ChatResponse = {
  answer:
    'I can help you research information about this account. Try asking about:\n\n- Hospital count and bed capacity\n- Workforce size and patient volume\n- Recent growth events and expansion areas\n- Key financial metrics\n\nWhat would you like to know?',
  sources: [],
};

export function getMockChatResponse(query: string): ChatResponse {
  const lowerQuery = query.toLowerCase();

  for (const mock of mockResponses) {
    if (mock.keywords.some((keyword) => lowerQuery.includes(keyword))) {
      return mock.response;
    }
  }

  return defaultResponse;
}
