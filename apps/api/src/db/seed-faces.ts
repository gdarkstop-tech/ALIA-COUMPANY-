import { readFileSync } from 'node:fs';
import type pg from 'pg';
import { processProfilePhoto } from '../lib/profile-photo';

/**
 * Drawn faces for the demo doctors and nurses (`samples/face-*.jpg`): nobody real, and no stock photo of a person
 * presented as a clinician. Someone who already chose a picture keeps it.
 */
const FACES = [
  'clinician.tester', 'doctor.demo', 'doctor.pending', 'nurse.demo', 'nurse.pending',
  'provider-d1', 'provider-d2', 'provider-d3', 'provider-d4', 'provider-d5', 'provider-d6', 'provider-n1', 'provider-n2', 'provider-n3',
];

export async function seedDemoFaces(client: pg.ClientBase): Promise<void> {
  for (const key of FACES) {
    const { rows } = await client.query<{ id: string }>(
      `select p.user_id as id from app.provider_profiles p join auth."user" u on u.id = p.user_id
       where u.email = $1 and p.is_demo and not exists (select 1 from app.profile_photos f where f.user_id = p.user_id)`,
      [`${key}@demo.ghayarly.test`],
    );
    if (!rows[0]) continue;
    const photo = processProfilePhoto(readFileSync(new URL(`./samples/face-${key}.jpg`, import.meta.url)));
    await client.query('insert into app.profile_photos (user_id, bytes, sha256, side) values ($1, $2, $3, $4)', [rows[0].id, photo.bytes, photo.sha256, photo.side]);
  }
}
