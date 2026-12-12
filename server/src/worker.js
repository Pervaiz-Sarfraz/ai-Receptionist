import { httpServerHandler } from 'cloudflare:node';
import indexModule from './index.js';
import schedulerModule from './services/scheduler.js';
import workerResponseModule from './utils/worker-response.js';

const { app, server } = indexModule;
const { processDueFollowups } = schedulerModule;
const { preservePrecompressedResponse } = workerResponseModule;

function syncEnvToProcess(env) {
  if (!env) return;
  const keys = new Set([...Object.keys(env), ...Object.getOwnPropertyNames(env)]);
  for (const k of keys) {
    const v = env[k];
    if (typeof v === 'string') {
      process.env[k] = v;
    }
  }
  if (typeof env.FRONTEND_URL === 'string') process.env.FRONTEND_URL = env.FRONTEND_URL;
  if (typeof env.NODE_ENV === 'string') process.env.NODE_ENV = env.NODE_ENV;
}

let serverStarted = false;
const expressHandler = httpServerHandler({ port: 8080 });

export default {
  async fetch(request, env, ctx) {
    syncEnvToProcess(env);
    if (!serverStarted) {
      server.listen(8080);
      serverStarted = true;
    }
    const response = await expressHandler.fetch(request, env, ctx);
    return preservePrecompressedResponse(response);
  },

  async scheduled(event, env, ctx) {
    syncEnvToProcess(env);
    ctx.waitUntil(processDueFollowups(app));
  },
};
