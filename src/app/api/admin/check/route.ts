import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY!;

export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      console.error('[GET /api/admin/check] No authorization header');
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const token = authHeader.slice(7);
    console.log('[GET /api/admin/check] Token received:', token.substring(0, 20) + '...');

    // JWT をデコード
    let userEmail: string | null = null;
    let userId: string | null = null;

    try {
      const parts = token.split('.');
      if (parts.length !== 3) {
        throw new Error('Invalid JWT format');
      }

      const payload = JSON.parse(
        Buffer.from(parts[1], 'base64').toString('utf-8')
      );

      userEmail = payload.email;
      userId = payload.sub;
      console.log('[GET /api/admin/check] Decoded JWT - email:', userEmail, 'userId:', userId);
    } catch (decodeError) {
      console.error('[GET /api/admin/check] JWT decode error:', decodeError);
      return NextResponse.json(
        { error: 'Invalid token format' },
        { status: 401 }
      );
    }

    if (!userEmail) {
      console.error('[GET /api/admin/check] No email in JWT');
      return NextResponse.json(
        { error: 'Invalid token - no email' },
        { status: 401 }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseServiceRole, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    console.log('[GET /api/admin/check] Checking admin status for email:', userEmail);

    // Check if user is an active admin
    const { data: adminUser, error: adminError } = await supabase
      .from('admin_users')
      .select('id, email, last_name, first_name, company_name, is_active')
      .eq('is_active', true)
      .or(`user_id.eq.${userId},email.ilike.${userEmail}`)
      .single();

    if (adminError) {
      console.error('[GET /api/admin/check] Admin query error:', adminError);
    }

    if (!adminUser) {
      console.error('[GET /api/admin/check] Admin not found or inactive - email:', userEmail);
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      );
    }

    console.log('[GET /api/admin/check] Admin verified:', adminUser.email);

    return NextResponse.json({
      status: 'success',
      data: adminUser,
    });
  } catch (error) {
    console.error('[GET /api/admin/check] Internal error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
