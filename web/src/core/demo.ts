import { queueFor } from './automail'
import { dayOf } from './events'
import { emptyLead, tempOf, type Lead } from './lead'
import { DEFAULT_LEAD_TYPES, Profile, type Criterion } from './profile'
import type { ScanInput } from './pipeline'
import { RowStore, type Row } from './store'

/** Demo mode: everything in memory with made-up people and companies. Nothing leaves the browser. */

const criteria: Criterion[] = [
  { key: 'need', label: 'Data platform need', max: 35, guide: '30-35 runs analytics or ML at scale; 20-29 growing data team; 10-19 some reporting; 0-9 none.' },
  { key: 'buying_power', label: 'Buying power', max: 20, guide: '18-20 founder or C-level; 13-17 head or director; 8-12 manager; 3-7 junior; 8 if unknown.' },
  { key: 'size_stage', label: 'Company size', max: 15, guide: '13-15 enterprise; 9-12 growth; 5-8 small; 0-4 solo; 6 if unknown.' },
  { key: 'partner', label: 'Partner potential', max: 15, guide: '13-15 consultancy or reseller; 7-12 integrator; 0-6 none.' },
  { key: 'region', label: 'Region', max: 10, guide: '10 UAE; 8 GCC or India; 2 elsewhere; 6 unknown.' },
  { key: 'strategic', label: 'Strategic fit', max: 5, guide: '5 strong; 2-3 some; 0 none.' },
]

const EVENT = 'Data Summit, Dubai'
const DAY = 86_400_000

const BASE = Profile.parse({
  company: 'Fernhill Analytics',
  website: 'fernhill.example',
  offer: 'A managed data platform that turns messy operational data into dashboards and forecasts in weeks, not quarters.',
  idealCustomer: 'Mid-size and enterprise companies with growing data teams: logistics, retail chains, telecom, fintech.',
  events: [{ name: EVENT, start: dayOf(Date.now() - DAY), end: dayOf(Date.now() + DAY) }],
  leadTypes: DEFAULT_LEAD_TYPES,
  criteria,
  regions: [
    { label: 'UAE', points: 10, places: ['UAE', 'Dubai', 'Abu Dhabi', 'Sharjah', '+971'] },
    { label: 'GCC and India', points: 8, places: ['Saudi Arabia', 'Riyadh', 'Qatar', 'Doha', 'India', '+966', '+974', '+91'] },
  ],
})

export const DEMO_PROFILE: Profile = { ...BASE, mail: { ...BASE.mail, auto: { ...BASE.mail.auto, on: true } } }

const min = 60_000
function sample(over: Partial<Lead>, scores: Record<string, number>, ago: number): Lead {
  const fit = Object.values(scores).reduce((a, b) => a + b, 0)
  return emptyLead({ ...over, event: EVENT, scores, fit, temp: tempOf(fit), createdAt: Date.now() - ago * min, by: 'You', confidence: 'high' })
}

