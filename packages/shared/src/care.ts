/** The day, the family's day, reminders and the week (ADR 0039). Everything here is what the record says, never a judgement. */
import { z } from 'zod';
import type { ObservationKind } from './analytics';
import type { AppointmentKind, AppointmentStatus } from './appointments';
import type { PatientSummary } from './contracts';
import type { ScanChange } from './wound-scan';

export const REMINDER_KINDS = ['MEDICATION', 'DRESSING', 'READING', 'WOUND_PHOTO', 'OTHER'] as const;
export type ReminderKind = (typeof REMINDER_KINDS)[number];
/** Every day, every second day, and so on up to a month. */
export const REMINDER_EVERY = [1, 2, 3, 7] as const;

export const createReminderBody = z.object({
  kind: z.enum(REMINDER_KINDS),
  title: z.string().trim().min(1).max(80),
  /** Minutes from midnight, Cairo time. */
  times: z.array(z.number().int().min(0).max(1439)).min(1).max(6),
  everyDays: z.number().int().min(1).max(30).default(1),
});
export type CreateReminderBody = z.input<typeof createReminderBody>;
export const tickReminderBody = z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), minute: z.number().int().min(0).max(1439), done: z.boolean() });
export type TickReminderBody = z.infer<typeof tickReminderBody>;

export type CareReminder = { id: string; patientId: string; kind: ReminderKind; title: string; times: number[]; everyDays: number; startsOn: string };
export type RemindersResponse = {
  reminders: CareReminder[];
  /** For the caller's account, over every profile. `limit` null: none. */
  used: number;
  limit: number | null;
  canEdit: boolean;
};

export type DayReminder = { type: 'REMINDER'; at: string; reminderId: string; day: string; minute: number; kind: ReminderKind; title: string; done: boolean };
export type DayVisit = { type: 'VISIT'; at: string; appointmentId: string; kind: AppointmentKind; status: AppointmentStatus; providerNameAr: string; providerNameEn: string; awaitsPayment: boolean };
/** A follow-up photo that is due (its plan allows a day either side), without a time. */
export type DayWoundPhoto = { type: 'WOUND_PHOTO'; at: null; woundId: string; label: string; date: string };
export type DayItem = DayReminder | DayVisit | DayWoundPhoto;
/** `wound`: the open wound measured last. */
export type CareDay = { patientId: string; date: string; items: DayItem[]; nextVisit: DayVisit | null; wound: WoundGlance | null };

export type WoundGlance = { id: string; label: string; areaMm2: number | null; measuredAt: string | null; change: ScanChange | null };
export type ReadingGlance = { kind: ObservationKind; value: number; value2: number | null; unit: string; at: string };
export type FamilyMemberDay = {
  patient: PatientSummary;
  today: { due: number; done: number; late: number; next: DayReminder | null };
  nextVisit: DayVisit | null;
  photoDue: DayWoundPhoto | null;
  readings: ReadingGlance[];
  wound: WoundGlance | null;
};
export type FamilyDay = { date: string; members: FamilyMemberDay[] };

export type WeekReading = { kind: ObservationKind; unit: string; count: number; mean: number; mean2: number | null; before: { count: number; mean: number; mean2: number | null } | null };
export type WeekSummary = {
  patientId: string;
  /** Seven whole days, today included. */
  from: string;
  to: string;
  reminders: { due: number; done: number; before: { due: number; done: number } | null };
  readings: WeekReading[];
  wounds: (WoundGlance & { photos: number })[];
  visits: DayVisit[];
  ahead: (DayVisit | DayWoundPhoto)[];
};

export type WoundReportRow = { day: number; date: string; lengthMm: number; widthMm: number; areaMm2: number; scanned: boolean; by: 'PATIENT' | 'CAREGIVER' | 'CLINICIAN'; change: ScanChange | null };
/** Sizes, pain and dressings of one wound on one page, to hand to a clinician. Numbers and dates only: it says nothing about healing. */
export type WoundReport = {
  woundId: string;
  patientName: string;
  ageYears: number;
  madeAt: string;
  rows: WoundReportRow[];
  pain: { day: number; date: string; score: number }[];
  /** Whole days between the first and the last size, and the difference in area. Null with fewer than two sizes. */
  overall: { days: number; percent: number; direction: ScanChange['direction'] } | null;
};

export type PlanAllowance = {
  reminders: number | null;
  familyDay: boolean;
  weeklySummary: boolean;
  woundReport: boolean;
  /** Hundredths of a percent of a visit's price; null: no fee is set. */
  serviceFeeBps: number | null;
  questionsPerWeek: number;
  analysesPerWeek: number;
  voiceMinutesPerWeek: number;
  assistant: 'BASIC' | 'ADVANCED' | 'PREMIUM';
};
export const tryPlanBody = z.object({ plan: z.enum(['SILVER', 'GOLD', 'PLATINUM']) });
export const planFeeBody = z.object({ serviceFeeBps: z.number().int().min(0).max(2000).nullable() });

// ---------------------------------------------------------------- who looks after a patient now (ADR 0041)
export type CareTeamMember = {
  userId: string;
  nameAr: string;
  nameEn: string;
  photoId: string | null;
  /** The number this clinician gave for colleagues. Never sent to the patient; null when they gave none. */
  phone: string | null;
  visitAt: string;
  visitStatus: AppointmentStatus;
};
export type NurseRecommendation = { id: string; nurse: { userId: string; nameAr: string; nameEn: string; photoId: string | null }; doctorNameAr: string; doctorNameEn: string; note: string | null; createdAt: string };
export type CareTeam = {
  viewer: 'PATIENT' | 'DOCTOR' | 'NURSE';
  /** The patient lets their doctor and nurse know of each other. */
  visible: boolean;
  nurse: CareTeamMember | null;
  doctor: CareTeamMember | null;
  /** The doctor's own open recommendation, or the latest one for the patient. */
  recommendation: NurseRecommendation | null;
};
export const recommendNurseBody = z.object({ nurseUserId: z.string().min(1).max(64), note: z.string().trim().max(300).optional() }).strict();
export const careTeamVisibilityBody = z.object({ visible: z.boolean() }).strict();
export const colleaguePhoneBody = z.object({ phone: z.string().trim().min(6).max(24).nullable() }).strict();
export type ColleaguePhone = { phone: string | null };

// ---------------------------------------------------------------- a year with us (ADR 0041)
export const MEMBER_KINDS = ['PATIENT', 'DOCTOR', 'NURSE'] as const;
export type MemberKind = (typeof MEMBER_KINDS)[number];
/** Full years between two calendar dates (YYYY-MM-DD). */
export function fullYears(from: string, to: string): number {
  const years = Number(to.slice(0, 4)) - Number(from.slice(0, 4));
  return Math.max(0, to.slice(5) < from.slice(5) ? years - 1 : years);
}
export type MemberOffer = { nameAr: string; nameEn: string; kind: 'PERCENT' | 'FIXED_AMOUNT'; value: number; wholeStore: boolean; minYears: number; endsAt: string | null; open: boolean };
export type Membership = {
  kind: MemberKind;
  since: string;
  years: number;
  /** The day the next full year is reached. */
  nextOn: string;
  /** Clinicians: what they said when they joined, and what their page shows now. */
  experience: { said: number; now: number } | null;
  offers: MemberOffer[];
};
