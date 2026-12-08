-- The browser confirms a payment first (method unknown, null) and the webhook
-- arrives second with the real method. The second call used to return
-- 'already_recorded' and drop the method. Now it fills in a missing method
-- (never overwrites one) when the payment id matches the recorded payment.

create or replace function public.mark_purchase_paid(order_id text, payment_id text, method text)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_status text;
  v_constraint text;
begin
  select p.id, p.status into v_id, v_status
    from public.purchases p
    where p.razorpay_order_id = mark_purchase_paid.order_id
    for update;

  if v_id is null then
    return 'unknown_order';
  end if;
  if v_status in ('paid', 'duplicate') then
    update public.purchases p
      set method = coalesce(p.method, mark_purchase_paid.method)
      where p.id = v_id and p.razorpay_payment_id = mark_purchase_paid.payment_id;
    return 'already_recorded';
  end if;

  begin
    update public.purchases p
      set status = 'paid',
          razorpay_payment_id = mark_purchase_paid.payment_id,
          method = mark_purchase_paid.method,
          paid_at = now(),
          receipt_no = public.format_code('CL', nextval('public.receipt_no_seq'))
      where p.id = v_id;
    return 'paid';
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint is distinct from 'purchases_one_paid_per_user' then
      raise;
    end if;
  end;

  update public.purchases p
    set status = 'duplicate',
        razorpay_payment_id = mark_purchase_paid.payment_id,
        method = mark_purchase_paid.method,
        paid_at = now()
    where p.id = v_id;
  return 'duplicate';
end;
$$;

revoke execute on function public.mark_purchase_paid(text, text, text) from public, anon, authenticated;
grant  execute on function public.mark_purchase_paid(text, text, text) to service_role;
