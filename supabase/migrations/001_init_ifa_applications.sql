-- Create admin_users table
CREATE TABLE IF NOT EXISTS public.admin_users (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  email text UNIQUE NOT NULL,
  last_name text NOT NULL,
  first_name text NOT NULL,
  company_name text NOT NULL,
  user_id uuid UNIQUE,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

-- Create ifa_applications table
CREATE TABLE IF NOT EXISTS public.ifa_applications (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  full_name text NOT NULL,
  furigana text NOT NULL,
  birth_date date NOT NULL,
  email text NOT NULL,
  phone text NOT NULL,
  postal_code text,
  address text NOT NULL,
  current_affiliation text,
  career_summary text,
  ifa_type text DEFAULT 'general',
  compliance_agreed boolean NOT NULL,
  status text DEFAULT 'pending' CHECK (status IN ('pending', 'reviewing', 'approved', 'rejected', 'on_hold')),
  admin_memo text DEFAULT ''
);

-- Create function to check if user is an active admin
CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM admin_users
    WHERE is_active = true
    AND (
      (user_id IS NOT NULL AND user_id = auth.uid())
      OR (lower(email) = lower(auth.jwt() ->> 'email'))
    )
  );
END;
$$;

-- Enable RLS on admin_users
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

-- RLS policy for admin_users SELECT (allow authenticated users to see only themselves)
CREATE POLICY "admin_users_select_self"
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (
    is_active = true AND (
      (user_id IS NOT NULL AND user_id = auth.uid())
      OR (lower(email) = lower(auth.jwt() ->> 'email'))
    )
  );

-- Enable RLS on ifa_applications
ALTER TABLE public.ifa_applications ENABLE ROW LEVEL SECURITY;

-- RLS policy for ifa_applications INSERT (allow anyone to insert new applications)
CREATE POLICY "ifa_applications_insert"
  ON public.ifa_applications
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'pending' AND compliance_agreed = true
  );

-- RLS policy for ifa_applications SELECT (allow only active admins)
CREATE POLICY "ifa_applications_select"
  ON public.ifa_applications
  FOR SELECT
  TO authenticated
  USING (public.is_active_admin());

-- RLS policy for ifa_applications UPDATE (allow only active admins)
CREATE POLICY "ifa_applications_update"
  ON public.ifa_applications
  FOR UPDATE
  TO authenticated
  USING (public.is_active_admin())
  WITH CHECK (public.is_active_admin());

-- Create trigger function for updated_at
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for ifa_applications
CREATE TRIGGER update_ifa_applications_updated_at
  BEFORE UPDATE ON public.ifa_applications
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Insert initial admin user
INSERT INTO public.admin_users (email, last_name, first_name, company_name)
VALUES ('t-aoki@onefp.co.jp', '青木', '俊和', '株式会社ONE FP')
ON CONFLICT (email) DO UPDATE SET
  last_name = EXCLUDED.last_name,
  first_name = EXCLUDED.first_name,
  company_name = EXCLUDED.company_name,
  is_active = true;