const SAMPLES: Lead[] = [
  sample({ name: 'Mira Haddad', job_title: 'Chief Technology Officer', company: 'Saltline Logistics', phone: '+971 50 418 2290', email: 'mira@saltline.example',
    website: 'saltline.example', city_country: 'Dubai, UAE', industry: 'Logistics', company_size: '500-1000', lead_type: 'Customer',
    works_on: 'Runs freight forwarding across the GCC with a 12-person data team building delivery-time forecasts.',
    why: 'CTO at a large logistics firm already forecasting with data; core region.', pitch: 'Cut their forecast pipeline build time with managed models.\nNext: Book a demo next week',
    reasoning: 'need: active forecasting work; power: CTO; size: 500-1000; partner: none; region: Dubai; strategic: logistics focus.', source: 'card' },
  { need: 33, buying_power: 20, size_stage: 13, partner: 3, region: 10, strategic: 4 }, 14),
  sample({ name: 'Rohan Mehta', job_title: 'Head of Data Engineering', company: 'Cobaltware', phone: '+91 98201 55410', email: 'rohan.m@cobaltware.example',
    city_country: 'Bengaluru, India', industry: 'Fintech', company_size: '200-500', lead_type: 'Customer',
    works_on: 'Payments platform processing card transactions for regional banks; building a fraud analytics stack.',
    why: 'Data lead at a fintech with a live analytics project.', pitch: 'Offer a fraud-dashboard pilot on their transaction data.\nNext: Send case study',
    reasoning: 'need: fraud analytics; power: head; size: 200-500; region: India.', source: 'badge' },
  { need: 28, buying_power: 15, size_stage: 10, partner: 2, region: 8, strategic: 3 }, 41),
  sample({ name: 'Yusuf Rahman', job_title: 'Partner', company: 'Northgate Consulting', phone: '+966 55 902 1187', email: 'yusuf@northgate.example',
    city_country: 'Riyadh, Saudi Arabia', industry: 'IT consulting', company_size: '50-200', lead_type: 'Partner',
    works_on: 'Implements ERP and BI projects for government entities in Saudi Arabia.',
    why: 'Consultancy that could resell the platform to public-sector clients.', pitch: 'Propose a reseller pilot for one government client.\nNext: Share partner terms',
    source: 'card' },
  { need: 14, buying_power: 18, size_stage: 8, partner: 14, region: 8, strategic: 3 }, 66),
  sample({ name: 'Lena Fischer', job_title: 'Event Marketing Manager', company: 'Brightpetal Events', email: 'lena@brightpetal.example',
    city_country: 'Berlin, Germany', industry: 'Events', company_size: '10-50', lead_type: 'Not relevant',
    works_on: 'Plans corporate events and exhibition stands.', why: 'Event agency with no data platform need.', pitch: '', source: 'card' },
  { need: 2, buying_power: 6, size_stage: 4, partner: 3, region: 2, strategic: 0 }, 95),
  emptyLead({ event: EVENT, name: 'Arjun Pillai', company: 'Tidewater Retail', job_title: 'IT Manager', city_country: 'Sharjah, UAE', temp: 'Unscored',
    why: 'Score not available yet. Open the lead and tap Re-score.', createdAt: Date.now() - 120 * min, by: 'You', source: 'card' }),
  emptyLead({ event: EVENT, temp: 'Needs review', why: 'No contact details found in this photo. Open the photo and type the details.', createdAt: Date.now() - 150 * min, by: 'You', source: 'sign' }),
]

// One follow-up email still waiting to go, so the demo shows what automatic emails look like. The demo never sends it.
SAMPLES[1].auto_mail = queueFor(SAMPLES[1], DEMO_PROFILE, '')

export class DemoStore extends RowStore {
  private leads: Lead[] = SAMPLES.map((l) => ({ ...l }))
  readonly url = ''
  constructor() { super(); this.profile = DEMO_PROFILE }
  async open() {}
  async saveProfile(p: Profile) { this.profile = p }
  async readProfile() { return this.profile }
  async savePhoto(_id: string, blob: Blob) { return URL.createObjectURL(blob) }
  protected async rows() { return this.leads.map((lead, row) => ({ row, lead })) }
  protected async append(leads: Lead[]) { this.leads.push(...leads) }
  protected async write({ row }: Row, l: Lead) { this.leads[row] = l }
  protected async remove({ row }: Row) { this.leads.splice(row, 1) }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const CARDS = [
  { name: 'Hana Kobayashi', job_title: 'VP Operations', company: 'Meridian Freight', phone: '+971 4 553 9012', email: 'hana@meridianfreight.example', city_country: 'Dubai, UAE',
    industry: 'Logistics', company_size: '1000+', works_on: 'Container shipping and warehousing with a new data office.', lead_type: 'Customer',
    scores: { need: 30, buying_power: 18, size_stage: 14, partner: 2, region: 10, strategic: 4 }, why: 'VP at a large logistics group starting a data office.', pitch: 'Position the platform as the data office foundation.\nNext: Intro call with their CDO' },
  { name: 'Diego Alvarez', job_title: 'Solutions Architect', company: 'Pinecrest Systems', phone: '+34 611 200 418', email: 'diego@pinecrest.example', city_country: 'Madrid, Spain',
    industry: 'IT services', company_size: '50-200', works_on: 'Builds custom data pipelines for retail clients.', lead_type: 'Partner',
    scores: { need: 16, buying_power: 10, size_stage: 8, partner: 12, region: 2, strategic: 3 }, why: 'Integrator with retail data work; outside target region.', pitch: 'Explore an implementation partnership.\nNext: Send partner deck' },
]
let turn = 0

/** Pretend to read and score a photo. */
export async function demoScan(input: ScanInput, onScoring: () => void): Promise<Lead[]> {
  await wait(1400)
  onScoring()
  await wait(1100)
  const c = CARDS[turn++ % CARDS.length]
  const fit = Object.values(c.scores).reduce((a, b) => a + b, 0)
  return [emptyLead({ ...c, id: input.id, by: input.by, source: input.source, photo: input.photo, fit, temp: tempOf(fit), createdAt: Date.now(), confidence: 'high', reasoning: '' })]
}
