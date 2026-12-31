import type { Client } from './helpers';
import { testJpeg } from './wound-fixtures';

let seed = 0;
/** A different synthetic picture every time (never a real paper or a real person). */
export const picture = (w = 720, h = 704) => {
  const n = ++seed;
  return testJpeg(w, h, (x, y) => [(x * n + y) & 255, (y * 3 + n * 40) & 255, ((x >> 4) + (y >> 4) + n) % 2 ? 210 : 70]);
};
export const imageBody = (b: Buffer) => ({ imageBase64: b.toString('base64') });
export const putPicture = (c: Client, id: string, part: string, image = picture()) => c.req({ method: 'PUT', url: `/v1/provider/me/credentials/${id}/files/${part}`, body: imageBody(image) });

/** Asks for a number and sends the picture of the person holding it. Returns the number. */
export async function sendSelfie(c: Client): Promise<string> {
  const code = await c.req({ method: 'POST', url: '/v1/provider/me/selfie-code' });
  const r = await c.req({ method: 'PUT', url: '/v1/provider/me/selfie', body: imageBody(picture()) });
  if (r.status !== 200) throw new Error(`selfie failed: ${JSON.stringify(r.json)}`);
  return code.json.code as string;
}

/** The picture patients see. */
export async function sendPhoto(c: Client): Promise<void> {
  const r = await c.req({ method: 'PUT', url: '/v1/me/photo', body: imageBody(picture()) });
  if (r.status !== 200) throw new Error(`photo failed: ${JSON.stringify(r.json)}`);
}

/** Every picture the application still misses. */
export async function sendMissingPictures(c: Client): Promise<void> {
  const mine = (await c.req({ method: 'GET', url: '/v1/provider/me' })).json as { missingPapers: string[]; credentials: { id: string; kind: string }[] };
  const results = await Promise.all(
    mine.missingPapers.map((m) => {
      const [kind, part] = m.split(':') as [string, string | undefined];
      return part ? putPicture(c, mine.credentials.find((x) => x.kind === kind)!.id, part) : null;
    }),
  );
  for (const r of results) if (r && r.status !== 200) throw new Error(`picture failed: ${JSON.stringify(r.json)}`);
  if (mine.missingPapers.includes('SELFIE')) await sendSelfie(c);
  if (mine.missingPapers.includes('PHOTO')) await sendPhoto(c);
}

type Reviewed = { credentials: { id: string; files: { id: string }[] }[] };
/** Approves every paper as a reviewer who saw the pictures and looked the licence up. Stops at the first refusal. */
export async function approvePapers(reviewer: Client, userId: string) {
  const detail = (await reviewer.req({ method: 'GET', url: `/v1/admin/providers/${userId}` })).json as Reviewed;
  for (const c of detail.credentials) {
    const r = await reviewer.req({
      method: 'POST',
      url: `/v1/admin/credentials/${c.id}/decision`,
      body: { status: 'APPROVED', filesSeen: c.files.map((f) => f.id), registerSource: 'SYNDICATE', registerNote: 'Found, active' },
    });
    if (r.status !== 200) return r;
  }
  return null;
}
