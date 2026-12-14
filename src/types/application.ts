export type ApplicationStatus = 'pending' | 'reviewing' | 'approved' | 'rejected' | 'on_hold' | 'terminated';

export interface ApplicationUpdate {
  at: string;
  role: 'applicant' | 'admin' | 'unknown';
  name: string;
}

export type ApplicationUpdateMetadata = Partial<Record<'overall' | 'basic' | 'contact' | 'career' | 'management', ApplicationUpdate>>;

export interface IFAApplication {
  id: string;
  created_at: string;
  updated_at: string;
  update_metadata: ApplicationUpdateMetadata;
  full_name: string;
  furigana: string;
  birth_date: string;
  email: string;
  phone: string;
  postal_code: string | null;
  address: string;
  current_affiliation: string | null;
  career_summary: string | null;
  ifa_type: string;
  compliance_agreed: boolean;
  status: ApplicationStatus;
  admin_memo: string;
}

export interface AdminUser {
  id: string;
  email: string;
  last_name: string;
  first_name: string;
  company_name: string;
  user_id: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ApplicationResponse {
  id: string;
  status: 'success' | 'error';
  message?: string;
  data?: unknown;
}
