import { z } from 'zod'
import { LeadEvent } from './events'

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

export const Template = z.object({ subject: z.string(), body: z.string() })
export type Template = z.infer<typeof Template>

const DEFAULT_CHAT = {
  thanks: { subject: '', body: 'Hello {name}, this is {my_name} from {my_company}. Thank you for meeting with us at {event}. It was a pleasure to speak with you. Please feel free to message me here if you have any questions.' },
  warm: { subject: '', body: 'Hello {name}, this is {my_name} from {my_company}. Thank you for meeting with us at {event}. It was a pleasure to learn more about {company}. Would it be useful if I sent you a short overview of how we could help?' },
  strong: { subject: '', body: 'Hello {name}, this is {my_name} from {my_company}. Thank you for meeting with us at {event}. I believe we could be a strong fit for {company}. Would you be available for a 20-minute call this week?' },
}

/**
 * Emails sent without a tap, after a wait in which the user can stop them.
 * `who`: everyone with an email, or only hot leads. `wait`: minutes after the scan.
 */
export const AutoSend = z.object({
  on: z.boolean(),
  who: z.enum(['all', 'strong']),
  wait: z.number().int().min(1).max(1440),
})
export type AutoSend = z.infer<typeof AutoSend>
export const DEFAULT_AUTO: AutoSend = { on: false, who: 'all', wait: 10 }

const MAILS = {
  thanks: {
    subject: 'Thank you for meeting with {my_company}',
    body: 'Dear {name},\n\nThank you for taking the time to meet with us at {event}. It was a pleasure to speak with you and learn more about {company}.\n\nIf you have any questions or would like further information, please feel free to reply to this email.\n\nKind regards,\n{my_name}\n{my_company}',
  },
  warm: {
    subject: 'Following up from {my_company}',
    body: 'Dear {name},\n\nThank you for meeting with us at {event}. It was a pleasure to learn more about {company}.\n\nI would be glad to share how {my_company} could help. Would you like me to send a short overview, or would a quick call suit you better?\n\nKind regards,\n{my_name}\n{my_company}',
  },
  strong: {
    subject: 'Next steps for {company} and {my_company}',
    body: 'Dear {name},\n\nThank you for meeting with us at {event}. From our conversation, I believe {my_company} could be a strong fit for {company}.\n\nWould you be available for a 20-minute call this week? I would be glad to show you how we can help and answer your questions.\n\nKind regards,\n{my_name}\n{my_company}',
  },
}

/** Profiles saved before warm leads had their own message: keep what those leads got if the user had written it. */
function addWarm(v: unknown, defaults: Record<'thanks' | 'warm', Template>) {
  const m = v as Partial<Record<'thanks' | 'warm', Template>> | null
  if (!m || typeof m !== 'object' || m.warm || !m.thanks) return v
  return { ...m, warm: m.thanks.body === defaults.thanks.body ? defaults.warm : m.thanks }
}

/** One email and one WhatsApp message (`chat`, no subject) per kind of lead: `strong` for hot, `warm` for warm, `thanks` for everyone else. */
export const MailSettings = z.preprocess((v) => addWarm(v, MAILS), z.object({
  from: z.number().int().min(0).max(100).default(75), // no longer used; kept so an older LeadLens can still read a shared sheet's settings
  thanks: Template, warm: Template, strong: Template,
  chat: z.preprocess((v) => addWarm(v, DEFAULT_CHAT), z.object({ thanks: Template, warm: Template, strong: Template })).default(DEFAULT_CHAT),
  auto: AutoSend.default(DEFAULT_AUTO), // off for profiles saved before automatic emails existed
}))
export type MailSettings = z.infer<typeof MailSettings>

export const DEFAULT_MAIL: MailSettings = { from: 75, chat: DEFAULT_CHAT, auto: DEFAULT_AUTO, ...MAILS }

export const Profile = z
  .object({
    company: z.string(), // this, `offer` and `idealCustomer` are empty when setup was skipped
    website: z.string().default(''),
    offer: z.string(), // what the company sells or does
    idealCustomer: z.string(),
    events: z.array(LeadEvent).default([]), // newest last
    event: z.string().default(''), // where the lead at hand was met. Saved profiles only have it from before `events`
    leadTypes: z.array(z.string().min(1)).min(1),
    criteria: z.array(Criterion).min(1),
    regions: z.array(Region).default([]),
    elsewherePoints: z.number().int().min(0).default(2),
    mail: MailSettings.default(DEFAULT_MAIL), // profiles saved before emails existed get the defaults
  })
  .refine((p) => p.criteria.reduce((s, c) => s + c.max, 0) === 100, { message: 'Criteria weights must add up to 100' })
  .refine((p) => new Set(p.criteria.map((c) => c.key)).size === p.criteria.length, { message: 'Criterion keys must be unique' })
export type Profile = z.infer<typeof Profile>

/** Whether there is anything to score leads against. */
export const isDescribed = (p: Pick<Profile, 'offer' | 'idealCustomer'>) => !!p.offer.trim() && !!p.idealCustomer.trim()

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
