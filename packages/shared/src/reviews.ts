import { z } from 'zod';

/**
 * Patient reviews of clinicians (ADR 0028). Only the person who booked can write one, only after the
 * clinician completed the visit. Patients are never rated, and search ranking never uses the average.
 */
export const REVIEW_COMMENT_MAX = 600;
export const REVIEW_WINDOW_DAYS = 90;
export const REVIEW_PAGE_SIZE = 20;

/** 4 and 5 stars count as positive; 1 to 3 as needing attention. */
export const POSITIVE_RATING_FROM = 4;
export const REVIEW_FILTERS = ['all', 'positive', 'negative'] as const;
export type ReviewFilter = (typeof REVIEW_FILTERS)[number];

export const REVIEW_REPORT_REASONS = ['ABUSIVE', 'PERSONAL_INFORMATION', 'NOT_ABOUT_THE_VISIT', 'OTHER'] as const;
export type ReviewReportReason = (typeof REVIEW_REPORT_REASONS)[number];
export const REVIEW_STATUSES = ['PUBLISHED', 'HIDDEN'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const submitReviewBody = z
  .object({
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(REVIEW_COMMENT_MAX).refine((v) => v.length !== 1, 'Too short').optional().nullable(),
  })
  .strict();
export type SubmitReviewBody = z.infer<typeof submitReviewBody>;

export const reviewsQuery = z.object({
  filter: z.enum(REVIEW_FILTERS).default('all'),
  page: z.coerce.number().int().min(1).max(500).default(1),
});
export type ReviewsQuery = { filter?: ReviewFilter; page?: number };

export const reportReviewBody = z.object({ reason: z.enum(REVIEW_REPORT_REASONS) }).strict();
export const moderateReviewBody = z.object({ hide: z.boolean(), note: z.string().trim().max(500).optional() }).strict();

/** Average with one decimal; null until there is a review. `stars[0]` counts 1-star reviews, `stars[4]` 5-star ones. */
export type RatingSummary = { average: number | null; count: number; stars: [number, number, number, number, number]; positive: number; negative: number };

export type ProviderReview = { id: string; authorName: string; rating: number; comment: string | null; createdAt: string; isDemo: boolean };
export type ReviewPage<T extends ProviderReview = ProviderReview> = { summary: RatingSummary; reviews: T[]; page: number; hasMore: boolean };

/** What the clinician sees: the same review plus what happened to their report. Never who wrote it or for which visit. */
export type MyProviderReview = ProviderReview & { report: { reason: ReviewReportReason; at: string; state: 'WAITING' | 'KEPT' } | null; canReport: boolean };

/** The patient's own review of one visit. */
export type OwnReview = { rating: number; comment: string | null; status: ReviewStatus; createdAt: string };

export type AdminReview = ProviderReview & {
  providerUserId: string;
  providerNameAr: string;
  providerNameEn: string;
  status: ReviewStatus;
  report: { reason: ReviewReportReason; at: string } | null;
  moderatedAt: string | null;
  moderationNote: string | null;
};

// ---------------------------------------------------------------- profile photo
/** Largest picture accepted by the API; the app sends a much smaller, already cropped one. */
export const PROFILE_PHOTO_MAX_BYTES = 6 * 1024 * 1024;
export const PROFILE_PHOTO_SIDE = 512;
export const profilePhotoBody = z.object({ imageBase64: z.string().min(100).max(Math.ceil((PROFILE_PHOTO_MAX_BYTES * 4) / 3) + 4).regex(/^[A-Za-z0-9+/]+={0,2}$/) }).strict();
export type ProfilePhotoBody = z.infer<typeof profilePhotoBody>;
