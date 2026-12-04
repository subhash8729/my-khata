-- My Khata — Cloud Synchronization & Authentication Schema
-- Run this migration in your Supabase SQL Editor or via Supabase CLI.

-- 1. Profiles table (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  account_name text NOT NULL CHECK (char_length(trim(account_name)) BETWEEN 1 AND 80),
  email text NOT NULL,
  password_changed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Parties table (user-owned, soft-deletable via deleted_at tombstone)
CREATE TABLE IF NOT EXISTS public.parties (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  mobile text,
  address text,
  opening_balance numeric(14, 2) NOT NULL DEFAULT 0,
  notes text,
  revision bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_parties_user_updated
  ON public.parties (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_parties_user_active
  ON public.parties (user_id, deleted_at)
  WHERE deleted_at IS NULL;

-- 3. Transactions table (user-owned, linked to party_id, soft-deletable)
CREATE TABLE IF NOT EXISTS public.transactions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  party_id uuid NOT NULL REFERENCES public.parties(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('CREDIT', 'DEBIT')),
  amount numeric(14, 2) NOT NULL CHECK (amount > 0),
  date date NOT NULL,
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 200),
  revision bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_party_date
  ON public.transactions (user_id, party_id, date DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_user_updated
  ON public.transactions (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_transactions_user_active
  ON public.transactions (user_id, deleted_at)
  WHERE deleted_at IS NULL;

-- 4. Deletion Events table (permanent audit trail for date-range deletions)
CREATE TABLE IF NOT EXISTS public.deletion_events (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  party_id uuid NOT NULL REFERENCES public.parties(id) ON DELETE CASCADE,
  party_name text NOT NULL,
  date_from date NOT NULL,
  date_to date NOT NULL,
  deleted_count integer NOT NULL CHECK (deleted_count >= 0),
  total_credit numeric(14, 2) NOT NULL DEFAULT 0,
  total_debit numeric(14, 2) NOT NULL DEFAULT 0,
  net_impact numeric(14, 2) NOT NULL DEFAULT 0,
  balance_before numeric(14, 2) NOT NULL DEFAULT 0,
  balance_after numeric(14, 2) NOT NULL DEFAULT 0,
  deleted_local_date date NOT NULL,
  deleted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_deletion_events_user_party
  ON public.deletion_events (user_id, party_id);

CREATE INDEX IF NOT EXISTS idx_deletion_events_user_deleted
  ON public.deletion_events (user_id, deleted_at DESC);

-- 5. Backend-only OTP storage table (never accessible by anon/authenticated roles)
CREATE TABLE IF NOT EXISTS public.otp_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('signup', 'forgot_password', 'change_password')),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  otp_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  reset_token_hash text,
  reset_token_expires_at timestamptz,
  last_sent_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_otp_codes_lookup
  ON public.otp_codes (lower(email), purpose, created_at DESC);

-- ============================================================
-- Row Level Security (RLS)
-- ============================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deletion_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.otp_codes ENABLE ROW LEVEL SECURITY;

-- Profiles: users can only access their own profile row
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
CREATE POLICY profiles_insert_own ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS profiles_delete_own ON public.profiles;
CREATE POLICY profiles_delete_own ON public.profiles
  FOR DELETE USING (auth.uid() = id);

-- Parties: strict user_id = auth.uid() isolation
DROP POLICY IF EXISTS parties_select_own ON public.parties;
CREATE POLICY parties_select_own ON public.parties
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS parties_insert_own ON public.parties;
CREATE POLICY parties_insert_own ON public.parties
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS parties_update_own ON public.parties;
CREATE POLICY parties_update_own ON public.parties
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS parties_delete_own ON public.parties;
CREATE POLICY parties_delete_own ON public.parties
  FOR DELETE USING (auth.uid() = user_id);

-- Transactions: strict user_id = auth.uid() AND party ownership check
DROP POLICY IF EXISTS transactions_select_own ON public.transactions;
CREATE POLICY transactions_select_own ON public.transactions
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS transactions_insert_own ON public.transactions;
CREATE POLICY transactions_insert_own ON public.transactions
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.parties p
      WHERE p.id = party_id AND p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS transactions_update_own ON public.transactions;
CREATE POLICY transactions_update_own ON public.transactions
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.parties p
      WHERE p.id = party_id AND p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS transactions_delete_own ON public.transactions;
CREATE POLICY transactions_delete_own ON public.transactions
  FOR DELETE USING (auth.uid() = user_id);

-- Deletion Events: strict user_id = auth.uid() AND party ownership check
DROP POLICY IF EXISTS deletion_events_select_own ON public.deletion_events;
CREATE POLICY deletion_events_select_own ON public.deletion_events
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS deletion_events_insert_own ON public.deletion_events;
CREATE POLICY deletion_events_insert_own ON public.deletion_events
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.parties p
      WHERE p.id = party_id AND p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS deletion_events_update_own ON public.deletion_events;
CREATE POLICY deletion_events_update_own ON public.deletion_events
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.parties p
      WHERE p.id = party_id AND p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS deletion_events_delete_own ON public.deletion_events;
CREATE POLICY deletion_events_delete_own ON public.deletion_events
  FOR DELETE USING (auth.uid() = user_id);

-- Note: public.otp_codes has RLS enabled with NO client policies,
-- so anon/authenticated roles have zero access. Only the backend using SUPABASE_SECRET_KEY can read/write it.
