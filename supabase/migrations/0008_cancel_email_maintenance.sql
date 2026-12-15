-- 0008: customer cancel requests, admin full cancellation (Toss), email
-- outbox, pending-order expiry and reconciliation support.
--
-- Same least-privilege model as 0007: no table grants; SECURITY DEFINER
-- functions executable by service_role only. Payment v1/v2 functions are not
-- modified; order/payment status still changes only via sync_toss_payment_v2
-- after re-reading the payment from Toss.
--
-- Replaces 0007's order_detail_json, admin_order_summary, admin_list_orders and
-- admin_update_fulfillment (rollback-0008.sql restores the 0007 versions).
--
-- NOT YET APPLIED. Apply to Seoul only after explicit approval.

-- ---------------------------------------------------------------------------
-- Columns & tables
-- ---------------------------------------------------------------------------

-- Never-attempted orders are marked expired; nothing is deleted.
alter table public.orders add column if not exists expired_at timestamptz;

create table if not exists public.order_cancel_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  requester text not null check (requester in ('member', 'guest')),
  reason text not null check (char_length(reason) between 1 and 500),
  status text not null default 'requested'
    check (status in ('requested', 'rejected', 'completed')),
  admin_note text check (admin_note is null or char_length(admin_note) <= 500),
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists order_cancel_requests_open_uidx
  on public.order_cancel_requests(order_id) where status = 'requested';
create index if not exists order_cancel_requests_order_idx
  on public.order_cancel_requests(order_id, created_at desc);

-- One row per admin cancel attempt. id is also the Toss Idempotency-Key.
create table if not exists public.order_cancellations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  payment_key text not null,
  amount integer not null check (amount > 0),
  reason text not null check (char_length(reason) between 1 and 200),
  status text not null default 'pending'
    check (status in ('pending', 'completed', 'failed')),
  request_id uuid references public.order_cancel_requests(id) on delete set null,
  actor_id uuid references auth.users(id) on delete set null,
  toss_status text,
  error_code text,
  error_message text,
  checks integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
-- At most one in-flight cancellation per order: blocks duplicate cancels.
create unique index if not exists order_cancellations_pending_uidx
  on public.order_cancellations(order_id) where status = 'pending';
create index if not exists order_cancellations_order_idx
  on public.order_cancellations(order_id, created_at desc);

create table if not exists public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  kind text not null check (kind in (
    'order_paid_admin', 'order_paid_customer', 'order_shipped', 'order_canceled'
  )),
  recipient text not null check (recipient ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'failed', 'suppressed', 'dead')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (order_id, kind)
);
create index if not exists email_outbox_due_idx
  on public.email_outbox(status, next_attempt_at);

alter table public.order_cancel_requests enable row level security;
alter table public.order_cancellations enable row level security;
alter table public.email_outbox enable row level security;
revoke all on table public.order_cancel_requests from public, anon, authenticated;
revoke all on table public.order_cancellations from public, anon, authenticated;
revoke all on table public.email_outbox from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Order detail (replaces 0007): adds cancel request / cancellation info
-- ---------------------------------------------------------------------------

