CREATE OR REPLACE FUNCTION public.record_bankroll_transaction(
  p_account_id uuid,
  p_type text,
  p_amount numeric,
  p_date timestamptz,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_delta numeric;
  v_stored_amount numeric;
  v_tx public.bankroll_transactions%ROWTYPE;
  v_new_balance numeric;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_type = 'withdrawal' THEN
    v_delta := -abs(p_amount);
    v_stored_amount := abs(p_amount);
  ELSIF p_type = 'deposit' THEN
    v_delta := abs(p_amount);
    v_stored_amount := abs(p_amount);
  ELSE
    v_delta := p_amount;
    v_stored_amount := p_amount;
  END IF;

  UPDATE public.bankroll_accounts
  SET balance = balance + v_delta,
      updated_at = now()
  WHERE id = p_account_id AND user_id = v_uid
  RETURNING balance INTO v_new_balance;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account % not found or unauthorized', p_account_id;
  END IF;

  INSERT INTO public.bankroll_transactions (user_id, account_id, type, amount, date, notes)
  VALUES (v_uid, p_account_id, p_type, v_stored_amount, p_date, p_notes)
  RETURNING * INTO v_tx;

  RETURN jsonb_build_object(
    'transaction', row_to_json(v_tx)::jsonb,
    'newBalance', v_new_balance
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.reconcile_user_account_balances()
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.bankroll_accounts a
  SET balance = COALESCE((
    SELECT SUM(
      CASE
        WHEN t.type = 'withdrawal' THEN -abs(t.amount)
        WHEN t.type = 'deposit' THEN abs(t.amount)
        ELSE t.amount
      END
    )
    FROM public.bankroll_transactions t
    WHERE t.account_id = a.id AND t.user_id = v_uid
  ), 0),
  updated_at = now()
  WHERE a.user_id = v_uid;

  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('id', a.id, 'balance', a.balance))
    FROM public.bankroll_accounts a
    WHERE a.user_id = v_uid
  ), '[]'::jsonb);
END;
$function$;
