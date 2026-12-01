ALTER TABLE public.ifa_applications
  ADD COLUMN IF NOT EXISTS applicant_user_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS ifa_applications_applicant_user_id_idx
  ON public.ifa_applications (applicant_user_id);

DROP POLICY IF EXISTS "ifa_applications_insert" ON public.ifa_applications;

CREATE TABLE IF NOT EXISTS public.applicant_setup_requests (
  email text PRIMARY KEY,
  requested_at timestamptz NOT NULL,
  code_hash text,
  expires_at timestamptz,
  attempts integer NOT NULL DEFAULT 0
);
ALTER TABLE public.applicant_setup_requests ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.reserve_applicant_setup(p_email text)
RETURNS boolean LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE reserved text;
BEGIN
  INSERT INTO public.applicant_setup_requests (email, requested_at)
  VALUES (p_email, now())
  ON CONFLICT (email) DO UPDATE SET requested_at = now(), code_hash = NULL, expires_at = NULL, attempts = 0
  WHERE applicant_setup_requests.requested_at < now() - interval '10 minutes'
  RETURNING email INTO reserved;
  RETURN reserved IS NOT NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_applicant_setup(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_applicant_setup(text) TO service_role;

CREATE OR REPLACE FUNCTION public.claim_applicant_applications(p_email text, p_user_id uuid, p_code_hash text)
RETURNS boolean LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE setup public.applicant_setup_requests%ROWTYPE;
BEGIN
  SELECT * INTO setup FROM public.applicant_setup_requests
  WHERE email = p_email FOR UPDATE;
  IF NOT FOUND OR setup.code_hash IS NULL OR setup.expires_at IS NULL OR setup.expires_at <= now() OR setup.attempts >= 5 THEN
    RETURN false;
  END IF;
  IF setup.code_hash <> p_code_hash THEN
    UPDATE public.applicant_setup_requests SET attempts = attempts + 1 WHERE email = p_email;
    RETURN false;
  END IF;
  UPDATE public.ifa_applications SET applicant_user_id = p_user_id
  WHERE email = p_email AND applicant_user_id IS NULL;
  UPDATE public.applicant_setup_requests SET code_hash = NULL, expires_at = NULL WHERE email = p_email;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_applicant_applications(text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_applicant_applications(text, uuid, text) TO service_role;