create or replace function public.order_detail_json(
  p_order_id uuid,
  p_mask boolean,
  p_staff boolean
)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'order_number', o.order_number,
    'created_at', o.created_at,
    'paid_at', o.paid_at,
    'status', o.status,
    'payment_status', o.payment_status,
    'fulfillment_status', o.fulfillment_status,
    'courier', o.courier,
    'tracking_number', o.tracking_number,
    'shipped_at', o.shipped_at,
    'delivered_at', o.delivered_at,
    'subtotal', o.subtotal,
    'shipping_fee', o.shipping_fee,
    'total_amount', o.total_amount,
    'is_member_order', o.user_id is not null,
    'orderer', jsonb_build_object(
      'name', case when p_mask then public.mask_name(o.orderer_name) else o.orderer_name end,
      'email', case when p_mask then public.mask_email(o.orderer_email) else o.orderer_email end,
      'phone', case when p_mask then public.mask_phone(o.orderer_phone) else o.orderer_phone end
    ),
    'recipient', jsonb_build_object(
      'name', case when p_mask then public.mask_name(o.recipient_name) else o.recipient_name end,
      'phone', case when p_mask then public.mask_phone(o.recipient_phone) else o.recipient_phone end,
      'postal_code', o.postal_code,
      'address_line1', o.address_line1,
      'address_line2', case when p_mask then null else o.address_line2 end,
      'delivery_memo', case when p_mask then null else o.delivery_memo end
    ),
    'items', public.order_items_json(o.id),
    'payment', (
      select jsonb_build_object(
        'method', p.method,
        'status', p.status,
        'approved_at', p.approved_at,
        'receipt_url', p.receipt_url
      ) || case when p_staff then jsonb_build_object(
        'toss_status', p.toss_status,
        'amount', p.amount,
        'failure_code', p.failure_code,
        'failure_message', p.failure_message,
        'confirmation_attempts', p.confirmation_attempts
      ) else '{}'::jsonb end
      from public.payments p
      where p.order_id = o.id
    ),
    'cancel_request', (
      select jsonb_build_object(
        'status', r.status,
        'created_at', r.created_at,
        'resolved_at', r.resolved_at,
        'admin_note', case when r.status = 'rejected' then r.admin_note else null end
      )
      from public.order_cancel_requests r
      where r.order_id = o.id
      order by r.created_at desc
      limit 1
    ),
    'cancel_in_progress', exists (
      select 1 from public.order_cancellations c
      where c.order_id = o.id and c.status = 'pending'
    ),
    'staff', case when p_staff then jsonb_build_object(
      'is_test', o.is_test,
      'expired_at', o.expired_at,
      'fulfillment_updated_at', o.fulfillment_updated_at,
      'events', coalesce((
        select jsonb_agg(jsonb_build_object(
          'from_status', e.from_status,
          'to_status', e.to_status,
          'tracking_number', e.tracking_number,
          'actor_role', e.actor_role,
          'created_at', e.created_at
        ) order by e.created_at desc, e.id desc)
        from public.order_fulfillment_events e
        where e.order_id = o.id
      ), '[]'::jsonb),
      'cancel_requests', coalesce((
        select jsonb_agg(jsonb_build_object(
          'requester', r.requester,
          'reason', r.reason,
          'status', r.status,
          'admin_note', r.admin_note,
          'created_at', r.created_at,
          'resolved_at', r.resolved_at
        ) order by r.created_at desc)
        from public.order_cancel_requests r
        where r.order_id = o.id
      ), '[]'::jsonb),
      'cancellations', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', c.id,
          'amount', c.amount,
          'reason', c.reason,
          'status', c.status,
          'toss_status', c.toss_status,
          'error_code', c.error_code,
          'error_message', c.error_message,
          'created_at', c.created_at,
          'completed_at', c.completed_at
        ) order by c.created_at desc)
        from public.order_cancellations c
        where c.order_id = o.id
      ), '[]'::jsonb)
    ) else null end
  )
  from public.orders o
  where o.id = p_order_id;
$$;

-- ---------------------------------------------------------------------------
-- Customer cancel requests (before shipping only; after shipping customers
-- use the return/refund inquiry channel, statutory withdrawal rights intact)
-- ---------------------------------------------------------------------------

create or replace function public.create_cancel_request(
  p_order_id uuid,
  p_requester text,
  p_reason text
)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_order public.orders%rowtype;
  v_reason text := btrim(left(coalesce(p_reason, ''), 500));
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then return jsonb_build_object('state', 'not_found'); end if;
  if v_reason = '' then return jsonb_build_object('state', 'invalid_reason'); end if;

  if v_order.payment_status <> 'paid' or v_order.status <> 'paid' then
    return jsonb_build_object('state', 'not_cancelable');
  end if;
  if v_order.fulfillment_status in ('shipped', 'delivered') then
    return jsonb_build_object('state', 'shipped');
  end if;
  if exists (select 1 from public.order_cancellations
             where order_id = v_order.id and status = 'pending') then
    return jsonb_build_object('state', 'in_progress');
  end if;
  if exists (select 1 from public.order_cancel_requests
             where order_id = v_order.id and status = 'requested') then
    return jsonb_build_object('state', 'already_requested');
  end if;

  insert into public.order_cancel_requests(order_id, requester, reason)
  values (v_order.id, p_requester, v_reason);
  return jsonb_build_object('state', 'requested');
