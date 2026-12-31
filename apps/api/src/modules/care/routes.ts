/**
 * The day, reminders, the family's day and the week (migration 0046, ADR 0039); who looks after a patient now (0049, ADR 0041).
 *
 * Everything is put together from the record under row-level security; nothing here judges a value. What a plan opens is
 * decided by the database (`app.plan_opens`, `app.care_reminder_add`), never by the app.
 */
import {
  careTeamVisibilityBody,
  createReminderBody,
  recommendNurseBody,
  OBSERVATION_KINDS,
  OBSERVATION_SPEC,
  PAID_STATUSES,
  scanChange,
  seriesStats,
  tickReminderBody,
  woundDayNumber,
  woundFollowUpPlan,
  type AppointmentKind,
  type AppointmentStatus,
  type CareDay,
  type CareReminder,
  type CareTeam,
  type DayReminder,
  type DayVisit,
  type DayWoundPhoto,
  type FamilyDay,
  type ObservationKind,
  type PaymentStatus,
  type ReadingGlance,
  type ReminderKind,
  type RemindersResponse,
  type SeriesPoint,
  type WeekSummary,
  type WoundGlance,
  type WoundReport,
  type WoundReportRow,
} from '@ghayarly/shared';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Tx } from '../../db/client';
import { patients } from '../../db/schema';
import { audit } from '../../lib/audit';
import { AppError, fromPgError, notFound } from '../../lib/errors';
import { inContext, requireApprovedClinician, requirePrincipal, requireRole } from '../../lib/principal';
import { sessionKey } from '../../lib/rateLimitKey';
import { parse } from '../../lib/validate';
import { listMyPatients } from '../patients/routes';
import { caseDetail, localDate } from '../wounds/routes';

const DAY = 86_400_000;
/** A reminder counts as late once an hour has passed. */
const LATE_MS = 3_600_000;
const idParam = z.object({ id: z.string().uuid() });
const iso = (v: string) => new Date(v).toISOString();
const uuids = (ids: string[]) => sql`${`{${ids.join(',')}}`}::uuid[]`;
/** A calendar date some days away; dates here are Cairo dates, so plain date arithmetic is right. */
const shift = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const by = <T extends { patientId: string }>(rows: T[], id: string) => rows.filter((r) => r.patientId === id);

// ---------------------------------------------------------------- one query per kind, for any number of profiles
type Of<T> = T & { patientId: string };

async function reminders(tx: Tx, ids: string[], from: string, to: string): Promise<Of<DayReminder>[]> {
  const r = await tx.execute<{ patient_id: string; reminder_id: string; kind: ReminderKind; title: string; day: string; minute: number; at: string; done: boolean }>(
    sql`select patient_id, reminder_id, kind, title, day::text, minute, at::text, done from app.care_reminders_due(${uuids(ids)}, ${from}::date, ${to}::date)`,
  );
  return r.rows.map((x) => ({ patientId: x.patient_id, type: 'REMINDER', at: iso(x.at), reminderId: x.reminder_id, day: x.day, minute: x.minute, kind: x.kind, title: x.title, done: x.done }));
}

async function visits(tx: Tx, ids: string[], from: string, to: string): Promise<Of<DayVisit>[]> {
  const r = await tx.execute<{ id: string; patient_id: string; kind: AppointmentKind; status: AppointmentStatus; starts_at: string; provider_name_ar: string; provider_name_en: string; price_piasters: number; payment_status: PaymentStatus }>(
    sql`select id, patient_id, kind, status, starts_at::text, provider_name_ar, provider_name_en, price_piasters, payment_status from app.appointments
        where patient_id = any(${uuids(ids)}) and status in ('REQUESTED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED')
          and (starts_at at time zone 'Africa/Cairo')::date between ${from}::date and ${to}::date order by starts_at limit 500`,
  );
  return r.rows.map((x) => ({
    patientId: x.patient_id,
    type: 'VISIT',
    at: iso(x.starts_at),
    appointmentId: x.id,
    kind: x.kind,
    status: x.status,
    providerNameAr: x.provider_name_ar,
    providerNameEn: x.provider_name_en,
    awaitsPayment: x.status === 'CONFIRMED' && x.price_piasters > 0 && !PAID_STATUSES.includes(x.payment_status),
  }));
}
const isNext = (v: DayVisit) => (v.status === 'REQUESTED' || v.status === 'CONFIRMED') && Date.parse(v.at) > Date.now();

