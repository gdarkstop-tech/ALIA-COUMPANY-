import { hkdfSync } from 'node:crypto';
import { chmodSync, existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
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
// Test photos live next to the settings, outside the deployed folder: a new upload keeps them, and nothing serves them.
process.env.OBJECT_STORAGE_ON_DISK ??= 'true';
process.env.OBJECT_STORAGE_DIR ??= join(dirname(settings), 'dmw-test-link-photos');
process.env.OBJECT_STORAGE_KEY ??= Buffer.from(hkdfSync('sha256', process.env.BETTER_AUTH_SECRET ?? '', 'dmw-object-storage', 'test link object storage key', 32)).toString('base64');
const env = loadEnv();
if (env.NODE_ENV !== 'production' || env.DEPLOYMENT_ENVIRONMENT !== 'staging') throw new Error('The test link runs as staging only');

// The hosting expects a listening server within 3 seconds, and a sleeping database can take longer to answer:
// listen first, and let the first API requests wait for the API.
const starting = buildServer(env).then(async (built) => {
  await built.ready();
  return built;
});

/** The admin console is a Next.js build next to this file. It starts with the owner's first visit and shares this process. */
type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;
const consoleDir = join(here, 'console');
let consoleReady: Promise<Handler> | undefined;
async function startConsole(): Promise<Handler> {
  const load = createRequire(join(consoleDir, 'package.json'));
  const { config } = load('./.next/required-server-files.json') as { config: object };
  process.env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(config);
  const next = load('next') as (options: object) => { prepare: () => Promise<void>; getRequestHandler: () => Handler };
  const console = next({ dev: false, dir: consoleDir, conf: config });
  await console.prepare();
  return console.getRequestHandler();
}
const openConsole: Handler = async (req, res) => {
  try {
    await (await (consoleReady ??= startConsole()))(req, res);
  } catch (error) {
    consoleReady = undefined;
    process.stderr.write(`console failed: ${(error as Error).message}\n`);
    if (!res.headersSent) res.statusCode = 503;
    res.end();
  }
};
const consoleToken = process.env.TEST_LINK_CONSOLE_TOKEN;

const server = createServer(
  createTestLinkHandler({
    token: process.env.TEST_LINK_TOKEN ?? '',
    siteDir: join(here, 'site'),
    api: (req, res) => void starting.then((built) => built.routing(req, res), () => undefined),
    ...(consoleToken ? { console: { token: consoleToken, dir: consoleDir, handle: (req, res) => void openConsole(req, res) } } : {}),
  }),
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