end;
$$;

create or replace function public.member_request_cancel(
  p_user_id uuid,
  p_order_number text,
  p_reason text
)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_order_id uuid;
begin
  if p_user_id is null then return jsonb_build_object('state', 'not_found'); end if;
  select id into v_order_id from public.orders
  where order_number = p_order_number and user_id = p_user_id;
  if v_order_id is null then return jsonb_build_object('state', 'not_found'); end if;
  return public.create_cancel_request(v_order_id, 'member', p_reason);
end;
$$;

-- Same proof and rate limits as guest_lookup_order (order number + phone).
create or replace function public.guest_request_cancel(
  p_order_number text,
  p_phone_digits text,
  p_client_hash text,
  p_reason text
)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_lookup jsonb := public.guest_lookup_order(p_order_number, p_phone_digits, p_client_hash);
  v_order_id uuid;
begin
  if v_lookup->>'state' <> 'ok' then
    return jsonb_build_object('state', v_lookup->>'state');
  end if;
  select id into v_order_id from public.orders
  where order_number = p_order_number and user_id is null;
  return public.create_cancel_request(v_order_id, 'guest', p_reason);
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin cancellation (admin role only)
-- ---------------------------------------------------------------------------

create or replace function public.assert_order_admin(p_user_id uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if public.order_staff_role(p_user_id) is distinct from 'admin' then
    raise exception 'ORDER_ADMIN_REQUIRED' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.admin_reject_cancel_request(
  p_actor uuid,
  p_order_number text,
  p_note text
)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_note text := btrim(left(coalesce(p_note, ''), 500));
  v_count integer;
begin
  perform public.assert_order_admin(p_actor);
  if v_note = '' then raise exception 'INVALID_NOTE'; end if;
  update public.order_cancel_requests r
  set status = 'rejected', admin_note = v_note, resolved_by = p_actor, resolved_at = now()
  from public.orders o
  where r.order_id = o.id and o.order_number = p_order_number and r.status = 'requested';
  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception 'NO_OPEN_CANCEL_REQUEST'; end if;
  return jsonb_build_object('state', 'rejected');
end;
$$;

-- Records the intent before Toss is called. Returns an existing in-flight
-- cancellation instead of creating a second one (retry with the same
-- Idempotency-Key and reason).
create or replace function public.admin_begin_cancel(
  p_actor uuid,
  p_order_number text,
  p_reason text,
  p_expected_amount integer
)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_existing public.order_cancellations%rowtype;
  v_reason text := btrim(left(coalesce(p_reason, ''), 200));
  v_id uuid;
begin
  perform public.assert_order_admin(p_actor);

  select * into v_order from public.orders where order_number = p_order_number for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;

  select * into v_existing from public.order_cancellations
  where order_id = v_order.id and status = 'pending';
  if found then
    return jsonb_build_object(
      'state', 'in_progress',
      'cancellation_id', v_existing.id,
      'payment_key', v_existing.payment_key,
      'amount', v_existing.amount,
      'reason', v_existing.reason,
      'order_number', v_order.order_number
    );
  end if;

  if v_order.payment_status <> 'paid' or v_order.status <> 'paid' then
    raise exception 'ORDER_NOT_CANCELABLE';
  end if;

  select * into v_payment from public.payments where order_id = v_order.id;
  if not found or v_payment.status <> 'confirmed' or v_payment.toss_status <> 'DONE' then
    raise exception 'ORDER_NOT_CANCELABLE';
  end if;
  if v_payment.method is null or v_payment.method = '가상계좌' then
    raise exception 'CANCEL_METHOD_UNSUPPORTED';
  end if;
  if p_expected_amount is distinct from v_order.total_amount
     or v_payment.amount <> v_order.total_amount then
    raise exception 'CANCEL_AMOUNT_MISMATCH';
  end if;
  if v_reason = '' then raise exception 'INVALID_CANCEL_REASON'; end if;

  insert into public.order_cancellations(
    order_id, payment_key, amount, reason, request_id, actor_id
  ) values (
    v_order.id, v_payment.payment_key, v_order.total_amount, v_reason,
    (select id from public.order_cancel_requests
     where order_id = v_order.id and status = 'requested'),
    p_actor
  ) returning id into v_id;

  return jsonb_build_object(
    'state', 'started',
    'cancellation_id', v_id,
    'payment_key', v_payment.payment_key,
    'amount', v_order.total_amount,
    'reason', v_reason,
    'order_number', v_order.order_number
  );
end;
$$;

-- Called by the server only after re-reading the payment from Toss.
-- p_outcome: completed | failed | pending (still unknown, keep for retry).
create or replace function public.finish_cancellation(
  p_cancellation_id uuid,
  p_outcome text,
  p_toss_status text,
  p_error_code text,
  p_error_message text
)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_c public.order_cancellations%rowtype;
begin
  if p_outcome not in ('completed', 'failed', 'pending') then
    raise exception 'INVALID_OUTCOME';
  end if;
  select * into v_c from public.order_cancellations where id = p_cancellation_id for update;
  if not found then raise exception 'CANCELLATION_NOT_FOUND'; end if;
  if v_c.status <> 'pending' then
    return jsonb_build_object('state', v_c.status, 'changed', false);
  end if;

  update public.order_cancellations
  set status = p_outcome,
      toss_status = p_toss_status,
      error_code = left(p_error_code, 100),
      error_message = left(p_error_message, 500),
      checks = checks + 1,
      updated_at = now(),
      completed_at = case when p_outcome = 'completed' then now() else null end
  where id = v_c.id;

  if p_outcome = 'completed' then
    update public.order_cancel_requests
    set status = 'completed', resolved_by = v_c.actor_id, resolved_at = now()
    where order_id = v_c.order_id and status = 'requested';
  end if;

  return jsonb_build_object('state', p_outcome, 'changed', p_outcome <> 'pending');
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff views (replace 0007)
-- ---------------------------------------------------------------------------

create or replace function public.admin_order_summary(
  p_actor uuid,
  p_include_test boolean
)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.assert_order_staff(p_actor);
  return (
    select jsonb_build_object(
      'new', count(*) filter (where o.payment_status = 'paid' and o.fulfillment_status = 'unfulfilled'),
      'preparing', count(*) filter (where o.payment_status in ('paid', 'partially_refunded') and o.fulfillment_status = 'preparing'),
      'shipped', count(*) filter (where o.payment_status in ('paid', 'partially_refunded') and o.fulfillment_status = 'shipped'),
      'cancel', count(*) filter (where o.status in ('canceled', 'partially_refunded', 'refunded')),
      'cancel_requests', count(*) filter (where exists (
        select 1 from public.order_cancel_requests r
        where r.order_id = o.id and r.status = 'requested')),
      'cancel_pending', count(*) filter (where exists (
        select 1 from public.order_cancellations c
        where c.order_id = o.id and c.status = 'pending')),
      'awaiting_deposit', count(*) filter (where o.payment_status = 'awaiting_deposit'),
      'paid_today', count(*) filter (
        where o.payment_status in ('paid', 'partially_refunded')
          and o.paid_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')
      ),
      'test_orders', (select count(*) from public.orders t where t.is_test)
    )
    from public.orders o
    where coalesce(p_include_test, false) or not o.is_test
  );
end;
$$;

create or replace function public.admin_list_orders(
  p_actor uuid,
  p_view text,
  p_query text,
  p_from date,
  p_to date,
  p_include_test boolean,
  p_limit integer,
  p_offset integer
)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_q text := nullif(btrim(left(coalesce(p_query, ''), 100)), '');
  v_like text;
  v_digits text;
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total bigint;
  v_rows jsonb;
begin
  perform public.assert_order_staff(p_actor);

  if v_q is not null then
    v_like := '%' || public.escape_like(v_q) || '%';
    v_digits := regexp_replace(v_q, '\D', '', 'g');
    if length(v_digits) < 4 then v_digits := null; end if;
  end if;

  with f as (
    select o.*,
      exists (select 1 from public.order_cancel_requests r
              where r.order_id = o.id and r.status = 'requested') as has_cancel_request
    from public.orders o
    where (coalesce(p_include_test, false) or not o.is_test)
      and (p_from is null or o.created_at >= (p_from::timestamp at time zone 'Asia/Seoul'))
      and (p_to is null or o.created_at < ((p_to + 1)::timestamp at time zone 'Asia/Seoul'))
      and case coalesce(p_view, 'all')
        when 'new' then o.payment_status = 'paid' and o.fulfillment_status = 'unfulfilled'
        when 'preparing' then o.payment_status in ('paid', 'partially_refunded') and o.fulfillment_status = 'preparing'
        when 'shipped' then o.payment_status in ('paid', 'partially_refunded') and o.fulfillment_status = 'shipped'
        when 'delivered' then o.fulfillment_status = 'delivered'
        when 'cancel_requested' then exists (
          select 1 from public.order_cancel_requests r
          where r.order_id = o.id and r.status = 'requested')
        when 'cancel' then o.status in ('canceled', 'partially_refunded', 'refunded')
        when 'paid' then o.payment_status in ('paid', 'partially_refunded')
        when 'unpaid' then o.payment_status in ('pending', 'confirming', 'awaiting_deposit', 'failed')
          and o.expired_at is null
        when 'expired' then o.expired_at is not null and o.payment_status = 'pending'
        else true
      end
      and (
        v_q is null
        or o.order_number ilike v_like escape '\'
        or o.orderer_name ilike v_like escape '\'
        or o.recipient_name ilike v_like escape '\'
        or o.orderer_email ilike v_like escape '\'
        or (v_digits is not null and (
          regexp_replace(o.orderer_phone, '\D', '', 'g') like '%' || v_digits || '%'
          or regexp_replace(o.recipient_phone, '\D', '', 'g') like '%' || v_digits || '%'
          or coalesce(o.tracking_number, '') like '%' || v_digits || '%'
        ))
      )
  )
  select
    (select count(*) from f),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'order_number', r.order_number,
        'created_at', r.created_at,
        'orderer_name', r.orderer_name,
        'recipient_name', r.recipient_name,
        'total_amount', r.total_amount,
        'status', r.status,
        'payment_status', r.payment_status,
        'fulfillment_status', r.fulfillment_status,
        'tracking_number', r.tracking_number,
        'is_test', r.is_test,
        'is_member_order', r.user_id is not null,
        'cancel_requested', r.has_cancel_request,
        'expired', r.expired_at is not null and r.payment_status = 'pending',
        'items', public.order_items_json(r.id)
      ) order by r.created_at desc)
      from (select * from f order by created_at desc limit v_limit offset v_offset) r
    ), '[]'::jsonb)
  into v_total, v_rows;

  return jsonb_build_object('total', v_total, 'orders', v_rows);
