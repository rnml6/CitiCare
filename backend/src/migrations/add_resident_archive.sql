-- Archive in place so all health records retain their existing resident ID.
-- Run in the Supabase SQL Editor before deploying the archive feature.
ALTER TABLE public.residents
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS residents_archived_at_idx
  ON public.residents (archived_at DESC)
  WHERE archived_at IS NOT NULL;
