-- 0009: scheduled purge of guest lookup / cancel rate-limit records.
-- Deletes only public.order_lookup_attempts (keyed IP pseudonyms and hashed
-- order buckets). Orders, payments, cancellations and email records are untouched.
-- The age is clamped to at least 60 minutes so active 15-minute limit windows
-- can never be cleared by a bad argument.

create or replace function public.purge_order_lookup_attempts(p_older_than_minutes integer)
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  v_count integer;
begin
  delete from public.order_lookup_attempts
  where created_at < now() - make_interval(mins => greatest(coalesce(p_older_than_minutes, 1440), 60));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.purge_order_lookup_attempts(integer) from public, anon, authenticated;
grant execute on function public.purge_order_lookup_attempts(integer) to service_role;