end;
$$;

-- 0007 behaviour plus: no shipping while a cancel request or cancellation is open.
create or replace function public.admin_update_fulfillment(
  p_actor uuid,
  p_order_number text,
  p_status text,
  p_tracking_number text
)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_steps constant text[] := array['unfulfilled', 'preparing', 'shipped', 'delivered'];
  v_role text := public.assert_order_staff(p_actor);
  v_order public.orders%rowtype;
  v_tracking text;
begin
  if p_status is null or array_position(v_steps, p_status) is null then
    raise exception 'INVALID_FULFILLMENT_STATUS';
  end if;

  select * into v_order
  from public.orders
  where order_number = p_order_number
  for update;

  if not found then raise exception 'ORDER_NOT_FOUND'; end if;

  if v_order.payment_status not in ('paid', 'partially_refunded')
     or v_order.status not in ('paid', 'partially_refunded') then
    raise exception 'ORDER_NOT_SHIPPABLE';
  end if;

  if array_position(v_steps, p_status) > array_position(v_steps, v_order.fulfillment_status)
     and (
       exists (select 1 from public.order_cancel_requests
               where order_id = v_order.id and status = 'requested')
       or exists (select 1 from public.order_cancellations
                  where order_id = v_order.id and status = 'pending')
     ) then
    raise exception 'CANCEL_REQUEST_OPEN';
  end if;

  if array_position(v_steps, p_status) < array_position(v_steps, v_order.fulfillment_status)
     and v_role <> 'admin' then
    raise exception 'FULFILLMENT_REVERT_ADMIN_ONLY';
  end if;

  v_tracking := nullif(regexp_replace(coalesce(p_tracking_number, ''), '[\s-]', '', 'g'), '');
  if v_tracking is not null and v_tracking !~ '^[0-9]{10,14}$' then
    raise exception 'INVALID_TRACKING_NUMBER';
  end if;
  v_tracking := coalesce(v_tracking, v_order.tracking_number);

  if p_status in ('shipped', 'delivered') and v_tracking is null then
    raise exception 'TRACKING_NUMBER_REQUIRED';
  end if;

  if p_status = v_order.fulfillment_status
     and v_tracking is not distinct from v_order.tracking_number then
    return jsonb_build_object(
      'fulfillment_status', v_order.fulfillment_status,
      'tracking_number', v_order.tracking_number,
      'changed', false
    );
  end if;

  update public.orders
  set fulfillment_status = p_status,
      courier = 'cj',
      tracking_number = v_tracking,
      shipped_at = case when p_status in ('shipped', 'delivered') then coalesce(shipped_at, now()) else null end,
      delivered_at = case when p_status = 'delivered' then coalesce(delivered_at, now()) else null end,
      fulfillment_updated_at = now(),
      fulfillment_updated_by = p_actor
  where id = v_order.id;

  insert into public.order_fulfillment_events(
    order_id, actor_id, actor_role, from_status, to_status, tracking_number
  ) values (
    v_order.id, p_actor, v_role, v_order.fulfillment_status, p_status, v_tracking
  );

  return jsonb_build_object(
    'fulfillment_status', p_status,
    'tracking_number', v_tracking,
    'changed', true
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Maintenance: expiry & reconciliation targets
-- ---------------------------------------------------------------------------

-- Marks orders that never reached payment confirmation. Toss can only approve
-- through our confirm API, which records a payments row first; without one,
-- and after Toss's 30-minute window, the order cannot become paid. Minimum
-- age is clamped to 2 hours. Orders with any payments row (confirming,
-- awaiting deposit, ...) are left to Toss reconciliation instead.
create or replace function public.expire_stale_orders(p_min_age_minutes integer)
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  v_count integer;
begin
  update public.orders o
  set expired_at = now()
  where o.payment_status = 'pending'
    and o.status = 'payment_pending'
    and o.expired_at is null
    and o.created_at < now() - make_interval(mins => greatest(coalesce(p_min_age_minutes, 120), 120))
    and not exists (select 1 from public.payments p where p.order_id = o.id);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.list_reconcile_targets(p_limit integer)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'confirming', coalesce((
      select jsonb_agg(jsonb_build_object('order_number', x.order_number, 'payment_key', x.payment_key))
      from (
        select o.order_number, p.payment_key
        from public.payments p join public.orders o on o.id = p.order_id
        where p.status = 'confirming' and p.updated_at < now() - interval '10 minutes'
        order by p.updated_at
        limit least(greatest(coalesce(p_limit, 20), 1), 50)
      ) x
    ), '[]'::jsonb),
    'cancellations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'cancellation_id', x.id, 'payment_key', x.payment_key, 'amount', x.amount,
        'reason', x.reason, 'order_number', x.order_number))
      from (
        select c.id, c.payment_key, c.amount, c.reason, o.order_number
        from public.order_cancellations c join public.orders o on o.id = c.order_id
        where c.status = 'pending' and c.updated_at < now() - interval '2 minutes'
        order by c.updated_at
        limit least(greatest(coalesce(p_limit, 20), 1), 50)
      ) x
    ), '[]'::jsonb)
  );
