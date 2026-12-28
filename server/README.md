# CivicLink backend development

The Express API uses Supabase Postgres, Auth, and private Storage. It accepts guest reports, looks up public updates by tracking ID, and checks authenticated city permissions before admins can manage a report. React uses this API when launched with `npm run dev:backend` from the project root.

## First connection

1. Create a **separate development project** in the [Supabase dashboard](https://supabase.com/dashboard/). Leave the Data API enabled.
2. In the development project's **SQL Editor**, run the SQL in [the initial migration](../supabase/migrations/202612260001_civiclink.sql) once. Then apply [Owner Panel](../supabase/migrations/202612260002_civic_owner.sql), [owner notifications](../supabase/migrations/202612260003_civic_owner_monitor.sql), and [complaint maps](../supabase/migrations/202612260004_civic_report_map.sql), in that order. These create the catalog, reports, admin memberships, update history, private photo bucket, and owner controls.
3. From the project root, run the commands below. Open `server/.env` locally and set `SUPABASE_URL` and `SUPABASE_SERVER_KEY`. Use the secret key from **Settings → API Keys**. Both that key and any n8n secret belong only in the server environment.

   ```powershell
   npm --prefix server ci
   Copy-Item server\.env.example server\.env
   npm --prefix server run dev
   ```

4. Check [health](http://127.0.0.1:3001/api/health) and [catalog](http://127.0.0.1:3001/api/catalog). Health verifies the process is up. A populated catalog verifies access to the development database.
5. For the admin flow, create a test user in **Authentication → Users**. Grant access only to the intended city using that user's UUID in the development project's SQL Editor:

   ```sql
   insert into public.civic_admin_cities (user_id, city_code)
   values ('REPLACE_WITH_AUTH_USER_UUID'::uuid, 'KHI');
   ```

   Department assignments can work without creating staff. To test staff assignment, add a development-only staff entry:

   ```sql
   insert into public.civic_staff (city_code, department, name)
   values ('KHI', 'Water Services', 'Test Water Officer');
   ```

## API

Signed-in requests use `Authorization: Bearer <Supabase user access token>`. The Express server verifies the token using Supabase Auth. Guests can submit without an Authorization header.

| Method and path | Purpose |
| --- | --- |
| `GET /api/catalog` | Cities, categories, departments, statuses and draft availability |
| `GET /api/city-map` | Public counts grouped by city and status |
| `POST /api/reports` | Submit a reviewed complaint. Accepts `cityCode`, `category`, `location`, `description`, `reviewed: true`, an optional `pin` object with numerical `latitude` and `longitude`, and a `photo` data URL for a JPG, PNG, or WebP up to 4 MB |
| `POST /api/reports/draft` | Draft a description from `cityCode`, `category`, `location`, and `photo` when n8n is configured |
| `GET /api/reports/:id` | Public status and timeline by tracking ID. Omits the exact address, photo, description and user ID |
| `GET /api/me`, `GET /api/me/reports`, `GET /api/me/reports/:id` | Resolve the signed-in user and list or open their reports |
| `GET /api/admin/reports`, `GET /api/admin/reports/:id` | List authorized complaints or open details and a five-minute photo URL. The list accepts `city`, `category`, `status`, `search` by ID, `limit`, and `offset` |
| `GET /api/admin/map/:city` | List authorized complaint addresses and pins. Use the `nextAfter` cursor as the next request's `after` parameter. |
| `PATCH /api/admin/reports/:id/pin` | Set or correct a complaint pin in an assigned city |
| `GET /api/admin/staff?city=KHI&department=Water%20Services` | List staff for a city and department the admin may manage |
| `PATCH /api/admin/reports/:id/assignment` | Assign a `department` and optional `staffId` |
| `POST /api/admin/reports/:id/updates` | Publish `status` and `note` together |
| `GET /api/owner/monitor` | Get complaint counts, activity and unread notifications for a verified owner |
| `POST /api/owner/notifications/read` | Mark selected notifications as read for the signed-in owner |

## Optional n8n workflow

Configure a POST webhook with header authentication on the `Authorization` header. Set `N8N_WEBHOOK_URL` to the production webhook URL and `N8N_WEBHOOK_SECRET` to the value used after `Bearer `. The webhook receives `cityCode`, `category`, `location`, and a normalized JPEG data URL in `photo`. Forward the image to your configured vision model and return a JSON object with a `description` string of 1 to 1,500 characters. Citizen review is still required before submission. Leave both variables blank to use manual descriptions. Set `N8N_DRAFTS_ENABLED=false` to disable drafting while keeping the webhook configuration.

Import [the CivicLink n8n workflow](n8n/civiclink-photo-draft.json). In the webhook node, select a dedicated Header Auth credential with the header name `Authorization` and value `Bearer <N8N_WEBHOOK_SECRET>`. In the vision node, select your OpenAI credential. Keep execution data storage off for successful, failed, and manual executions so n8n does not store uploaded photos in the execution history. Publish the workflow before adding its production URL to the API configuration.

Use `npm --prefix server test` to run the HTTP flow against test services and execute the database migration in embedded Postgres. A separate check against the real development project's Auth and Storage is needed after setup.

## Enable the Owner Panel

After applying the schema migrations in the intended Supabase project, bootstrap the first owner in the SQL Editor. Replace `OWNER_EMAIL` with an existing, verified Supabase Auth email.

```sql
insert into public.civic_owners (user_id)
select id
from auth.users
where lower(email) = lower('OWNER_EMAIL')
  and email_confirmed_at is not null
on conflict do nothing;
```

Check that the intended user is present in `public.civic_owners`. After signing in, the owner can grant or revoke access to a specific city for any verified account, manage the city and category catalogs, and review recent changes. Cities and categories can be renamed or deactivated while historical complaints keep their references. Owner access and city admin access are separate permissions.

For isolated local testing, use the [isolated local preview](../README.md#run-locally-without-external-accounts). It applies all migrations to an in-memory database with test accounts.
