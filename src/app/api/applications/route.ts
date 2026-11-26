import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';

async function verifyAdminAccess(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return { authorized: false, error: 'Unauthorized' };
  }

  const token = authHeader.slice(7);
  const supabase = await createServerSupabaseClient();

  const { data: { user }, error: userError } = await supabase.auth.getUser(token);
  
  if (userError || !user) {
    return { authorized: false, error: 'Invalid token' };
  }

  const { data: adminUser, error: adminError } = await supabase
    .from('admin_users')
    .select('id')
    .eq('is_active', true)
    .or(`user_id.eq.${user.id},email.ilike.${user.email}`)
    .single();

  if (adminError || !adminUser) {
    return { authorized: false, error: 'Access denied' };
  }

  return { authorized: true, supabase, user };
}

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyAdminAccess(request);
    if (!auth.authorized) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.error === 'Access denied' ? 403 : 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
    const search = searchParams.get('search');
    const page = parseInt(searchParams.get('page') || '1');
    const pageSize = 20;
    const offset = (page - 1) * pageSize;

    let query = auth.supabase!
      .from('ifa_applications')
      .select('*', { count: 'exact' });

    if (status && status !== 'all') {
      query = query.eq('status', status);
    }

    if (search) {
      const searchLike = `%${search}%`;
      query = query.or(
        `full_name.ilike.${searchLike},furigana.ilike.${searchLike},email.ilike.${searchLike},phone.ilike.${searchLike},address.ilike.${searchLike}`
      );
    }

    const { data, error, count } = await query
      .order('created_at', { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (error) {
      console.error('Applications fetch error:', error);
      return NextResponse.json(
        { error: 'Failed to fetch applications' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      status: 'success',
      data,
      total: count || 0,
      page,
      pageSize,
    });
  } catch (error) {
    console.error('Applications GET error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // Validate required fields
    if (!body.full_name || !body.furigana || !body.birth_date || !body.email || !body.phone || !body.address) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      );
    }

    // Validate compliance_agreed
    if (body.compliance_agreed !== true) {
      return NextResponse.json(
        { error: 'Compliance agreement is required' },
        { status: 400 }
      );
    }

    const supabase = await createServerSupabaseClient();

    const { data, error } = await supabase
      .from('ifa_applications')
      .insert({
        full_name: body.full_name.trim(),
        furigana: body.furigana.trim(),
        birth_date: body.birth_date,
        email: body.email.trim().toLowerCase(),
        phone: body.phone.trim(),
        postal_code: body.postal_code?.trim() || null,
        address: body.address.trim(),
        current_affiliation: body.current_affiliation?.trim() || null,
        career_summary: body.career_summary?.trim() || null,
        ifa_type: body.ifa_type || 'general',
        compliance_agreed: true,
        status: 'pending',
        admin_memo: '',
      })
      .select()
      .single();

    if (error) {
      console.error('Application insert error:', error);
      return NextResponse.json(
        { error: 'Failed to submit application' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      status: 'success',
      data: { id: data.id },
    });
  } catch (error) {
    console.error('Applications POST error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
