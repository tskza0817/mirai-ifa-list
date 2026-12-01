import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

export const OWNER_EMAIL = 't-aoki@onefp.co.jp';

export async function requireAdminOwner(request: NextRequest) {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) {
    return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
  const { data: { user }, error } = await supabase.auth.getUser(authorization.slice(7));
  if (error || !user) {
    return { error: NextResponse.json({ error: 'Invalid authentication token' }, { status: 401 }) };
  }
  if (!user.email_confirmed_at || user.email?.toLowerCase() !== OWNER_EMAIL) {
    return { error: NextResponse.json({ error: 'Only the owner can manage admins' }, { status: 403 }) };
  }

  const { data: owner, error: ownerError } = await supabase
    .from('admin_users')
    .select('id')
    .eq('email', OWNER_EMAIL)
    .eq('is_active', true)
    .maybeSingle();
  if (ownerError) {
    console.error('Owner verification failed:', ownerError);
    return { error: NextResponse.json({ error: 'Owner verification failed' }, { status: 500 }) };
  }
  if (!owner) {
    return { error: NextResponse.json({ error: 'Access denied' }, { status: 403 }) };
  }
  return { supabase };
}
