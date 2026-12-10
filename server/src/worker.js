import { httpServerHandler } from 'cloudflare:node';
import indexModule from './index.js';
import schedulerModule from './services/scheduler.js';

const { app, server } = indexModule;
const { processDueFollowups } = schedulerModule;

function syncEnvToProcess(env) {
  if (!env) return;
  for (const [k, v] of Object.entries(env)) {
    if (typeof v === 'string') {
      process.env[k] = v;
    }
  }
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
    return expressHandler.fetch(request, env, ctx);
  },

  async scheduled(event, env, ctx) {
    syncEnvToProcess(env);
    ctx.waitUntil(processDueFollowups(app));
  },
};
