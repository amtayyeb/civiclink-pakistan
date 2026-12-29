# CivicLink live release

CivicLink Pakistan runs at https://civiclink-pakistan.vercel.app. The Vercel production project serves React and Express together and uses civiclink-dev for Supabase database, Auth, and private Storage. The earlier ChatGPT Sites frontend is a separate demo.

## Owner Panel migration

Before switching to this release, apply the Owner Panel migration and bootstrap the first verified owner in the target Supabase project. See [Owner setup](server/README.md#enable-the-owner-panel). Verify that the owner can grant city access and that a regular city admin is denied access to the Owner Panel.

Apply [the owner monitoring migration](supabase/migrations/202612260003_civic_owner_monitor.sql) before deploying the monitoring dashboard. Existing complaints and public updates appear as already-read activity. New submissions, assignments and public updates create in-app notifications.

## Complaint map

Apply [the report map migration](supabase/migrations/202612260004_civic_report_map.sql) before deploying the map update. Existing reports keep their address and start without a pin. Reporters can add an optional pin, and each city admin can set or correct pins for their assigned complaints. Public city totals and tracking retain their existing response fields.

The map uses Leaflet and OpenStreetMap tiles by default. For a hosted tile service, configure `VITE_MAP_TILE_URL` with its HTTPS tile template and `VITE_MAP_TILE_ATTRIBUTION` with the provider's required credits. The attribution value is trusted build configuration. Test the tile provider on desktop and mobile before rollout.

## Vercel deployment

### GitHub production deployments

The existing Vercel project is connected to [amtayyeb/civiclink-pakistan](https://github.com/amtayyeb/civiclink-pakistan). A push or merge to `main` triggers a production build. When the build is ready, Vercel serves it at the same CivicLink URL.

For changes that require a database migration, apply the migration to the target Supabase project before merging to `main`. After deployment, check the Vercel deployment for the expected commit and verify the live homepage and `/api/health`.

### Manual deployment

Deploy from the project root. The Vercel configuration builds React in live mode and routes `/api/` to Express on the same domain. The standalone demo build remains available with `npm run build`.

Configure these variables in the Vercel production environment before building:

| Name | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Browser Auth project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Browser-safe Supabase key |
| `SUPABASE_URL` | Server database project URL |
| `SUPABASE_SERVER_KEY` | Server-only Supabase secret |
| `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET` | Optional AI photo workflow. Set both or leave both unset. |
| `N8N_DRAFTS_ENABLED` | Set to `false` to keep manual complaint descriptions while the configured n8n workflow is unavailable. |
| `PHOTON_GEOCODER_URL` | Photon service for report map search and address lookup. The default [public demo](https://github.com/komoot/photon#demo-server) is for occasional requests. Set a dedicated Photon URL for sustained traffic. |

When deployed as one project, leave `VITE_API_ORIGIN` and `FRONTEND_ORIGIN` unset. The React app uses the same domain for API requests, and Express checks the website origin. Add the production Vercel URL to Supabase Auth config before testing signup confirmations.

Stage with `vercel deploy --prod --skip-domain`. Check `/`, `/api/health`, and `/api/catalog`. Confirm signed-out requests to `/api/owner` return `401`, then promote the verified deployment with `vercel promote <deployment-url>`.

## Signup confirmation email

In Supabase Auth → Emails → Confirm sign up, use [the CivicLink HTML template](supabase/templates/confirm-signup.html). Deploy the confirmation page before changing the template. Supabase Auth may briefly send the previous template while its configuration reloads. Test with a new signup and verify that the account is unconfirmed before opening the email.

The signup browser can confirm on the first email click. A different browser or device uses the Confirm email button on CivicLink. The email link keeps its token in the URL fragment, and the browser removes the token after verifying it.

## Express hosting

Use Node.js 22 or newer. For a Node service, install with `npm ci --omit=dev`, start with `npm start`, set `NODE_ENV=production`, and set `HOST=0.0.0.0` if the host uses a public container listener. Vercel can use the default Express export in `src/index.js` and supplies its own listener.

Set these values in the API host's environment settings:

- `SUPABASE_URL` and `SUPABASE_SERVER_KEY` for the chosen project. The secret belongs on the server.
- `FRONTEND_ORIGIN=https://civiclink-pakistan-demo.tayyeb-abdul-1784.chatgpt.site` for the existing public site.
- `TRUST_PROXY_HOPS` only after confirming your web host's actual forwarded IP contract. Enable host-level request limiting before accepting broad public traffic. The Express limiter works per process.
- Optional `N8N_WEBHOOK_URL` and `N8N_WEBHOOK_SECRET`. Without these, users write descriptions manually.

The API host must accept at least the largest normal browser report with its resized JPEG. Verify the host using a representative upload.

## Frontend release

Copy `.env.live.example` to `.env.live.local` and set the HTTPS API origin, Supabase URL and browser-safe publishable key. Run `npm run build:live` and package only the resulting static assets for the existing Sites project. The normal `npm run build` continues to build the standalone demo. A live build made with test placeholder values is not a publishable artifact.

In Supabase Auth settings, set the correct Site URL and allowed redirects, and verify confirmation email delivery before inviting users. Use a named Auth account with only the intended city membership. Confirm with a signed-out test report, a city admin update, and a signed-out tracking lookup before switching the public link. Recheck that private details are absent from tracking and signed photo links expire.