type OpenWound = { patientId: string; id: string; label: string; days: number[]; photos: string[] };
async function openWounds(tx: Tx, ids: string[]): Promise<OpenWound[]> {
  const r = await tx.execute<{ id: string; patient_id: string; label: string; follow_up_days: number[]; photos: string[] | null }>(
    sql`select c.id, c.patient_id, c.label, c.follow_up_days, (select json_agg(i.captured_at order by i.captured_at) from app.wound_images i where i.case_id = c.id) as photos
        from app.wound_cases c where c.patient_id = any(${uuids(ids)}) and c.status = 'OPEN' and app.wound_feature_available('wound.registry', c.test_data) order by c.created_at desc limit 200`,
  );
  return r.rows.map((x) => ({ patientId: x.patient_id, id: x.id, label: x.label, days: x.follow_up_days, photos: x.photos ?? [] }));
}
function photosDue(wounds: OpenWound[], today: string, until = today): Of<DayWoundPhoto>[] {
  return wounds.flatMap((w) => {
    const dates = w.photos.map((p) => localDate(p));
    const due = woundFollowUpPlan(dates[0] ?? null, w.days, dates, today).find((p) => p.status === 'DUE' || (p.status === 'UPCOMING' && p.date <= until));
    return due ? [{ patientId: w.patientId, type: 'WOUND_PHOTO' as const, at: null, woundId: w.id, label: w.label, date: due.date }] : [];
  });
}

/** The latest size of each open wound, and how it differs from the size before it. */
async function glances(tx: Tx, wounds: OpenWound[]): Promise<Map<string, WoundGlance>> {
  if (!wounds.length) return new Map();
  const r = await tx.execute<{ case_id: string; area: string; captured_at: string }>(
    sql`select case_id, area, captured_at::text from (
          select s.case_id, s.area_mm2 as area, i.captured_at, row_number() over (partition by s.image_id order by (s.provenance = 'PROFESSIONALLY_VERIFIED') desc, s.created_at desc) as n
          from app.wound_scans s join app.wound_images i on i.id = s.image_id where s.case_id = any(${uuids(wounds.map((w) => w.id))})) x
        where n = 1 order by captured_at desc`,
  );
  return new Map(
    wounds.map((w) => {
      const [last, before] = r.rows.filter((x) => x.case_id === w.id);
      const first = localDate(w.photos[0] ?? new Date());
      return [
        w.id,
        {
          id: w.id,
          label: w.label,
          areaMm2: last ? Number(last.area) : null,
          measuredAt: last ? iso(last.captured_at) : null,
          change: last && before ? scanChange(Number(last.area), { areaMm2: Number(before.area), day: woundDayNumber(first, localDate(before.captured_at)) }) : null,
        },
      ];
    }),
  );
}

async function latestReadings(tx: Tx, ids: string[]): Promise<Of<ReadingGlance>[]> {
  const r = await tx.execute<{ patient_id: string; kind: ObservationKind; value: string; value2: string | null; unit: string; at: string }>(
    sql`select distinct on (patient_id, kind) patient_id, kind, value, value2, unit, measured_at::text as at from app.health_observations
        where patient_id = any(${uuids(ids)}) and status = 'ACTIVE' and measured_at > now() - interval '90 days' order by patient_id, kind, measured_at desc`,
  );
  const first: ObservationKind[] = ['BLOOD_GLUCOSE', 'BLOOD_PRESSURE', 'PAIN_SCORE'];
  const rank = (k: ObservationKind) => (first.includes(k) ? first.indexOf(k) : first.length);
  return r.rows
    .map((x) => ({ patientId: x.patient_id, kind: x.kind, value: Number(x.value), value2: x.value2 === null ? null : Number(x.value2), unit: x.unit, at: iso(x.at) }))
    .sort((a, b) => rank(a.kind) - rank(b.kind));
}

const strip = <T extends { patientId: string }>({ patientId: _p, ...rest }: T): Omit<T, 'patientId'> => rest;

async function mustView(tx: Tx, id: string): Promise<void> {
  if (!(await tx.execute<{ ok: boolean }>(sql`select app.can_view_patient(${id}::uuid) as ok`)).rows[0]?.ok) throw notFound('Profile');
}
const measuredLast = (sizes: Map<string, WoundGlance>): WoundGlance | null => [...sizes.values()].sort((a, b) => (b.measuredAt ?? '').localeCompare(a.measuredAt ?? ''))[0] ?? null;

async function mustOpen(tx: Tx, part: 'family_day' | 'weekly_summary' | 'wound_report'): Promise<void> {
  if (!(await tx.execute<{ ok: boolean }>(sql`select app.plan_opens(${part}) as ok`)).rows[0]?.ok) throw new AppError(403, 'PLAN_REQUIRED', 'This is part of the Gold and Platinum plans', { part });
}

