# Code structure

Where code lives, and the few rules that keep it that way.

```
src/
  routes/          One file per page. Reads the address, picks the feature pieces, nothing more.
  features/        One folder per part of the product:
    auth  account  booking  business  search  desk (the salon's own screens)
    payments  subscriptions  notifications  platform (Dallty's own admin)
  components/      Looks only, no business rules
    ui/              buttons, dialogs, inputs
    shared/          header, footer, phone field and other pieces several features use
    icons/           the one icon set
  lib/             Small helpers that know nothing about salons
    server/          the same, for the server only: rate limits, database errors, webhooks
  integrations/    The Supabase clients and the generated database types
locales/           Every text, in en, fr and ar
supabase/          Database migrations (never edit an old one, add a new one)
```

## Inside a feature

```
features/booking/
  components/                 React components
  use-booking-hold.ts         React hooks, one concern each
  booking-errors.ts           Plain logic
  booking-errors.test.ts      Its test, next to it
  api/*.functions.ts          What the browser may call on the server
  server/*.server.ts          Private server code
```

- **`api/` is the public door.** Each function there checks who is asking and validates its input
  before doing anything. Export only server functions and types from these files.
- **`server/` never reaches the browser.** The build stops if a component imports from it. Server
  functions load it with `await import(...)` inside their handler.
- **Features may use each other**, but never a page. ESLint enforces this.
- **No loops**: two files never import each other. Move the shared part to a third file.

## Adding a feature

1. Create `src/features/<name>/` with the folders above that you need.
2. Put the rules in plain files and test them.
3. Put the server functions in `api/`, and anything they share in `server/`.
4. Add a thin page in `src/routes/`.
5. Add the texts to `locales/en`, `fr` and `ar`.
6. Run `npm run check`, then look at it in a browser, on a phone size and in Arabic.

## A phone app later

A phone app can use the same Supabase database, sign-in and security rules. Two things to know:

- Plain logic files (no React, no `window`) can be shared as they are.
- Functions in `api/` are called through TanStack Start and are not a public web API. The ones the
  app needs (holding and confirming a booking first) will need a small `/api` route that calls the
  same `server/` code. That is why the real work sits in `server/` and not in `api/`.
