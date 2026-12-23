-- From the browser, a signed-in person only changes a booking's status and its times. Everything
-- else (customer, salon, branch, specialist, service, price, payment) goes through server
-- functions, which check who is asking and what belongs to whom.
REVOKE UPDATE ON public.bookings FROM anon, authenticated;
GRANT UPDATE (status, starts_at, ends_at) ON public.bookings TO authenticated;