$$;

-- ---------------------------------------------------------------------------
-- Email outbox
-- ---------------------------------------------------------------------------

-- Customer kinds always go to the orderer email stored on the order.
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

-- Claims due messages (or the given ids) for sending. Retries back off
-- 1 / 5 / 30 / 120 minutes; after 5 attempts or 3 days a message is dead.
create or replace function public.claim_email_outbox(p_limit integer, p_ids uuid[])
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_rows jsonb;
begin
  update public.email_outbox
  set status = 'dead', last_error = coalesce(last_error, 'expired'), updated_at = now()
  where status in ('pending', 'failed')
    and created_at < now() - interval '3 days';

  with c as (
    select e.id
    from public.email_outbox e
    where (p_ids is null or e.id = any(p_ids))
      and (
        (e.status in ('pending', 'failed') and e.next_attempt_at <= now())
        or (e.status = 'sending' and e.locked_until < now())
      )
      and e.attempts < 5
    order by e.next_attempt_at
    limit least(greatest(coalesce(p_limit, 10), 1), 50)
    for update skip locked
  ), u as (
    update public.email_outbox e
    set status = 'sending',
        attempts = e.attempts + 1,
        locked_until = now() + interval '5 minutes',
        next_attempt_at = now() + case e.attempts
          when 0 then interval '1 minute'
          when 1 then interval '5 minutes'
          when 2 then interval '30 minutes'
          else interval '120 minutes'
        end,
        updated_at = now()
    from c
    where e.id = c.id
    returning e.id, e.kind, e.recipient, e.attempts, e.order_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', u.id,
    'kind', u.kind,
    'recipient', u.recipient,
    'attempts', u.attempts,
    'is_test', o.is_test,
    'order', public.order_detail_json(o.id, false, false)
  )), '[]'::jsonb)
  into v_rows
  from u join public.orders o on o.id = u.order_id;

  return v_rows;
