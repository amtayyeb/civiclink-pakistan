# CivicLink Pakistan

CivicLink Pakistan is a full-stack web app for reporting and tracking public infrastructure issues across Pakistani cities. Residents can submit a complaint as a guest and get a tracking ID. City admins can assign reports and publish updates for the cities they manage.

[Live website](https://civiclink-pakistan.vercel.app/) · [Public city map](https://civiclink-pakistan.vercel.app/#city-map) · [Track a complaint](https://civiclink-pakistan.vercel.app/#track)

## Features

- **Citizen reporting** — Select a city and issue category, enter the location, upload a photo, and add an optional map pin. Review the complaint before submitting it.
- **Public tracking** — Enter a complaint ID to see its status and public progress notes. The street map shows totals by city and status. Exact addresses, complaint pins and photos are private.
- **City admin dashboard** — Search, filter and assign complaints, publish status updates, and set or correct pins for authorized cities. The API enforces city permissions.
- **Owner dashboard** — Grant or revoke city admin access, manage cities and categories, and review complaint activity and unread notifications.
- **Optional AI drafting** — An n8n workflow can send a photo to a vision model to draft a description. Manual descriptions work without n8n.

Complaint statuses are **Reported**, **In Progress** and **Resolved**.

## Run locally without external accounts

Requires **Node.js 22 or later**, npm and Git.

```bash
git clone https://github.com/amtayyeb/civiclink-pakistan.git
cd civiclink-pakistan
npm ci
npm --prefix server ci
```

Run the API and frontend in separate terminals from the project root:

| Terminal | Command |
| --- | --- |
| Local test API | `npm --prefix server run dev:owner-test` |
| React frontend | `npm run dev:owner-test` |

Open [http://127.0.0.1:5180/](http://127.0.0.1:5180/). This preview uses embedded PostgreSQL and test accounts. The database resets when the test API restarts. Map tiles require an internet connection.

| Local account | Email | Password |
| --- | --- | --- |
| Owner | `owner@civiclink.test` | `LocalOwner2026` |
| City admin | `admin@civiclink.test` | `LocalOwner2026` |

1. Sign in as the owner. Under **Owner → City admins**, grant the test admin access to Karachi.
2. Sign out, submit a test complaint for Karachi, and copy the tracking ID. Repeat with a Peshawar complaint if you want to compare city access.
3. Sign in as the test admin. Open **Admin → Complaint map** to view Karachi complaints and add a pin. Open a complaint, assign it, and publish an **In Progress** update.
4. Sign out and use **Track a complaint** to check that the new status and public note appear. Sign back in as the owner to review the activity in **Notifications**.

For a browser-only demo, run `npm run dev`. It uses sample data and browser storage.

## Run with Supabase

1. Create a development Supabase project. Apply the [SQL migrations](supabase/migrations) in filename order. See [backend setup](server/README.md#first-connection) for details.
2. Copy [`server/.env.example`](server/.env.example) to `server/.env`. Set `SUPABASE_URL` and the server-only `SUPABASE_SERVER_KEY`.
3. Copy [`.env.backend.example`](.env.backend.example) to `.env.backend.local`. Set `VITE_SUPABASE_URL` and the browser-safe `VITE_SUPABASE_PUBLISHABLE_KEY`.
4. Run `npm --prefix server run dev` and `npm run dev:backend` in separate terminals. Open [http://127.0.0.1:5177/](http://127.0.0.1:5177/). The API listens on port 3001 by default.
5. Create and verify the first owner account. Follow [Owner Panel setup](server/README.md#enable-the-owner-panel), then grant city access to a verified admin account.

Keep server keys, SMTP credentials and n8n secrets in the server environment. Variables prefixed with `VITE_` can be included in the browser bundle.

## Test and build

```bash
npm --prefix server test
npm run build
```

The server tests cover the complaint workflow, database migrations, city access, map pins, and owner notifications. `npm run build` builds the browser-only demo. See the [deployment guide](RELEASE.md) for the connected Vercel build, authentication settings, and optional n8n configuration.

## Project structure

| Path | Contents |
| --- | --- |
| [`src/`](src/) | React pages, citizen forms, dashboards, and Leaflet maps |
| [`server/`](server/) | Express REST API, Supabase integration, local test API, and tests |
| [`supabase/`](supabase/) | PostgreSQL migrations and signup confirmation template |
| [`api/`](api/) | Vercel entry point for the Express API |
| [`server/n8n/`](server/n8n/) | Optional photo-to-description workflow |

Built with React, Vite, Node.js, Express, Supabase PostgreSQL/Auth/Storage, and Leaflet with [OpenStreetMap](https://www.openstreetmap.org/copyright) tiles.
