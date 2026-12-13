# Deployment

This repository targets a staged release flow. The API runs on Render because it hosts both Express routes and the authenticated Socket.IO server; Cloudflare Pages serves the frontend.

| Environment | Branch | Frontend | API | Database |
| --- | --- | --- | --- | --- |
| Staging | `develop` | Cloudflare Pages | Render | Dedicated Supabase project |
| Production | `main` | Cloudflare Pages | Render | Separate Supabase project |

GitHub Actions runs the backend tests, builds the frontend, and checks npm advisories for pushes and pull requests to `develop` and `main`. After a successful push check, the corresponding deploy workflow deploys the exact tested commit. Production uses the GitHub `production` environment, which must be configured with required reviewers before production releases are protected.

Before these workflows are merged into `main`, create the GitHub `production` environment and configure required reviewers. The first successful push to `main` queues a production deployment; leave it pending until staging has been deployed and accepted.


## 1. Prepare the branches

Keep `main` as production and create `develop` from the latest `main` commit. Work on feature branches and merge them into `develop` through pull requests. After staging checks pass, merge `develop` into `main` through a pull request.

In GitHub, protect `main` and `develop` so changes require pull requests and the **Test, build, and audit** check. The deploy workflows only respond to successful push checks on those two branches; pull request checks never deploy.

## 2. Create the databases

Create two independent Supabase projects, one for staging and one for production. In each project's SQL Editor, run these files in order:

1. `server/src/db/migration.sql`
2. `server/src/db/rls_policies.sql`

Use each project's own URL, anon key, and service-role key in its matching Render service. Never place a service-role key in a `VITE_` variable or frontend setting.

## 3. Provision the Render APIs

Create or connect a [Render Blueprint](https://render.com/docs/blueprint-spec) using the repository's `render.yaml`. It defines `ai-receptionist-api-staging` on `develop` and `ai-receptionist-api` on `main`. Both services use the root npm workspace lockfile and build the Vite client as a same-origin fallback. Their auto-deploy setting is off because GitHub Actions deploys a specific, tested commit through [Render deploy hooks](https://render.com/docs/deploy-hooks).

If an older `ai-receptionist-ui` Render static site already exists, removing it from the Blueprint will leave it in Render as an unmanaged service. Keep it until Cloudflare Pages is verified, then remove or disable it in Render if you no longer need it.

Supply the requested `sync: false` values independently for each service. At minimum, configure the correct Supabase credentials, `FRONTEND_URL`, and a valid AI provider key. Add the matching Google OAuth redirect URI for each service:

`https://<api-host>/api/auth/google/callback`

Set `FRONTEND_URL` to that environment's Cloudflare Pages origin (or custom domain). It controls API CORS and links sent in customer messages. Configure a separate test Twilio number for staging where possible. Set the staging and production webhook URLs in Twilio to their matching API hosts, including `/api/webhooks/voice/inbound` and `/api/webhooks/sms/inbound` as applicable.

For Supabase Auth password reset links, add the selected frontend origin to that project's Auth URL configuration as well.

Render supplies `PUBLIC_URL` from the service's own external URL and `RENDER_GIT_COMMIT` at runtime. `/health` reports that commit so Actions can wait for the intended release before publishing the frontend.

The existing free-tier app may sleep while idle. The follow-up scheduler currently runs as a timer inside the API process, so reminders and review requests can be delayed while that process sleeps. Move scheduled work to a managed scheduler and make follow-up claiming idempotent before depending on this free setup for customer calls.

## 4. Create Cloudflare Pages projects

Use Pages Direct Upload projects because the GitHub Actions workflow builds the frontend after CI and deploys it with [Wrangler's Pages command](https://developers.cloudflare.com/workers/wrangler/commands/pages/). Create these projects in the correct Cloudflare account, with the indicated production branches:

```sh
npx wrangler pages project create ai-receptionist-staging --production-branch develop
npx wrangler pages project create ai-receptionist-production --production-branch main
```

If using custom domains, attach the staging and production domains to their respective projects. Use the exact public origins for GitHub's `FRONTEND_URL` variables and Render's `FRONTEND_URL` values.

Create a Cloudflare API token limited to Pages edit access. Keep the token in GitHub Actions secrets; do not put it in this repository or a frontend environment variable.

## 5. Configure GitHub environments and credentials

Create GitHub Environments named `staging` and `production`. Restrict `staging` to `develop` and `production` to `main`. Add required reviewers to `production`; the workflow pauses there until an authorized reviewer approves the release. On GitHub Free, required reviewers are available for public repositories ([GitHub environment rules](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)).

Add these **variables** to both environments, using environment-specific values:

| Variable | Value |
| --- | --- |
| `API_BASE_URL` | Render API origin, with no trailing slash |
| `API_HEALTH_URL` | Render API origin followed by `/health` |
| `FRONTEND_URL` | Cloudflare Pages origin or custom domain, with no trailing slash |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID |
| `CLOUDFLARE_PAGES_PROJECT` | `ai-receptionist-staging` or `ai-receptionist-production` |

Add these **secrets** to both environments:

| Secret | Value |
| --- | --- |
| `RENDER_DEPLOY_HOOK_URL` | Deploy hook URL for that environment's Render API service |
| `CLOUDFLARE_API_TOKEN` | Cloudflare token limited to Pages edit access |

The same secret and variable names are used in each environment; their values must point only to that environment's resources.

## 6. Release flow

1. Merge a feature branch into `develop`.
2. Confirm the **CI** workflow passes.
3. The staging workflow triggers the Render API deploy, waits for `/health` to report the tested commit, then builds and deploys the frontend.
4. Test registration, login, calls, SMS, calendar booking, reminders, uploads, and dashboard updates in staging.
5. Merge `develop` into `main` only after staging is accepted.
6. Approve the production deployment when GitHub pauses at the `production` environment.
7. Confirm the production API health check and frontend deployment before changing live Twilio webhooks or customer traffic.

To roll back, revert the release commit through a pull request and let CI and the matching deploy workflow publish that commit. Avoid manual deployments from Render or Cloudflare so the running services stay aligned with GitHub.

## Repository notes

- The API is Express + Socket.IO, the frontend is a Vite React single-page app, and the root npm lockfile covers both workspaces.
- Set each GitHub environment's `API_BASE_URL` and `API_HEALTH_URL` to its Render service URL. Do not point them at `workers.dev`: the Cloudflare Worker adapter disables Socket.IO, so `/socket.io` returns 404 there. Set `RENDER_DEPLOY_HOOK_URL` to that environment's Render deploy hook.
- CI currently runs the existing backend security tests, the frontend production build, and `npm audit`; the repository does not define a lint script yet.
- `vercel.json` remains a frontend-only fallback. Keep the Vercel project root at the repository root and set `VITE_API_URL` to the matching API origin in Vercel's build environment.
- `server/.env` is ignored by Git and is not tracked. Store deployment credentials only in provider settings and GitHub environment secrets.