end;
$$;

create or replace function public.complete_email_outbox(
  p_id uuid,
  p_status text,
  p_provider_message_id text,
  p_error text
)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if p_status not in ('sent', 'failed', 'suppressed') then
    raise exception 'INVALID_EMAIL_STATUS';
  end if;
  update public.email_outbox
  set status = case when p_status = 'failed' and attempts >= 5 then 'dead' else p_status end,
      provider_message_id = left(p_provider_message_id, 200),
      last_error = left(p_error, 500),
      locked_until = null,
      sent_at = case when p_status = 'sent' then now() else sent_at end,
      updated_at = now()
  where id = p_id and status = 'sending';
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on function public.create_cancel_request(uuid, text, text) from public, anon, authenticated;
revoke all on function public.assert_order_admin(uuid) from public, anon, authenticated;
revoke all on function public.member_request_cancel(uuid, text, text) from public, anon, authenticated;
revoke all on function public.guest_request_cancel(text, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_reject_cancel_request(uuid, text, text) from public, anon, authenticated;
revoke all on function public.admin_begin_cancel(uuid, text, text, integer) from public, anon, authenticated;
revoke all on function public.finish_cancellation(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.expire_stale_orders(integer) from public, anon, authenticated;
revoke all on function public.list_reconcile_targets(integer) from public, anon, authenticated;
revoke all on function public.enqueue_order_email(text, text, text) from public, anon, authenticated;
revoke all on function public.claim_email_outbox(integer, uuid[]) from public, anon, authenticated;
revoke all on function public.complete_email_outbox(uuid, text, text, text) from public, anon, authenticated;
-- create or replace keeps existing ACLs of the replaced 0007 functions.

grant execute on function public.member_request_cancel(uuid, text, text) to service_role;
grant execute on function public.guest_request_cancel(text, text, text, text) to service_role;
grant execute on function public.admin_reject_cancel_request(uuid, text, text) to service_role;
grant execute on function public.admin_begin_cancel(uuid, text, text, integer) to service_role;
grant execute on function public.finish_cancellation(uuid, text, text, text, text) to service_role;
grant execute on function public.expire_stale_orders(integer) to service_role;
grant execute on function public.list_reconcile_targets(integer) to service_role;
grant execute on function public.enqueue_order_email(text, text, text) to service_role;
grant execute on function public.claim_email_outbox(integer, uuid[]) to service_role;
grant execute on function public.complete_email_outbox(uuid, text, text, text) to service_role;
