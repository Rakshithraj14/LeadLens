import { z } from 'zod'

/** One scoring criterion. `guide` holds the bands the model scores against. */
export const Criterion = z.object({
  key: z.string().regex(/^[a-z0-9_]+$/),
  label: z.string().min(1),
  max: z.number().int().min(1).max(100),
  guide: z.string().min(1),
})
export type Criterion = z.infer<typeof Criterion>

/** A target region, matched by rule. `places` are country/city names or phone codes like "+971". */
export const Region = z.object({
  label: z.string().min(1),
  points: z.number().int().min(0),
  places: z.array(z.string().min(1)).min(1),
})
export type Region = z.infer<typeof Region>

export const Profile = z
  .object({
    company: z.string().min(1),
    website: z.string().default(''),
    offer: z.string().min(1), // what the company sells or does
    idealCustomer: z.string().min(1),
    event: z.string().default(''), // optional: where leads are being met, e.g. "GITEX 2026, Dubai"
    leadTypes: z.array(z.string().min(1)).min(1),
    criteria: z.array(Criterion).min(1),
    regions: z.array(Region).default([]),
    elsewherePoints: z.number().int().min(0).default(2),
  })
  .refine((p) => p.criteria.reduce((s, c) => s + c.max, 0) === 100, { message: 'Criteria weights must add up to 100' })
  .refine((p) => new Set(p.criteria.map((c) => c.key)).size === p.criteria.length, { message: 'Criterion keys must be unique' })
export type Profile = z.infer<typeof Profile>

export const NOT_RELEVANT = 'Not relevant'

/** Generic criteria a new user starts from; onboarding can rewrite them for the user's business. */
export const DEFAULT_CRITERIA: Criterion[] = [
  { key: 'need', label: 'Need for what we sell', max: 35, guide: '30-35 clearly needs our offer now; 20-29 strong likely need; 10-19 some possible need; 0-9 no real need.' },
  { key: 'buying_power', label: 'Buying power', max: 20, guide: '18-20 founder, owner, C-level, VP; 13-17 head or director; 8-12 manager, lead, senior specialist; 3-7 junior, student, unrelated role; 8 if the role is unknown.' },
  { key: 'size_stage', label: 'Company size and stage', max: 15, guide: '13-15 large enterprise, government, unicorn; 9-12 growth company (50-1000 staff); 5-8 small company or funded startup; 0-4 solo or very early; 6 if unknown.' },
  { key: 'partner', label: 'Partner potential', max: 15, guide: '13-15 could resell, integrate, or supply us; 7-12 some partnership angle; 0-6 none.' },
  { key: 'region', label: 'Region', max: 10, guide: '10 core target region; 5-9 secondary region; 2-4 elsewhere; 6 if unknown.' },
  { key: 'strategic', label: 'Strategic fit', max: 5, guide: '5 strong ecosystem or industry alignment; 2-3 some; 0 none.' },
]

export const DEFAULT_LEAD_TYPES = ['Customer', 'Partner', 'Supplier', 'Investor', NOT_RELEVANT]
