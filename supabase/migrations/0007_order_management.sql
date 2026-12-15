-- 0007: member order history, guest order lookup, admin order & fulfillment
-- management.
--
-- Least privilege: no table grants are added. Every read/write goes through
-- SECURITY DEFINER functions executable by service_role only, called from
-- server code that has already authenticated the caller. Admin functions
-- re-check the actor's role inside the database as well.
--
-- Existing payment v1/v2 functions and data are untouched. New order columns
-- have constant defaults, so existing rows are filled without being rewritten.
--
-- NOT YET APPLIED. Apply to Seoul only after explicit approval.

-- ---------------------------------------------------------------------------
-- Columns & tables
-- ---------------------------------------------------------------------------

alter table public.orders
  add column if not exists is_test boolean not null default false,
  add column if not exists fulfillment_status text not null default 'unfulfilled',
  add column if not exists courier text not null default 'cj',
  add column if not exists tracking_number text,
  add column if not exists shipped_at timestamptz,
  add column if not exists delivered_at timestamptz,
  add column if not exists fulfillment_updated_at timestamptz,
  add column if not exists fulfillment_updated_by uuid references auth.users(id) on delete set null;

alter table public.orders
  add constraint orders_fulfillment_status_check
    check (fulfillment_status in ('unfulfilled', 'preparing', 'shipped', 'delivered')),
  add constraint orders_courier_check check (courier in ('cj')),
  add constraint orders_tracking_number_check
    check (tracking_number is null or tracking_number ~ '^[0-9]{10,14}$');

create index if not exists orders_fulfillment_created_at_idx
  on public.orders(fulfillment_status, created_at desc);
create index if not exists orders_created_at_idx
  on public.orders(created_at desc);

create table if not exists public.order_fulfillment_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  actor_role text not null check (actor_role in ('staff', 'admin')),
  from_status text not null,
  to_status text not null,
  tracking_number text,
  created_at timestamptz not null default now()
);
create index if not exists order_fulfillment_events_order_idx
  on public.order_fulfillment_events(order_id, created_at desc);

-- Failed guest lookups, for server-side rate limiting. Holds only hashes.
create table if not exists public.order_lookup_attempts (
  id bigint generated always as identity primary key,
  bucket text not null,
  created_at timestamptz not null default now()
);
create index if not exists order_lookup_attempts_bucket_idx
  on public.order_lookup_attempts(bucket, created_at desc);

alter table public.order_fulfillment_events enable row level security;
alter table public.order_lookup_attempts enable row level security;
revoke all on table public.order_fulfillment_events from public, anon, authenticated;
revoke all on table public.order_lookup_attempts from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helpers (not executable through the API)
-- ---------------------------------------------------------------------------

create or replace function public.mask_name(p text)
returns text language sql immutable set search_path = public as $$
  select case
    when p is null or p = '' then p
    when char_length(p) = 1 then '*'
    when char_length(p) = 2 then left(p, 1) || '*'
    else left(p, 1) || repeat('*', char_length(p) - 2) || right(p, 1)
  end;
$$;

create or replace function public.mask_phone(p text)
returns text language sql immutable set search_path = public as $$
  select case
    when length(regexp_replace(coalesce(p, ''), '\D', '', 'g')) >= 8 then
      left(regexp_replace(p, '\D', '', 'g'), 3) || '-****-' ||
      right(regexp_replace(p, '\D', '', 'g'), 4)
    else '****'
  end;
$$;

create or replace function public.mask_email(p text)
returns text language sql immutable set search_path = public as $$
  select case
    when p is null or position('@' in p) < 2 then '***'
    else left(split_part(p, '@', 1), 2) || '***@' || split_part(p, '@', 2)
  end;
$$;

create or replace function public.escape_like(p text)
returns text language sql immutable set search_path = public as $$
  select replace(replace(replace(p, '\', '\\'), '%', '\%'), '_', '\_');
$$;

create or replace function public.order_staff_role(p_user_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles
  where p_user_id is not null and id = p_user_id and role in ('staff', 'admin');
$$;

create or replace function public.assert_order_staff(p_user_id uuid)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.order_staff_role(p_user_id);
begin
  if v_role is null then
    raise exception 'ORDER_STAFF_REQUIRED' using errcode = '42501';
  end if;
  return v_role;
end;
$$;

create or replace function public.order_items_json(p_order_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'product_slug', i.product_slug,
    'product_name', i.product_name,
    'weight', i.weight,
    'grind', i.grind,
    'unit_price', i.unit_price,
    'quantity', i.quantity,
    'line_total', i.line_total
  ) order by i.created_at, i.id), '[]'::jsonb)
  from public.order_items i
  where i.order_id = p_order_id;
$$;

-- p_mask: guest view (masked contact data, no detailed address or memo).
-- p_staff: adds internal payment and fulfillment history fields.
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
    'staff', case when p_staff then jsonb_build_object(
      'is_test', o.is_test,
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
      ), '[]'::jsonb)
    ) else null end
  )
  from public.orders o
  where o.id = p_order_id;
