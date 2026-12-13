# Deployment

The application runs on Cloudflare Pages and Cloudflare Workers. The CI workflow tests each commit and runs the matching deployment job after those checks pass.

| Environment | Branch | Pages project | Worker |
| --- | --- | --- | --- |
| Staging | `develop` | `ai-receptionist-staging` | `ai-receptionist-api-staging` |
| Production | `main` | `ai-receptionist-production` | `ai-receptionist-api` |

Both deployment jobs are defined in `.github/workflows/ci.yml` and run on the same branch ref and commit that passed the `test` job. A push to `develop` deploys staging; a push to `main` deploys production. Pull request runs do not deploy. Manual runs are available through `workflow_dispatch`; choose `develop` or `main` as the branch to deploy.

## GitHub environment configuration

Configure the following secret and variables in both GitHub environments, using values for the matching environment:

| Name | Type | Purpose |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | Secret | Deploy Workers and Pages |
| `CLOUDFLARE_ACCOUNT_ID` | Variable | Cloudflare account |
| `API_BASE_URL` | Variable | Worker origin used by the frontend build |
| `API_HEALTH_URL` | Variable | Worker `/health` URL checked after deployment |

Each job reports every missing setting by name and environment without printing values. The Worker must return HTTP 200 from `API_HEALTH_URL` before the Pages site is deployed. Deployments use separate concurrency groups for staging and production.

Configure application secrets separately for the staging and production Workers. Use the matching credentials for Supabase, Twilio, the AI provider, Google OAuth, and Cloudinary. Do not commit secrets or put private credentials in frontend build variables. The Worker configuration is in `server/wrangler.toml`; `render.yaml` and `vercel.json` describe alternate setups and are not used by these workflows.

## Release flow

Push or merge changes to `develop` for staging. After staging is accepted, merge `develop` into `main` for production. CI runs tests, builds the client, and checks dependency advisories before either deployment job can start. Each deploy builds the frontend, deploys the Worker, checks `/health`, then deploys the matching Pages project.

## Socket.IO

The dashboard client connects through `client/src/lib/socket.js`, and `client/src/components/Layout.jsx` listens for call, booking, and SMS events. The server initializes Socket.IO in `server/src/index.js` only outside Cloudflare Workers, so these real-time dashboard events are unavailable on the deployed Worker.
