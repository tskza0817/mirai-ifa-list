ALTER TABLE public.ifa_applications
  ADD COLUMN IF NOT EXISTS update_metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.record_application_update()
RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_role text := current_setting('app.application_actor_role', true);
  actor_name text := current_setting('app.application_actor_name', true);
  changed_basic boolean;
  changed_contact boolean;
  changed_career boolean;
  changed_management boolean;
  entry jsonb;
BEGIN
  NEW.update_metadata := OLD.update_metadata;
  changed_basic := ROW(NEW.full_name, NEW.furigana, NEW.birth_date, NEW.ifa_type, NEW.compliance_agreed)
    IS DISTINCT FROM ROW(OLD.full_name, OLD.furigana, OLD.birth_date, OLD.ifa_type, OLD.compliance_agreed);
  changed_contact := ROW(NEW.email, NEW.phone, NEW.postal_code, NEW.address)
    IS DISTINCT FROM ROW(OLD.email, OLD.phone, OLD.postal_code, OLD.address);
  changed_career := ROW(NEW.current_affiliation, NEW.career_summary)
    IS DISTINCT FROM ROW(OLD.current_affiliation, OLD.career_summary);
  changed_management := ROW(NEW.status, NEW.admin_memo) IS DISTINCT FROM ROW(OLD.status, OLD.admin_memo);

  IF changed_basic OR changed_contact OR changed_career OR changed_management THEN
    IF coalesce(actor_role, '') NOT IN ('applicant', 'admin') OR coalesce(actor_name, '') = '' THEN
      actor_role := 'unknown';
      actor_name := '不明';
    END IF;
    entry := jsonb_build_object('at', now(), 'role', actor_role, 'name', actor_name);
    NEW.update_metadata := jsonb_set(NEW.update_metadata, '{overall}', entry);
    IF changed_basic THEN NEW.update_metadata := jsonb_set(NEW.update_metadata, '{basic}', entry); END IF;
    IF changed_contact THEN NEW.update_metadata := jsonb_set(NEW.update_metadata, '{contact}', entry); END IF;
    IF changed_career THEN NEW.update_metadata := jsonb_set(NEW.update_metadata, '{career}', entry); END IF;
    IF changed_management THEN NEW.update_metadata := jsonb_set(NEW.update_metadata, '{management}', entry); END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS record_ifa_application_update ON public.ifa_applications;
CREATE TRIGGER record_ifa_application_update
  BEFORE UPDATE ON public.ifa_applications
  FOR EACH ROW EXECUTE FUNCTION public.record_application_update();

CREATE OR REPLACE FUNCTION public.update_applicant_application(
  p_application_id uuid, p_user_id uuid, p_values jsonb
)
RETURNS SETOF public.ifa_applications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM set_config('app.application_actor_role', 'applicant', true);
  PERFORM set_config('app.application_actor_name', coalesce(p_values->>'full_name', ''), true);
  RETURN QUERY UPDATE public.ifa_applications AS app SET
    full_name = p_values->>'full_name',
    furigana = p_values->>'furigana',
    birth_date = (p_values->>'birth_date')::date,
    email = p_values->>'email',
    phone = p_values->>'phone',
    postal_code = p_values->>'postal_code',
    address = p_values->>'address',
    current_affiliation = p_values->>'current_affiliation',
    career_summary = p_values->>'career_summary',
    ifa_type = p_values->>'ifa_type'
  WHERE app.id = p_application_id AND app.applicant_user_id = p_user_id
  RETURNING app.*;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_admin_application(
  p_application_id uuid, p_admin_id uuid, p_values jsonb
)
RETURNS SETOF public.ifa_applications
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  admin_name text;
BEGIN
  SELECT concat_ws(' ', last_name, first_name) INTO admin_name
  FROM public.admin_users WHERE id = p_admin_id AND is_active = true;
  IF admin_name IS NULL THEN RAISE EXCEPTION 'Active administrator not found'; END IF;
  PERFORM set_config('app.application_actor_role', 'admin', true);
  PERFORM set_config('app.application_actor_name', admin_name, true);
  RETURN QUERY UPDATE public.ifa_applications AS app SET
    status = CASE WHEN p_values ? 'status' THEN p_values->>'status' ELSE app.status END,
    admin_memo = CASE WHEN p_values ? 'admin_memo' THEN p_values->>'admin_memo' ELSE app.admin_memo END
  WHERE app.id = p_application_id
  RETURNING app.*;
END;
$$;

REVOKE ALL ON FUNCTION public.update_applicant_application(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_admin_application(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_applicant_application(uuid, uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_admin_application(uuid, uuid, jsonb) TO service_role;
