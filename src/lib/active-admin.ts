import type { SupabaseClient, User } from '@supabase/supabase-js';
import { isInternalEmail } from '@/lib/applicant-identity';

export async function findActiveAdmin(supabase: SupabaseClient, user: User) {
  if (!user.email || !user.email_confirmed_at || isInternalEmail(user.email)) return null;

  const fields = 'id, email, last_name, first_name, company_name, is_active';
  const byId = await supabase.from('admin_users')
    .select(fields).eq('is_active', true).eq('user_id', user.id).maybeSingle();
  if (byId.error) throw byId.error;
  if (byId.data) return byId.data;

  const byEmail = await supabase.from('admin_users')
    .select(fields).eq('is_active', true).eq('email', user.email.toLowerCase()).maybeSingle();
  if (byEmail.error) throw byEmail.error;
  return byEmail.data;
}
