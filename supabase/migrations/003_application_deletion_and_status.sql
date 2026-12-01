ALTER TABLE public.ifa_applications
  DROP CONSTRAINT IF EXISTS ifa_applications_status_check;

ALTER TABLE public.ifa_applications
  ADD CONSTRAINT ifa_applications_status_check
  CHECK (status IN ('pending', 'reviewing', 'approved', 'rejected', 'on_hold', 'terminated'));

CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS boolean LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN coalesce(lower(auth.jwt() ->> 'email'), '') NOT LIKE '%@applicant.invalid'
    AND EXISTS (
      SELECT 1 FROM public.admin_users
      WHERE is_active = true
      AND (
        (user_id IS NOT NULL AND user_id = auth.uid())
        OR lower(email) = lower(auth.jwt() ->> 'email')
      )
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_applicant_application(p_application_id uuid)
RETURNS text LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  applicant_id uuid;
  applicant_email text;
BEGIN
  SELECT applicant_user_id INTO applicant_id
  FROM public.ifa_applications
  WHERE id = p_application_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 'not_found';
  END IF;

  IF applicant_id IS NOT NULL THEN
    SELECT email INTO applicant_email FROM auth.users
    WHERE id = applicant_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Linked applicant account not found';
    END IF;

    LOCK TABLE public.admin_users IN SHARE MODE;
    IF EXISTS (
      SELECT 1 FROM public.admin_users
      WHERE user_id = applicant_id OR lower(email) = lower(applicant_email)
    ) THEN
      RETURN 'admin_account';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.ifa_applications
      WHERE applicant_user_id = applicant_id AND id <> p_application_id
    ) THEN
      RETURN 'shared_account';
    END IF;
  END IF;

  DELETE FROM public.ifa_applications WHERE id = p_application_id;
  IF applicant_id IS NOT NULL THEN
    DELETE FROM auth.users WHERE id = applicant_id;
  END IF;
  RETURN 'deleted';
END;
$$;

REVOKE ALL ON FUNCTION public.delete_applicant_application(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_applicant_application(uuid) TO service_role;
