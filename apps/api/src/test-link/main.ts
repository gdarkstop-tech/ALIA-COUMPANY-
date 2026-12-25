import { chmodSync, existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { loadEnv } from '../config/env';
import { buildServer } from '../server';
import { createTestLinkHandler } from './gate';

/**
 * Entry point of the temporary test link on shared hosting (docs/operations/TEST_LINK_HOSTING.md).
 * Staging only, synthetic data only. The settings file sits above the deployed folder, so it is never
 * part of an uploaded archive or of the folder the hosting could serve.
 */
const here = dirname(fileURLToPath(import.meta.url));

function settingsFile(): string {
  for (let dir = here, i = 0; i < 6; dir = dirname(dir), i++) {
    const path = join(dir, 'dmw-test-link.conf');
    if (existsSync(path)) return path;
  }
  throw new Error('dmw-test-link.conf was not found above the application folder');
}

const settings = process.env.TEST_LINK_SETTINGS ?? settingsFile();
chmodSync(settings, 0o600); // the hosting's file manager uploads files readable by others
Object.assign(process.env, parseEnv(readFileSync(settings, 'utf8')));
const env = loadEnv();
if (env.NODE_ENV !== 'production' || env.DEPLOYMENT_ENVIRONMENT !== 'staging') throw new Error('The test link runs as staging only');

// The hosting expects a listening server within 3 seconds, and a sleeping database can take longer to answer:
// listen first, and let the first API requests wait for the API.
const starting = buildServer(env).then(async (built) => {
  await built.ready();
  return built;
});
const server = createServer(
  createTestLinkHandler({ token: process.env.TEST_LINK_TOKEN ?? '', siteDir: join(here, 'site'), api: (req, res) => void starting.then((built) => built.routing(req, res), () => undefined) }),
);
server.listen(env.PORT, env.HOST);
const app = await starting;
app.log.info('test link ready');

const stop = () => {
  server.close();
  server.closeIdleConnections();
  void app.close().finally(() => process.exit(0));
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
