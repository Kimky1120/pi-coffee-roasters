-- 0010: email send-log retention.
-- email_outbox is a send log, not a statutory transaction record (orders,
-- payments and cancellations are untouched).
--   * 30 days after a final state (sent / suppressed / dead): recipient
--     address and error text are removed.
--   * 365 days after creation: final rows (no personal data left) are deleted.
--   * Duplicate guard: no email is queued for orders older than 364 days, so a
--     deleted history row can never be re-created for an existing order
--     (every row of an order created within 364 days is younger than 365 days).

alter table public.email_outbox alter column recipient drop not null;
alter table public.email_outbox drop constraint if exists email_outbox_recipient_check;
alter table public.email_outbox add constraint email_outbox_recipient_check
  check (recipient is null or recipient ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');
alter table public.email_outbox add column if not exists redacted_at timestamptz;

create or replace function public.enqueue_order_email(
  p_order_number text,
  p_kind text,
  p_admin_recipient text
)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_order public.orders%rowtype;
  v_recipient text;
  v_id uuid;
begin
  select * into v_order from public.orders where order_number = p_order_number;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  -- Send history of older orders may already be deleted: never re-send.
  if v_order.created_at < now() - interval '364 days' then
    return null;
  end if;
  v_recipient := case when p_kind = 'order_paid_admin' then p_admin_recipient else v_order.orderer_email end;
  if v_recipient is null or v_recipient !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return null;
  end if;
  insert into public.email_outbox(order_id, kind, recipient)
  values (v_order.id, p_kind, lower(v_recipient))
  on conflict (order_id, kind) do nothing
  returning id into v_id;
  return v_id;
end;
$$;

-- Fixed periods (no arguments) so a caller cannot shorten them.
create or replace function public.purge_email_outbox()
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_expired integer;
  v_redacted integer;
  v_deleted integer;
begin
  -- Same rule as claim_email_outbox: unsent after 3 days = final failure.
  update public.email_outbox
  set status = 'dead', last_error = coalesce(last_error, 'expired'), locked_until = null, updated_at = now()
  where status in ('pending', 'failed') and created_at < now() - interval '3 days';
  get diagnostics v_expired = row_count;

  update public.email_outbox
  set recipient = null, last_error = null, redacted_at = now()
  where status in ('sent', 'suppressed', 'dead')
    and redacted_at is null
    and updated_at < now() - interval '30 days';
  get diagnostics v_redacted = row_count;

  delete from public.email_outbox
  where status in ('sent', 'suppressed', 'dead')
    and created_at < now() - interval '365 days';
  get diagnostics v_deleted = row_count;

  return jsonb_build_object('expired', v_expired, 'redacted', v_redacted, 'deleted', v_deleted);
end;
$$;

revoke all on function public.purge_email_outbox() from public, anon, authenticated;
grant execute on function public.purge_email_outbox() to service_role;