export async function careRoutes(app: FastifyInstance) {
  const write = { config: { rateLimit: { max: 90, timeWindow: '1 minute', keyGenerator: sessionKey } } };
  const db = async <T>(fn: () => Promise<T>) => {
    try {
      return await fn();
    } catch (e) {
      throw fromPgError(e) ?? e;
    }
  };

  // ------------------------------------------------------------ the day of one profile
  app.get('/patients/:id/day', async (request): Promise<CareDay> => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    return inContext(request, principal, async (tx) => {
      await mustView(tx, id);
      const today = localDate(new Date());
      const ahead = await visits(tx, [id], today, shift(today, 120));
      const items = [...ahead.filter((v) => localDate(v.at) === today), ...(await reminders(tx, [id], today, today))].sort((a, b) => a.at!.localeCompare(b.at!));
      const next = ahead.find(isNext);
      const wounds = await openWounds(tx, [id]);
      return { patientId: id, date: today, items: [...photosDue(wounds, today).map(strip), ...items.map(strip)] as CareDay['items'], nextVisit: next ? (strip(next) as DayVisit) : null, wound: measuredLast(await glances(tx, wounds)) };
    });
  });

  // ------------------------------------------------------------ reminders
  const listReminders = async (tx: Tx, id: string, userId: string): Promise<RemindersResponse> => {
    const rows = await tx.execute<{ id: string; kind: ReminderKind; title: string; times: number[]; every_days: number; starts_on: string }>(
      sql`select id, kind, title, times, every_days, starts_on::text from app.care_reminders where patient_id = ${id}::uuid and stopped_at is null order by times[1], created_at`,
    );
    const [use] = (
      await tx.execute<{ used: number; reminder_limit: number | null; edit: boolean }>(
        sql`select (select count(*)::int from app.care_reminders where created_by_user_id = ${userId} and stopped_at is null) as used, b.reminder_limit, app.can_edit_patient(${id}::uuid) as edit
            from app.billing_plans b where b.code = app.effective_plan(${userId})`,
      )
    ).rows;
    return { reminders: rows.rows.map((r): CareReminder => ({ id: r.id, patientId: id, kind: r.kind, title: r.title, times: r.times, everyDays: r.every_days, startsOn: r.starts_on })), used: use?.used ?? 0, limit: use?.reminder_limit ?? null, canEdit: use?.edit ?? false };
  };

  app.get('/patients/:id/reminders', async (request) => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    return inContext(request, principal, async (tx) => {
      await mustView(tx, id);
      return listReminders(tx, id, principal.userId);
    });
  });

  app.post('/patients/:id/reminders', write, async (request, reply) => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    const b = parse(createReminderBody, request.body);
    const all = await db(() =>
      inContext(request, principal, async (tx) => {
        await tx.execute(sql`select app.care_reminder_add(${id}::uuid, ${b.kind}, ${b.title}, ${`{${b.times.join(',')}}`}::int[], ${b.everyDays})`);
        return listReminders(tx, id, principal.userId);
      }),
    );
    return reply.status(201).send(all);
  });

  app.delete('/reminders/:id', write, async (request) => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    await db(() => inContext(request, principal, (tx) => tx.execute(sql`select app.care_reminder_stop(${id}::uuid)`)));
    return { ok: true };
  });

  app.put('/reminders/:id/tick', write, async (request) => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    const b = parse(tickReminderBody, request.body);
    await db(() => inContext(request, principal, (tx) => tx.execute(sql`select app.care_reminder_tick(${id}::uuid, ${b.day}::date, ${b.minute}, ${b.done})`)));
    return { ok: true };
  });

  // ------------------------------------------------------------ the family's day (plan)
  app.get('/family/day', async (request): Promise<FamilyDay> => {
    const principal = await requireRole(request, 'PATIENT');
    return inContext(request, principal, async (tx) => {
      await mustOpen(tx, 'family_day');
      const people = await listMyPatients(tx, principal.userId);
      const ids = people.map((p) => p.id);
      const today = localDate(new Date());
      if (!ids.length) return { date: today, members: [] };
      const due = await reminders(tx, ids, today, today);
      const ahead = await visits(tx, ids, today, shift(today, 120));
      const wounds = await openWounds(tx, ids);
      const sizes = await glances(tx, wounds);
      const photos = photosDue(wounds, today);
      const readings = await latestReadings(tx, ids);
      const now = Date.now();
      return {
        date: today,
        members: people.map((patient) => {
          const mine = by(due, patient.id);
          const next = mine.find((r) => !r.done && Date.parse(r.at) > now - LATE_MS);
          const visit = by(ahead, patient.id).find(isNext);
          const photo = by(photos, patient.id)[0];
          const own = by(wounds, patient.id);
          return {
            patient,
            today: { due: mine.length, done: mine.filter((r) => r.done).length, late: mine.filter((r) => !r.done && Date.parse(r.at) <= now - LATE_MS).length, next: next ? (strip(next) as DayReminder) : null },
            nextVisit: visit ? (strip(visit) as DayVisit) : null,
            photoDue: photo ? (strip(photo) as DayWoundPhoto) : null,
            readings: by(readings, patient.id).slice(0, 3).map(strip) as ReadingGlance[],
            wound: measuredLast(new Map(own.map((w) => [w.id, sizes.get(w.id)!]))),
          };
        }),
      };
    });
  });

  // ------------------------------------------------------------ the week (plan)
  app.get('/patients/:id/week', async (request): Promise<WeekSummary> => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    return inContext(request, principal, async (tx) => {
      await mustView(tx, id);
      await mustOpen(tx, 'weekly_summary');
      const to = localDate(new Date());
      const from = shift(to, -6);
      const now = new Date().toISOString();
      // Only what was already due: this evening's medicine is not a missed one.
      const due = (await reminders(tx, [id], shift(to, -13), to)).filter((r) => r.done || r.at <= now);
      const count = (rows: DayReminder[]) => ({ due: rows.length, done: rows.filter((r) => r.done).length });
      const earlier = due.filter((r) => r.day < from);
      const obs = (
        await tx.execute<{ id: string; kind: ObservationKind; value: string; value2: string | null; at: string }>(
          sql`select id, kind, value, value2, measured_at::text as at from app.health_observations
              where patient_id = ${id}::uuid and status = 'ACTIVE' and (measured_at at time zone 'Africa/Cairo')::date between ${shift(to, -13)}::date and ${to}::date`,
        )
      ).rows.map((o) => ({ kind: o.kind, day: localDate(o.at), point: { id: o.id, value: Number(o.value), value2: o.value2 === null ? null : Number(o.value2), at: iso(o.at), provenance: 'PATIENT_REPORTED' } satisfies SeriesPoint }));
      const mean = (kind: ObservationKind, now: boolean) => seriesStats(obs.filter((o) => o.kind === kind && o.day >= from === now).map((o) => o.point));
      const wounds = await openWounds(tx, [id]);
      const sizes = await glances(tx, wounds);
      const seen = await visits(tx, [id], from, shift(to, 7));
      return {
        patientId: id,
        from,
        to,
        reminders: { ...count(due.filter((r) => r.day >= from)), before: earlier.length ? count(earlier) : null },
        readings: OBSERVATION_KINDS.flatMap((kind) => {
          const s = mean(kind, true);
          const b = mean(kind, false);
          return s ? [{ kind, unit: OBSERVATION_SPEC[kind].unit, count: s.count, mean: s.mean, mean2: s.mean2, before: b ? { count: b.count, mean: b.mean, mean2: b.mean2 } : null }] : [];
        }),
        wounds: wounds.map((w) => ({ ...sizes.get(w.id)!, photos: w.photos.filter((p) => localDate(p) >= from).length })),
        visits: seen.filter((v) => v.status === 'COMPLETED').map(strip) as DayVisit[],
        ahead: [...(photosDue(wounds, to, shift(to, 7)).map(strip) as DayWoundPhoto[]), ...(seen.filter(isNext).map(strip) as DayVisit[])],
      };
    });
  });

  // ------------------------------------------------------------ the report of one wound (plan; a clinician who sees the wound may always read it)
  app.get('/wounds/:id/report', async (request): Promise<WoundReport> => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    return inContext(request, principal, async (tx) => {
      const c = await caseDetail(tx, id, principal.userId);
      if (!c.access.asClinician) await mustOpen(tx, 'wound_report');
      const [p] = await tx.select({ name: patients.displayName, dob: patients.dateOfBirth }).from(patients).where(eq(patients.id, c.patientId));
      if (!p) throw notFound('Profile');
      const rows: WoundReportRow[] = [];
      for (const o of c.observations) {
        if (o.lengthMm == null || o.widthMm == null) continue;
        const scan = c.scans.find((s) => s.observationId === o.id);
        // A photo measured twice counts once, with its latest line.
        if (!scan && o.imageId && c.scans.some((s) => s.imageId === o.imageId)) continue;
        rows.push({ day: o.day ?? 1, date: o.observedOn, lengthMm: o.lengthMm, widthMm: o.widthMm, areaMm2: scan ? scan.measure.areaMm2 : Math.round(o.lengthMm * o.widthMm * 10) / 10, scanned: Boolean(scan), by: o.authorRole, change: null });
      }
      rows.sort((a, b) => a.day - b.day);
      // Area inside a line and length × width are different measures: only like is compared with like.
      const alike = (r: WoundReportRow, i: number) => rows.slice(0, i).findLast((x) => x.scanned === r.scanned);
      rows.forEach((r, i) => {
        const before = alike(r, i);
        r.change = scanChange(r.areaMm2, before ? { areaMm2: before.areaMm2, day: before.day } : null);
      });
      const last = rows.at(-1);
      const first = last && rows.find((r) => r.scanned === last.scanned);
      const whole = last && first && first !== last ? scanChange(last.areaMm2, { areaMm2: first.areaMm2, day: first.day }) : null;
      return {
        woundId: id,
        patientName: p.name,
        ageYears: Math.floor((Date.now() - Date.parse(p.dob)) / (365.2425 * DAY)),
        madeAt: new Date().toISOString(),
        rows,
        pain: c.observations.filter((o) => o.painScore != null).map((o) => ({ day: o.day ?? 1, date: o.observedOn, score: o.painScore! })),
        overall: whole && last && first ? { days: last.day - first.day, percent: whole.percent, direction: whole.direction } : null,
      };
    });
  });
  // ------------------------------------------------------------ the doctor and the nurse of one patient
  type Member = { user_id: string; name_ar: string; name_en: string; photo_id: string | null; phone?: string | null; visit_at: string; visit_status: AppointmentStatus };
  type Team = {
    viewer: CareTeam['viewer'];
    visible: boolean;
    nurse: Member | null;
    doctor: Member | null;
    recommendation: { id: string; nurse_user_id: string; nurse_name_ar: string; nurse_name_en: string; nurse_photo_id: string | null; doctor_name_ar: string; doctor_name_en: string; note: string | null; created_at: string } | null;
  };
  const member = (m: Member | null) => m && { userId: m.user_id, nameAr: m.name_ar, nameEn: m.name_en, photoId: m.photo_id, phone: m.phone ?? null, visitAt: iso(m.visit_at), visitStatus: m.visit_status };
  const careTeam = async (tx: Tx, id: string): Promise<CareTeam> => {
    const { t } = (await tx.execute<{ t: Team }>(sql`select app.care_team(${id}::uuid) as t`)).rows[0]!;
    const r = t.recommendation;
    return {
      viewer: t.viewer,
      visible: t.visible,
      nurse: member(t.nurse),
      doctor: member(t.doctor),
      recommendation: r && { id: r.id, nurse: { userId: r.nurse_user_id, nameAr: r.nurse_name_ar, nameEn: r.nurse_name_en, photoId: r.nurse_photo_id }, doctorNameAr: r.doctor_name_ar, doctorNameEn: r.doctor_name_en, note: r.note, createdAt: iso(r.created_at) },
    };
  };
  app.get('/patients/:id/care-team', async (request): Promise<CareTeam> => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    return db(() =>
      inContext(request, principal, async (tx) => {
        const team = await careTeam(tx, id);
        // A colleague's number left the server: that is written down.
        const seen = team.viewer === 'DOCTOR' ? team.nurse : team.viewer === 'NURSE' ? team.doctor : null;
        if (seen?.phone) await audit(tx, { actorUserId: principal.userId, action: 'care.colleague.viewed', entityType: 'provider', entityId: seen.userId, patientId: id, requestId: request.id });
        return team;
      }),
    );
  });

  app.put('/patients/:id/care-team/visibility', write, async (request): Promise<CareTeam> => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    const { visible } = parse(careTeamVisibilityBody, request.body);
    return db(() =>
      inContext(request, principal, async (tx) => {
        await tx.execute(sql`select app.care_team_set_visible(${id}::uuid, ${visible})`);
        return careTeam(tx, id);
      }),
    );
  });

  app.post('/patients/:id/nurse-recommendation', write, async (request, reply) => {
    const principal = await requireApprovedClinician(request, 'DOCTOR');
    const { id } = parse(idParam, request.params);
    const { nurseUserId, note } = parse(recommendNurseBody, request.body);
    const team = await db(() =>
      inContext(request, principal, async (tx) => {
        await tx.execute(sql`select app.nurse_recommend(${id}::uuid, ${nurseUserId}, ${note ?? null})`);
        return careTeam(tx, id);
      }),
    );
    return reply.status(201).send(team);
  });

  app.delete('/nurse-recommendations/:id', write, async (request) => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    await db(() => inContext(request, principal, (tx) => tx.execute(sql`select app.nurse_recommendation_close(${id}::uuid)`)));
    return { ok: true };
  });
}
