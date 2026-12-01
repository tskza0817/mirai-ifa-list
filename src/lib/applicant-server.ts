import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

export const applicantFields = 'id, created_at, updated_at, full_name, furigana, birth_date, email, phone, postal_code, address, current_affiliation, career_summary, ifa_type, status';

export function createApplicantServiceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

export async function requireApplicant(request: NextRequest) {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) {
    return { error: NextResponse.json({ error: 'ログインしてください。' }, { status: 401 }) };
  }
  const supabase = createApplicantServiceClient();
  const { data: { user }, error } = await supabase.auth.getUser(authorization.slice(7));
  if (error || !user?.email || !user.email_confirmed_at) {
    return { error: NextResponse.json({ error: 'ログイン情報を確認できませんでした。' }, { status: 401 }) };
  }
  return { supabase, user };
}
