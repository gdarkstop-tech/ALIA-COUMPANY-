import { z } from 'zod';
import { normalizeDigits } from './documents';
import { PROVIDER_TYPES, type CredentialKind, type ProviderType, type VerificationStatus } from './enums';

/**
 * Who may work as a doctor or a nurse (migration 0038, ADR 0031): an invite code first, then the papers,
 * then a person's decision. The rules are enforced in PostgreSQL; this file is the shared vocabulary.
 */

// ---------------------------------------------------------------- invite codes
/** No 0/O, 1/I/L: they are misread when a code is dictated or copied from paper. */
export const INVITE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const INVITE_LENGTH = 8;

/** What the person typed, as the server compares it: any case, spaces or dashes, Arabic digits. Null when it cannot be a code. */
export function normalizeInviteCode(input: string): string | null {
  const code = normalizeDigits(input).toUpperCase().replace(/[^0-9A-Z]/g, '');
  return code.length === INVITE_LENGTH && [...code].every((c) => INVITE_ALPHABET.includes(c)) ? code : null;
}
export const formatInviteCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

export const createInviteBody = z
  .object({
    providerType: z.enum(PROVIDER_TYPES),
    /** Hospital, clinic or the person's name. */
    place: z.string().trim().min(2).max(120),
    maxUses: z.number().int().min(1).max(200).default(1),
    days: z.number().int().min(1).max(90).default(14),
  })
  .strict();
export type CreateInviteBody = z.input<typeof createInviteBody>;

export type InviteStatus = 'ACTIVE' | 'USED' | 'EXPIRED' | 'REVOKED';
export type ClinicianInvite = {
  id: string;
  /** Last two characters; the code itself is shown once, when it is made. */
  hint: string;
  providerType: ProviderType;
  place: string;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  createdAt: string;
  status: InviteStatus;
  people: { userId: string; name: string; status: VerificationStatus | null; usedAt: string }[];
};
export type CreatedInvite = ClinicianInvite & { code: string };

// ---------------------------------------------------------------- papers
export const PAPER_MAX_BYTES = 12 * 1024 * 1024;
export const paperBody = z.object({ imageBase64: z.string().min(100).max(Math.ceil((PAPER_MAX_BYTES * 4) / 3) + 4).regex(/^[A-Za-z0-9+/]+={0,2}$/) }).strict();
export type PaperBody = z.infer<typeof paperBody>;

export const PAPER_PARTS = ['FRONT', 'BACK'] as const;
export type PaperPart = (typeof PAPER_PARTS)[number];
/** Pictures asked for each paper: both sides of the ID card, one picture of everything else. */
export const partsFor = (kind: CredentialKind): readonly PaperPart[] => (kind === 'NATIONAL_ID' ? PAPER_PARTS : ['FRONT']);

export type PaperFile = { id: string; part: PaperPart };
export const submitApplicationBody = z.object({ declaration: z.literal(true) }).strict();

/** Where a reviewer looked a licence number up before approving it. */
export const REGISTER_SOURCES = ['SYNDICATE', 'MINISTRY', 'UNIVERSITY', 'EMPLOYER'] as const;
export type RegisterSource = (typeof REGISTER_SOURCES)[number];
export const needsRegisterCheck = (kind: CredentialKind) => kind === 'MEDICAL_LICENSE' || kind === 'NURSING_LICENSE';
/** Public look-up pages of the official bodies (checked 2026-12-25). None was found for the nursing syndicate. */
export const REGISTER_LINKS: Record<ProviderType, { source: RegisterSource; url: string }[]> = {
  DOCTOR: [{ source: 'SYNDICATE', url: 'https://www.ems.org.eg/services/inquiry' }],
  NURSE: [],
};