$$;

-- ---------------------------------------------------------------------------
-- Checkout: mark test-mode orders
-- ---------------------------------------------------------------------------

create or replace function public.create_checkout_order_v2(
  p_order jsonb,
  p_items jsonb,
  p_is_test boolean
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_order_id uuid;
begin
  v_order_id := public.create_checkout_order(p_order, p_items);
  update public.orders
  set is_test = coalesce(p_is_test, true)
  where id = v_order_id;
  return v_order_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Members
-- ---------------------------------------------------------------------------

-- Orders never sent to payment (pending) or failed are not purchases.
create or replace function public.member_list_orders(p_user_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x.j order by x.created_at desc), '[]'::jsonb)
  from (
    select o.created_at, jsonb_build_object(
      'order_number', o.order_number,
      'created_at', o.created_at,
      'status', o.status,
      'payment_status', o.payment_status,
      'fulfillment_status', o.fulfillment_status,
      'courier', o.courier,
      'tracking_number', o.tracking_number,
      'total_amount', o.total_amount,
      'items', public.order_items_json(o.id)
    ) as j
    from public.orders o
    where p_user_id is not null
      and o.user_id = p_user_id
      and o.payment_status not in ('pending', 'failed')
    order by o.created_at desc
    limit 100
  ) x;
$$;

create or replace function public.member_get_order(
  p_user_id uuid,
  p_order_number text
)
returns jsonb language sql stable security definer set search_path = public as $$
  select public.order_detail_json(o.id, false, false)
  from public.orders o
  where p_user_id is not null
    and o.user_id = p_user_id
    and o.order_number = p_order_number
    and o.payment_status not in ('pending', 'failed');
$$;

-- ---------------------------------------------------------------------------
-- Guests (member orders are never returned)
-- ---------------------------------------------------------------------------

-- Right after checkout: the 1-hour lookup cookie proves possession.
create or replace function public.guest_get_order_by_token(
  p_order_number text,
  p_lookup_token_hash text
)
returns jsonb language sql stable security definer set search_path = public as $$
  select public.order_detail_json(o.id, true, false)
  from public.orders o
  where o.user_id is null
    and o.order_number = p_order_number
    and p_lookup_token_hash is not null
    and o.lookup_token_hash = p_lookup_token_hash
    and o.payment_status not in ('pending', 'failed');
$$;

-- Later: order number + orderer phone, with failed-attempt rate limits per
-- client (10 / 15 min) and per order number (5 / 15 min).
create or replace function public.guest_lookup_order(
  p_order_number text,
  p_phone_digits text,
  p_client_hash text
)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_order_id uuid;
  v_order_bucket text := 'order:' || md5(coalesce(p_order_number, ''));
  v_client_bucket text := 'client:' || coalesce(p_client_hash, 'unknown');
