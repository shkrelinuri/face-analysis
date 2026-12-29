# Accounts and payments

The site works without any of this, and then everything is open. To turn it on you need a Supabase project and a Polar account.

## 1. Database

1. Create a project on supabase.com.
2. Run the files in `supabase/migrations` in order in the SQL editor, or `npx supabase db push`.
3. Under Authentication, turn on Google and enter the client ID and secret from Google Cloud. In Google Cloud, add the callback address that Supabase shows.
4. Under Authentication, URL configuration, set the site URL and add `https://YOUR-SITE/facescore/?signin=1` to the redirect URLs.

Sign-in works from here on, and saving is free. The sign-in button appears by itself once Google is on.

To add celebrities, sign in once and make your own account the owner in the SQL editor: `insert into public.owners select email, id from auth.users where email = 'you@example.com';`. The right belongs to that one account, not to the address. After signing in, the form is at the end of every report.

## 2. Payments

1. Create an organization on polar.sh and add a payout account.
2. Add a one-time product, for example $7.99, and copy its ID.
3. Create an access token with the `checkouts:write` scope.
4. Add a webhook to `https://YOUR-PROJECT.supabase.co/functions/v1/polar-webhook` with the events `order.paid` and `order.refunded`, and copy its secret.

Use sandbox.polar.sh first, and set `POLAR_API_URL` to `https://sandbox-api.polar.sh`.

## 3. Functions

```sh
npx supabase secrets set POLAR_ACCESS_TOKEN=... POLAR_PRODUCT_ID=... POLAR_WEBHOOK_SECRET=... SITE_URL=https://YOUR-SITE/facescore/
npx supabase functions deploy checkout polar-webhook delete-account
```

These secrets belong in Supabase only, never in the code or in `.env` files that get published.

## 4. Site

Build with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for accounts. Add `VITE_PRICE` to start charging, and run a migration that makes `payments_on()` return true. They are safe to be public.

## Tests

```sh
npm test
psql -f tests/database/setup.sql $(printf ' -f %s' supabase/migrations/*.sql) -f tests/database/access.sql -f tests/database/reports.sql -f tests/database/profiles.sql -f tests/database/submissions.sql
```