// ---------------------------------------------------------------- automatic checks (advice for the reviewer)
export type CheckLevel = 'OK' | 'LOOK' | 'ALERT';
export const REVIEW_CHECKS = ['AI_MARK', 'EDITOR', 'SAME_PICTURE', 'SAME_NUMBER', 'EXPIRY', 'NATIONAL_ID', 'EXPERIENCE', 'PICTURE_SIZE'] as const;
export type ReviewCheck = { code: (typeof REVIEW_CHECKS)[number]; level: CheckLevel; kind: CredentialKind | null; detail: string | null };

// ---------------------------------------------------------------- AI second look (advice for the reviewer)
const said = (max: number) => z.string().trim().max(max);
export const paperCheckResultSchema = z.object({
  papers: z
    .array(
      z.object({
        paper: said(40),
        looksLike: z.enum(['EXPECTED', 'OTHER', 'UNSURE']),
        readable: z.boolean(),
        matchesTyped: z.enum(['YES', 'NO', 'UNSURE']),
        madeOrEdited: z.enum(['NOT_SEEN', 'POSSIBLE', 'LIKELY']),
        concerns: z.array(said(300)).max(6),
      }),
    )
    .min(1)
    .max(12),
});
export type PaperCheckResult = z.infer<typeof paperCheckResultSchema>;
export const PAPER_CHECK_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['papers'],
  properties: {
    papers: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['paper', 'looksLike', 'readable', 'matchesTyped', 'madeOrEdited', 'concerns'],
        properties: {
          paper: { type: 'string', description: 'The label given for the picture, e.g. NATIONAL_ID:FRONT' },
          looksLike: { type: 'string', enum: ['EXPECTED', 'OTHER', 'UNSURE'] },
          readable: { type: 'boolean' },
          matchesTyped: { type: 'string', enum: ['YES', 'NO', 'UNSURE'] },
          madeOrEdited: { type: 'string', enum: ['NOT_SEEN', 'POSSIBLE', 'LIKELY'] },
          concerns: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
} as const;

/** The level shown for one paper, worked out here and not left to the model. */
export function paperLevel(p: PaperCheckResult['papers'][number]): CheckLevel {
  if (p.madeOrEdited === 'LIKELY' || p.looksLike === 'OTHER' || p.matchesTyped === 'NO') return 'ALERT';
  if (p.madeOrEdited === 'POSSIBLE' || p.looksLike === 'UNSURE' || p.matchesTyped === 'UNSURE' || !p.readable || p.concerns.length) return 'LOOK';
  return 'OK';
}
export type AiPaperCheck = {
  id: string;
  status: 'RUNNING' | 'DONE' | 'FAILED';
  /** Development stand-in: its answer says nothing about the papers. */
  simulated: boolean;
  model: string;
  createdAt: string;
  finishedAt: string | null;
  error: string | null;
  result: PaperCheckResult | null;
};

// ---------------------------------------------------------------- Egyptian national ID number
const GOVERNORATE_CODES = new Set(['01', '02', '03', '04', '11', '12', '13', '14', '15', '16', '17', '18', '19', '21', '22', '23', '24', '25', '26', '27', '28', '29', '31', '32', '33', '34', '35', '88']);

/**
 * What the 14 digits say by themselves: century, birth date, governorate of birth and gender. This proves nothing
 * about the card; it only shows typing mistakes and careless forgeries. The last (check) digit is not verified,
 * because its rule is not officially published.
 */
export function readNationalId(input: string): { birthDate: string; gender: 'MALE' | 'FEMALE' } | null {
  const n = normalizeDigits(input).replace(/[\s-]/g, '');
  const m = /^([23])(\d{2})(\d{2})(\d{2})(\d{2})\d{3}(\d)\d$/.exec(n);
  if (!m) return null;
  const [, century, yy, mm, dd, gov, sex] = m as unknown as [string, string, string, string, string, string, string];
  const birthDate = `${century === '2' ? '19' : '20'}${yy}-${mm}-${dd}`;
  const d = new Date(`${birthDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== birthDate || d.getTime() > Date.now() || !GOVERNORATE_CODES.has(gov)) return null;
  return { birthDate, gender: Number(sex) % 2 ? 'MALE' : 'FEMALE' };
}