begin
  -- Serialize check-and-record per bucket so parallel requests cannot all pass
  -- the count check. Always order bucket first, then client: no lock cycles.
  perform pg_advisory_xact_lock(hashtextextended(v_order_bucket, 7001));
  perform pg_advisory_xact_lock(hashtextextended(v_client_bucket, 7001));

  delete from public.order_lookup_attempts
  where created_at < now() - interval '1 day';

  if (select count(*) from public.order_lookup_attempts
      where bucket = v_client_bucket and created_at > now() - interval '15 minutes') >= 10
     or (select count(*) from public.order_lookup_attempts
         where bucket = v_order_bucket and created_at > now() - interval '15 minutes') >= 5 then
    return jsonb_build_object('state', 'rate_limited');
  end if;

  if p_order_number ~ '^[A-Za-z0-9_-]{6,64}$'
     and p_phone_digits ~ '^01[0-9]{8,9}$' then
    select o.id into v_order_id
    from public.orders o
    where o.order_number = p_order_number
      and o.user_id is null
      and regexp_replace(o.orderer_phone, '\D', '', 'g') = p_phone_digits
      and o.payment_status not in ('pending', 'failed');
  end if;

  if v_order_id is null then
    insert into public.order_lookup_attempts(bucket)
    values (v_client_bucket), (v_order_bucket);
    return jsonb_build_object('state', 'not_found');
  end if;

  return jsonb_build_object(
    'state', 'ok',
    'order', public.order_detail_json(v_order_id, true, false)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff / admin
-- ---------------------------------------------------------------------------

create or replace function public.admin_get_role(p_actor uuid)
returns text language sql stable security definer set search_path = public as $$
  select public.order_staff_role(p_actor);
$$;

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
    select o.*
    from public.orders o
    where (coalesce(p_include_test, false) or not o.is_test)
      and (p_from is null or o.created_at >= (p_from::timestamp at time zone 'Asia/Seoul'))
      and (p_to is null or o.created_at < ((p_to + 1)::timestamp at time zone 'Asia/Seoul'))
      and case coalesce(p_view, 'all')
        when 'new' then o.payment_status = 'paid' and o.fulfillment_status = 'unfulfilled'
        when 'preparing' then o.payment_status in ('paid', 'partially_refunded') and o.fulfillment_status = 'preparing'
        when 'shipped' then o.payment_status in ('paid', 'partially_refunded') and o.fulfillment_status = 'shipped'
        when 'delivered' then o.fulfillment_status = 'delivered'
        when 'cancel' then o.status in ('canceled', 'partially_refunded', 'refunded')
        when 'paid' then o.payment_status in ('paid', 'partially_refunded')
        when 'unpaid' then o.payment_status in ('pending', 'confirming', 'awaiting_deposit', 'failed')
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
        'items', public.order_items_json(r.id)
      ) order by r.created_at desc)
      from (select * from f order by created_at desc limit v_limit offset v_offset) r
    ), '[]'::jsonb)
  into v_total, v_rows;

  return jsonb_build_object('total', v_total, 'orders', v_rows);
end;
$$;

create or replace function public.admin_get_order(
  p_actor uuid,
  p_order_number text
)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := public.assert_order_staff(p_actor);
  v_order_id uuid;
begin
  select id into v_order_id from public.orders where order_number = p_order_number;
  if v_order_id is null then return null; end if;
  return public.order_detail_json(v_order_id, false, true)
    || jsonb_build_object('viewer_role', v_role);
end;
$$;

-- Staff may move fulfillment forward and edit the tracking number; only admin
-- may move it backward. Only paid (or partially refunded) orders can ship.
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
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on function public.mask_name(text) from public, anon, authenticated;
revoke all on function public.mask_phone(text) from public, anon, authenticated;
revoke all on function public.mask_email(text) from public, anon, authenticated;
revoke all on function public.escape_like(text) from public, anon, authenticated;
revoke all on function public.order_staff_role(uuid) from public, anon, authenticated;
revoke all on function public.assert_order_staff(uuid) from public, anon, authenticated;
revoke all on function public.order_items_json(uuid) from public, anon, authenticated;
revoke all on function public.order_detail_json(uuid, boolean, boolean) from public, anon, authenticated;
revoke all on function public.create_checkout_order_v2(jsonb, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.member_list_orders(uuid) from public, anon, authenticated;
revoke all on function public.member_get_order(uuid, text) from public, anon, authenticated;
revoke all on function public.guest_get_order_by_token(text, text) from public, anon, authenticated;
revoke all on function public.guest_lookup_order(text, text, text) from public, anon, authenticated;
revoke all on function public.admin_get_role(uuid) from public, anon, authenticated;
revoke all on function public.admin_order_summary(uuid, boolean) from public, anon, authenticated;
revoke all on function public.admin_list_orders(uuid, text, text, date, date, boolean, integer, integer) from public, anon, authenticated;
revoke all on function public.admin_get_order(uuid, text) from public, anon, authenticated;
revoke all on function public.admin_update_fulfillment(uuid, text, text, text) from public, anon, authenticated;

grant execute on function public.create_checkout_order_v2(jsonb, jsonb, boolean) to service_role;
grant execute on function public.member_list_orders(uuid) to service_role;
grant execute on function public.member_get_order(uuid, text) to service_role;
grant execute on function public.guest_get_order_by_token(text, text) to service_role;
grant execute on function public.guest_lookup_order(text, text, text) to service_role;
grant execute on function public.admin_get_role(uuid) to service_role;
grant execute on function public.admin_order_summary(uuid, boolean) to service_role;
grant execute on function public.admin_list_orders(uuid, text, text, date, date, boolean, integer, integer) to service_role;
grant execute on function public.admin_get_order(uuid, text) to service_role;
grant execute on function public.admin_update_fulfillment(uuid, text, text, text) to service_role;
