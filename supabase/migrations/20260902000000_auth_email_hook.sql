-- Sign-in emails: Supabase Auth calls send_auth_email, which signs the event and
-- posts it to Dallty's own /auth/email-hook. The signing secret is made here and
-- stays in the vault, so nobody ever has to copy it between dashboards.
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'auth_email_hook_secret') THEN
    PERFORM vault.create_secret(
      'whsec_' || replace(encode(extensions.gen_random_bytes(32), 'base64'), chr(10), ''),
      'auth_email_hook_secret',
      'Signs auth events sent to https://www.dallty.com/auth/email-hook'
    );
  END IF;
END $$;

-- Read by the site's server only.
CREATE OR REPLACE FUNCTION public.get_auth_email_hook_secret()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'auth_email_hook_secret';
$$;
REVOKE ALL ON FUNCTION public.get_auth_email_hook_secret() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_auth_email_hook_secret() TO service_role;

CREATE OR REPLACE FUNCTION public.send_auth_email(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  secret text := public.get_auth_email_hook_secret();
  msg_id text := 'msg_' || gen_random_uuid();
  ts text := floor(extract(epoch FROM clock_timestamp()))::bigint::text;
BEGIN
  IF secret IS NULL THEN
    RETURN jsonb_build_object('error', jsonb_build_object(
      'http_code', 500, 'message', 'Email signing secret is missing'));
  END IF;

  PERFORM net.http_post(
    url := 'https://www.dallty.com/auth/email-hook',
    body := event,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'webhook-id', msg_id,
      'webhook-timestamp', ts,
      'webhook-signature', 'v1,' || encode(
        extensions.hmac(
          convert_to(msg_id || '.' || ts || '.' || event::text, 'UTF8'),
          decode(substr(secret, 7), 'base64'),
          'sha256'
        ), 'base64')
    ),
    timeout_milliseconds := 15000
  );
  RETURN '{}'::jsonb;
END;
$$;
REVOKE ALL ON FUNCTION public.send_auth_email(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_auth_email(jsonb) TO supabase_auth_admin;
