import { z } from 'zod';

/**
 * Advertisements inside the app (ADR 0030). An ad belongs to a place, never to a person: nothing about the viewer is
 * used to choose one. It is always labelled as an ad and leads to a verified clinician, a product or a screen.
 */
export const PROMOTION_PLACEMENTS = ['PATIENT_HOME', 'STORE', 'CARE'] as const;
export type PromotionPlacement = (typeof PROMOTION_PLACEMENTS)[number];
export const PROMOTION_KINDS = ['PROVIDER', 'PRODUCT', 'PAGE'] as const;
export type PromotionKind = (typeof PROMOTION_KINDS)[number];
export const PROMOTION_PAGES = ['STORE', 'DOCTORS', 'NURSES', 'HEALTH_FILE'] as const;
export type PromotionPage = (typeof PROMOTION_PAGES)[number];

/** Most ads one place shows at a time; the reader turns them, they never turn by themselves. */
export const PROMOTIONS_SHOWN = 4;
export const PROMOTION_TITLE_MAX = 60;
export const PROMOTION_BODY_MAX = 110;

export const promotionsQuery = z.object({ placement: z.enum(PROMOTION_PLACEMENTS) });

const title = z.string().trim().min(3).max(PROMOTION_TITLE_MAX).nullable();
const body = z.string().trim().min(3).max(PROMOTION_BODY_MAX);
const instant = z.string().datetime({ offset: true });
const promotionFields = z
  .object({
    placement: z.enum(PROMOTION_PLACEMENTS),
    kind: z.enum(PROMOTION_KINDS),
    /** User id of the clinician, id of the product, or one of PROMOTION_PAGES. */
    target: z.string().min(1).max(80),
    titleAr: title,
    titleEn: title,
    bodyAr: body,
    bodyEn: body,
    priority: z.number().int().min(0).max(100),
    startsAt: instant,
    endsAt: instant.nullable(),
    active: z.boolean(),
  })
  .strict();
type Fields = z.infer<typeof promotionFields>;

const titlesTogether = (v: Partial<Fields>) => (v.titleAr == null) === (v.titleEn == null);
const targetFits = (v: Partial<Fields>) =>
  !v.kind || !v.target || (v.kind === 'PAGE' ? (PROMOTION_PAGES as readonly string[]).includes(v.target) : v.kind === 'PRODUCT' ? z.string().uuid().safeParse(v.target).success : true);
const windowFits = (v: Partial<Fields>) => !v.startsAt || !v.endsAt || Date.parse(v.endsAt) > Date.parse(v.startsAt);

export const promotionBody = promotionFields
  .extend({ priority: promotionFields.shape.priority.default(0), startsAt: instant.optional(), endsAt: instant.nullable().default(null), active: z.boolean().default(false), titleAr: title.default(null), titleEn: title.default(null) })
  .refine(titlesTogether, { message: 'Give the title in both languages or in neither', path: ['titleEn'] })
  .refine((v) => v.kind !== 'PAGE' || v.titleAr !== null, { message: 'An ad for a screen needs a title', path: ['titleAr'] })
  .refine(targetFits, { message: 'Unknown target', path: ['target'] })
  .refine(windowFits, { message: 'The end must be after the start', path: ['endsAt'] });
export type PromotionBody = z.input<typeof promotionBody>;

/** Kind and target change together; so do the two titles. */
export const promotionPatchBody = promotionFields
  .partial()
  .refine((v) => (v.kind === undefined) === (v.target === undefined), { message: 'Kind and target change together', path: ['target'] })
  .refine((v) => (v.titleAr === undefined) === (v.titleEn === undefined) && titlesTogether(v), { message: 'Give the title in both languages or in neither', path: ['titleEn'] })
  .refine(targetFits, { message: 'Unknown target', path: ['target'] })
  .refine(windowFits, { message: 'The end must be after the start', path: ['endsAt'] });
export type PromotionPatchBody = z.infer<typeof promotionPatchBody>;

export type PromotionProvider = { userId: string; displayNameAr: string; displayNameEn: string; photoId: string | null; providerType: 'DOCTOR' | 'NURSE' };
export type PromotionProduct = { slug: string; nameAr: string; nameEn: string; imageId: string | null; /** Lowest price on sale now, never typed into the ad. */ fromPricePiasters: number | null };

/** What a user sees. The title is always filled in (own title, or the name of the clinician or product). */
export type Promotion = {
  id: string;
  kind: PromotionKind;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  provider: PromotionProvider | null;
  product: PromotionProduct | null;
  page: PromotionPage | null;
  isDemo: boolean;
};

export const PROMOTION_STATES = ['WAITING_APPROVAL', 'PAUSED', 'SCHEDULED', 'LIVE', 'TARGET_UNAVAILABLE', 'ENDED'] as const;
export type PromotionState = (typeof PROMOTION_STATES)[number];

export type AdminPromotion = Promotion & {
  placement: PromotionPlacement;
  target: string;
  /** Whether the ad has a title of its own. */
  ownTitle: boolean;
  priority: number;
  startsAt: string;
  endsAt: string | null;
  active: boolean;
  approvedAt: string | null;
  state: PromotionState;
};
export type PromotionTargets = { providers: PromotionProvider[]; products: (PromotionProduct & { id: string })[] };
