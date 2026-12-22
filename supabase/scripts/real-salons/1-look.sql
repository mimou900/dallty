-- STEP 1. Only looks, changes nothing. Shows who stays, who goes, and how much of each.
select 1 as n, 'STAYS: super admin' as what, coalesce(u.email, u.phone, u.id::text) as detail
from auth.users u join public.user_roles r on r.user_id = u.id and r.role = 'super_admin'
union all
select 2, 'GOES: user (' || coalesce((select string_agg(r.role::text, ', ') from public.user_roles r where r.user_id = u.id), 'no role') || ')',
  coalesce(u.email, u.phone, u.id::text) || ', last sign-in ' || coalesce(u.last_sign_in_at::date::text, 'never')
from auth.users u
where not exists (select 1 from public.user_roles r where r.user_id = u.id and r.role = 'super_admin')
union all
select 3, 'GOES: salon' || case when slug like '%demo%' then ' (demo)' else ' (NOT marked demo, check it)' end, name || ', ' || city
from public.businesses
union all select 4, 'GOES: how many', 'bookings: ' || count(*) from public.bookings
union all select 4, 'GOES: how many', 'payments: ' || count(*) from public.payments
union all select 4, 'GOES: how many', 'salon subscription payments: ' || count(*) from public.subscription_payments
union all select 4, 'GOES: how many', 'professionals: ' || count(*) from public.staff
union all select 4, 'GOES: how many', 'reviews: ' || count(*) from public.reviews
order by 1, 2, 3;
