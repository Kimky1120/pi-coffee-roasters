-- v2 payment RPCs: block stale/out-of-order Toss status from overwriting a
-- newer state (e.g. a late DONE re-marking a CANCELED order as paid, or a late
-- IN_PROGRESS downgrading a paid order). v1 functions are left untouched so the
-- currently deployed code keeps working until it is switched to v2.
--
-- NOT YET APPLIED. Apply to Seoul only after explicit approval.

create or replace function public.toss_status_rank(p_status text)
returns integer
language sql
immutable
set search_path = public
as $$
  select case p_status
    when 'READY' then 0
    when 'IN_PROGRESS' then 0
    when 'WAITING_FOR_DEPOSIT' then 1
    when 'DONE' then 2
    when 'PARTIAL_CANCELED' then 3
    when 'CANCELED' then 4
    when 'ABORTED' then 5
    when 'EXPIRED' then 5
    else -1
  end;
$$;

-- Whether a payment currently in p_current may move to p_next.
create or replace function public.toss_status_transition_allowed(
  p_current text,
  p_next text,
  p_method text
)
returns boolean
language sql
immutable
set search_path = public
as $$
  select case
    when public.toss_status_rank(p_next) < 0 then false
    when p_current is null or p_current = p_next then true
    when public.toss_status_rank(p_current) <= 0 then true
    -- awaiting deposit -> deposited / canceled / expired
    when p_current = 'WAITING_FOR_DEPOSIT' then p_next in ('DONE', 'CANCELED', 'EXPIRED', 'ABORTED')
    -- paid -> (partial) cancel; virtual-account deposit reversal returns to waiting
    when p_current = 'DONE' then p_next in ('PARTIAL_CANCELED', 'CANCELED')
      or (p_next = 'WAITING_FOR_DEPOSIT' and p_method = '가상계좌')
    when p_current = 'PARTIAL_CANCELED' then p_next = 'CANCELED'
    -- CANCELED / ABORTED / EXPIRED are terminal
    else false
  end;
$$;

