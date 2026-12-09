-- LabDrop: Metadata table replacing companion .meta.json files in Supabase Storage
-- Run this in your Supabase SQL Editor (https://supabase.com/dashboard -> SQL Editor)

CREATE TABLE IF NOT EXISTS public.files_metadata (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  size BIGINT NOT NULL DEFAULT 0,
  pin_hash TEXT NOT NULL,
  uploader_name TEXT NOT NULL DEFAULT 'Lab Student',
  comment TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_files_metadata_pin_hash
  ON public.files_metadata (pin_hash);

CREATE INDEX IF NOT EXISTS idx_files_metadata_created_at
  ON public.files_metadata (created_at DESC);

-- Enable Row Level Security; only service_role key (used by backend API) bypasses RLS.
ALTER TABLE public.files_metadata ENABLE ROW LEVEL SECURITY;
