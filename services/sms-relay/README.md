# SMS relay

Ooredoo only accepts calls from server addresses it has approved, and Vercel's addresses change.
This small server has one fixed address and passes Dallty's two Ooredoo calls on, nothing else.
Not deployed yet.

    Supabase -> www.dallty.com/auth/sms-hook -> this relay -> api.ooredoo.com

## Set up

Run from this folder. Costs about $5.80 a month: the smallest machine plus the fixed address.

1. `fly apps create dallty-sms-relay`
2. Set the `RELAY_KEY` secret on the app: a random value of 32 characters or more.
3. `fly deploy --ha=false`
4. `fly ips allocate-egress --app dallty-sms-relay -r cdg`, then `fly ips list` shows the address.
5. Send that address to Ooredoo: contact form, subject "Application Access Issue".
6. In Vercel set `OOREDOO_API_BASE_URL` to `https://dallty-sms-relay.fly.dev` and
   `OOREDOO_RELAY_KEY` to the same value as `RELAY_KEY`.

`GET /health` answers `{"ok":true}`. The logs show only the path and the status, never a number,
a code or a key.