create or replace function public.claim_payment_confirmation_v2(
  p_order_number text,
  p_payment_key text,
  p_amount integer,
  p_lookup_token_hash text,
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
begin
  select * into v_order
  from public.orders
  where order_number = p_order_number
  for update;

  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.total_amount <> p_amount then raise exception 'AMOUNT_MISMATCH'; end if;
  if not (
    (p_user_id is not null and v_order.user_id = p_user_id)
    or v_order.lookup_token_hash = p_lookup_token_hash
  ) then
    raise exception 'ORDER_ACCESS_DENIED';
  end if;

  if v_order.status in ('canceled', 'refunded', 'partially_refunded') then
    raise exception 'ORDER_NOT_PAYABLE';
  end if;

  if v_order.payment_status = 'paid' then
    select * into v_payment from public.payments where order_id = v_order.id;
    if v_payment.payment_key = p_payment_key then
      return jsonb_build_object('state', 'already_confirmed');
    end if;
    raise exception 'ORDER_ALREADY_PAID';
  end if;

  insert into public.payments(order_id, payment_key, amount)
  values (v_order.id, p_payment_key, p_amount)
  on conflict (order_id) do nothing;

  select * into v_payment
  from public.payments
  where order_id = v_order.id
  for update;

  if v_payment.payment_key <> p_payment_key then
    raise exception 'PAYMENT_KEY_MISMATCH';
  end if;

  if v_payment.status in ('confirmed', 'awaiting_deposit') then
    return jsonb_build_object('state', 'already_confirmed');
  end if;

  if v_payment.status in ('canceled', 'partially_refunded', 'refunded') then
    raise exception 'ORDER_NOT_PAYABLE';
  end if;

  if v_payment.status = 'confirming'
     and v_payment.confirmation_attempts > 1
     and v_payment.updated_at > now() - interval '30 seconds' then
    return jsonb_build_object('state', 'processing');
  end if;

  update public.payments
  set status = 'confirming',
      confirmation_attempts = confirmation_attempts + 1,
      failure_code = null,
      failure_message = null
  where id = v_payment.id;

  update public.orders
  set payment_status = 'confirming'
  where id = v_order.id;

  return jsonb_build_object(
    'state', 'claimed',
    'idempotency_key', v_order.confirm_idempotency_key::text
  );
end;
$$;

create or replace function public.sync_toss_payment_v2(
  p_order_number text,
  p_payment_key text,
  p_amount integer,
  p_toss_status text,
  p_method text,
  p_approved_at timestamptz,
  p_receipt_url text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_payment_status text;
  v_order_status text;
begin
  if public.toss_status_rank(p_toss_status) < 0 then
    raise exception 'UNKNOWN_TOSS_STATUS';
  end if;

  select * into v_order
  from public.orders
  where order_number = p_order_number
  for update;

  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.total_amount <> p_amount then raise exception 'AMOUNT_MISMATCH'; end if;

  select * into v_payment
  from public.payments
  where order_id = v_order.id
  for update;

  if found and v_payment.payment_key <> p_payment_key then
    raise exception 'PAYMENT_KEY_MISMATCH';
  end if;

  -- Stale or out-of-order status: keep the newer state, report it unchanged.
  if found and not public.toss_status_transition_allowed(
    v_payment.toss_status, p_toss_status, coalesce(p_method, v_payment.method)
  ) then
    return v_order.status;
  end if;

  case p_toss_status
    when 'DONE' then
      v_payment_status := 'confirmed';
      v_order_status := 'paid';
    when 'WAITING_FOR_DEPOSIT' then
      v_payment_status := 'awaiting_deposit';
      v_order_status := 'awaiting_deposit';
    when 'CANCELED' then
      v_payment_status := 'canceled';
      v_order_status := 'canceled';
    when 'PARTIAL_CANCELED' then
      v_payment_status := 'partially_refunded';
      v_order_status := 'partially_refunded';
    when 'ABORTED', 'EXPIRED' then
      v_payment_status := 'failed';
      v_order_status := 'payment_failed';
    else
      v_payment_status := 'confirming';
      v_order_status := 'payment_pending';
  end case;

  insert into public.payments(
    order_id, payment_key, amount, status, toss_status,
    method, approved_at, receipt_url
  ) values (
    v_order.id, p_payment_key, p_amount, v_payment_status, p_toss_status,
    p_method, p_approved_at, p_receipt_url
  )
  on conflict (order_id) do update
  set status = excluded.status,
      toss_status = excluded.toss_status,
      method = coalesce(excluded.method, public.payments.method),
      approved_at = coalesce(excluded.approved_at, public.payments.approved_at),
      receipt_url = coalesce(excluded.receipt_url, public.payments.receipt_url),
      failure_code = null,
      failure_message = null
  where public.payments.payment_key = excluded.payment_key;

  if not found then raise exception 'PAYMENT_KEY_MISMATCH'; end if;

  update public.orders
  set status = v_order_status,
      payment_status = case v_payment_status
        when 'confirmed' then 'paid'
        when 'confirming' then 'confirming'
        else v_payment_status
      end,
      paid_at = case
        when p_toss_status = 'DONE' then coalesce(p_approved_at, paid_at, now())
        else paid_at
      end
  where id = v_order.id;

  return v_order_status;
end;
$$;

revoke all on function public.toss_status_rank(text) from public, anon, authenticated;
revoke all on function public.toss_status_transition_allowed(text, text, text) from public, anon, authenticated;
revoke all on function public.claim_payment_confirmation_v2(text, text, integer, text, uuid) from public, anon, authenticated;
revoke all on function public.sync_toss_payment_v2(text, text, integer, text, text, timestamptz, text) from public, anon, authenticated;

grant execute on function public.toss_status_rank(text) to service_role;
grant execute on function public.toss_status_transition_allowed(text, text, text) to service_role;
grant execute on function public.claim_payment_confirmation_v2(text, text, integer, text, uuid) to service_role;
grant execute on function public.sync_toss_payment_v2(text, text, integer, text, text, timestamptz, text) to service_role;
