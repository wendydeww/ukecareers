# UKECareers Operations Tracker 2026/27

Static site on Vercel for the UKECareers team: initiatives, sponsors, team availability, resources and tasks. Data is shared through Supabase.

## Layout

```
public/                 everything Vercel serves (vercel.json: outputDirectory)
  tracker.html          page shell; loads the scripts below in order
  config.js             Supabase URL + anon key (public by design, protected by RLS)
  css/                  tokens.css, base.css, theme.css (theme imports the other two)
  js/sync.js            Supabase auth, versioned saves, realtime, mobile shell
  js/data/*.js          hardcoded seed data: team, initiatives, sponsors, glossary, logos, photos
  js/migrations.js      one-off fixes applied to stored records on load
  js/app.js             state, routing and every page
  assets/img/           static images
supabase/schema.sql     run once in the Supabase SQL editor
supabase/seed.sql       optional initial data
scripts/check.mjs       static checks (referenced files exist, JS parses)
tests/smoke.spec.mjs    loads every page offline and fails on any page error
```

The scripts are plain browser scripts (no build step). They share globals, so load order in `tracker.html` matters: data first, then `migrations.js`, then `app.js`.

## Run locally

```
npm install
npm run dev          # http://localhost:3000/tracker.html
```

Without Supabase access the app runs from the bundled snapshot and the status pill shows "Not connected".

## Checks

```
npm run format       # prettier
npm run check        # static checks
npm test             # Playwright smoke test (first time: npx playwright install chromium)
```

CI runs all three on every pull request.

## Database

Create a Supabase project, run `supabase/schema.sql` (then `seed.sql` if wanted) in the SQL editor, and put the project URL and anon key in `public/config.js`. Never put the service_role key in this repo.
