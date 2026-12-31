/**
 * Wound scan (ADR 0037): propose the edge of the wound inside a circle, find the coin, and store a measurement the person
 * confirmed. Everything runs here, on the already stored photo; nothing is sent to a provider and nothing is classified.
 */
import {
  measureScan,
  outlineCrosses,
  saveScanBody,
  scanChange,
  scanCircleBody,
  SCAN_METHOD_VERSION,
  type ScanCoin,
  type ScanPoint,
  type ScanSuggestion,
  type WoundCaseDetail,
  type WoundImage,
  type WoundScan,
} from '@ghayarly/shared';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Tx } from '../../db/client';
import { woundCases, woundImages, woundObservations, woundScans } from '../../db/schema';
import { AppError, notFound, unprocessable } from '../../lib/errors';
import { requirePrincipal, type Principal } from '../../lib/principal';
import { sessionKey } from '../../lib/rateLimitKey';
import { parse } from '../../lib/validate';
import { coloursInside, findCoin, suggestOutline } from '../../lib/wound-scan';

type ScanRow = typeof woundScans.$inferSelect;

/** One scan per photo, the newest (a clinician's own before anyone else's), each compared with the photo before it. */
export function scanViews(rows: ScanRow[], images: Pick<WoundImage, 'id' | 'day' | 'capturedAt'>[], asClinician: boolean): WoundScan[] {
  const out: WoundScan[] = [];
  for (const image of [...images].sort((a, b) => a.capturedAt.localeCompare(b.capturedAt))) {
    const mine = rows.filter((r) => r.imageId === image.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const s = mine.filter((r) => r.provenance === 'PROFESSIONALLY_VERIFIED').at(-1) ?? mine.at(-1);
    if (!s) continue;
    const before = out.at(-1);
    out.push({
      id: s.id,
      observationId: s.observationId,
      imageId: s.imageId,
      day: image.day,
      outline: s.outline as ScanPoint[],
      scale: { kind: s.scaleKind as WoundScan['scale']['kind'], mm: s.scaleMm!, ...(s.scaleLine as { a: ScanPoint; b: ScanPoint }) },
      line: s.line as WoundScan['line'],
      measure: { lengthMm: s.lengthMm!, widthMm: s.widthMm!, areaMm2: s.areaMm2!, perimeterMm: s.perimeterMm! },
      colours: asClinician ? (s.colours as WoundScan['colours']) : null,
      provenance: s.provenance as WoundScan['provenance'],
      change: scanChange(s.areaMm2!, before ? { areaMm2: before.measure.areaMm2, day: before.day } : null),
    });
  }
  return out;
}

const idParam = z.object({ id: z.string().uuid() });
const cairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' });

type Tools = {
  asMe: <T>(request: FastifyRequest, principal: Principal, fn: (tx: Tx) => Promise<T>) => Promise<T>;
  caseDetail: (tx: Tx, id: string, userId: string) => Promise<WoundCaseDetail>;
};

export function scanRoutes(app: FastifyInstance, { asMe, caseDetail }: Tools) {
  const { objects } = app.services;

  /** The photo at working size, for someone who may see it and add to its case, while measuring is open. */
  async function photo(request: FastifyRequest, principal: Principal, id: string) {
    const found = await asMe(request, principal, async (tx) => {
      const [image] = await tx.select().from(woundImages).where(eq(woundImages.id, id));
      const [wound] = image ? await tx.select().from(woundCases).where(eq(woundCases.id, image.caseId)) : [];
      if (!image || !wound) throw notFound('Photo');
      const r = (
        await tx.execute<{ open: boolean; write: boolean; consent: boolean; k: string | null }>(sql`
          select app.wound_feature_available('wound.registry', ${wound.testData}) and app.wound_feature_available('wound.scan', ${wound.testData}) as open,
                 app.can_edit_patient(${image.patientId}::uuid) or app.has_care_wound_access(${image.patientId}::uuid) as write,
                 app.wound_consent_active(${image.patientId}::uuid, 'SCAN') as consent,
                 app.wound_media_key('vault', ${id}::uuid, 'derived', false) as k`)
      ).rows[0]!;
      if (!r.k || !r.write) throw notFound('Photo');
      if (!r.open) throw new AppError(409, 'FEATURE_DISABLED', 'Measuring on a photo is not available yet');
      if (!r.consent) throw new AppError(403, 'WOUND_SCAN_CONSENT_REQUIRED', 'The permission for wound photos is needed first');
      if (wound.status !== 'OPEN') throw new AppError(409, 'WOUND_CASE_CLOSED', 'This wound is closed');
      return { image, wound, key: r.k };
    });
    return { ...found, bytes: await objects.get(found.key) };
  }
  // Reading a photo costs the server real work: a person needs a few tries, not hundreds.
  const limited = { config: { rateLimit: { max: 40, timeWindow: '1 minute', keyGenerator: sessionKey } } };

  app.post('/wound-images/:id/scan/edge', limited, async (request): Promise<ScanSuggestion> => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    const circle = parse(scanCircleBody, request.body);
    return suggestOutline((await photo(request, principal, id)).bytes, circle);
  });

  app.post('/wound-images/:id/scan/coin', limited, async (request): Promise<ScanCoin> => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    const circle = parse(scanCircleBody, request.body);
    return findCoin((await photo(request, principal, id)).bytes, circle);
  });

  app.post('/wound-images/:id/scans', limited, async (request, reply) => {
    const principal = await requirePrincipal(request);
    const { id } = parse(idParam, request.params);
    const b = parse(saveScanBody, request.body);
    const { image, bytes } = await photo(request, principal, id);
    if (outlineCrosses(b.outline)) throw unprocessable('SCAN_LINE_CROSSED', 'The line crosses itself');
    const measure = measureScan(b.outline, b.scale, image.width / image.height);
    if (!measure || measure.lengthMm > 1000 || measure.areaMm2 < 1) throw unprocessable('SCAN_SIZE_UNLIKELY', 'This size is not possible. Check the coin or ruler.');
    const detail = await asMe(request, principal, async (tx) => {
      // Measuring the same photo again replaces this person's earlier measurement of it, and nobody else's.
      const earlier = await tx.select({ id: woundScans.observationId }).from(woundScans).where(and(eq(woundScans.imageId, id), eq(woundScans.recordedByUserId, principal.userId)));
      if (earlier.length) await tx.delete(woundObservations).where(inArray(woundObservations.id, earlier.map((e) => e.id)));
      const now = new Date().toISOString();
      const [o] = await tx
        .insert(woundObservations)
        .values({
          caseId: image.caseId,
          patientId: image.patientId,
          imageId: id,
          observedOn: cairo.format(new Date(image.capturedAt)),
          authorUserId: principal.userId,
          authorRole: 'PATIENT', // set by the database, like the standing below
          provenance: 'PATIENT_REPORTED',
          signs: [],
          lengthMm: measure.lengthMm,
          widthMm: measure.widthMm,
          createdAt: now,
        })
        .returning({ id: woundObservations.id });
      await tx.insert(woundScans).values({
        observationId: o!.id,
        caseId: image.caseId,
        patientId: image.patientId,
        imageId: id,
        outline: b.outline,
        line: b.line,
        scaleKind: b.scale.kind,
        scaleMm: b.scale.mm,
        scaleLine: { a: b.scale.a, b: b.scale.b },
        ...measure,
        colours: coloursInside(bytes, b.outline),
        method: SCAN_METHOD_VERSION,
        recordedByUserId: principal.userId,
        recorderRole: 'PATIENT',
        provenance: 'PATIENT_REPORTED',
        createdAt: now,
      });
      return caseDetail(tx, image.caseId, principal.userId);
    });
    return reply.status(201).send(detail);
  });
}
