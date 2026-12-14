import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { findActiveAdmin } from '@/lib/active-admin';
import { registerApplicantApplication } from '@/lib/applicant-registration';
import type { ApplicationStatus } from '@/types/application';

const applicationStatuses: ApplicationStatus[] = [
  'pending', 'reviewing', 'approved', 'on_hold', 'rejected', 'terminated',
];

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

  const adminUser = await findActiveAdmin(supabase, user);
  if (!adminUser) {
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

    for (const field of ['full_name', 'furigana', 'email', 'phone', 'address'] as const) {
      const value = searchParams.get(field)?.trim();
      if (value) {
        query = query.ilike(field, `%${value}%`);
      }
    }

    const applicationDate = searchParams.get('application_date');
    if (applicationDate) {
      const start = new Date(`${applicationDate}T00:00:00+09:00`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(applicationDate) ||
          Number.isNaN(start.getTime()) ||
          new Date(start.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10) !== applicationDate) {
        return NextResponse.json({ error: '申請日を確認してください。' }, { status: 400 });
      }
      const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
      query = query.gte('created_at', start.toISOString()).lt('created_at', end.toISOString());
    }

    const [listResult, ...countResults] = await Promise.all([
      query.order('created_at', { ascending: false }).range(offset, offset + pageSize - 1),
      ...[null, ...applicationStatuses].map((item) => {
        let countQuery = auth.supabase!.from('ifa_applications').select('id', { count: 'exact', head: true });
        if (item) countQuery = countQuery.eq('status', item);
        return countQuery;
      }),
    ]);
    const { data, error, count } = listResult;

    if (error || countResults.some((result) => result.error || result.count === null)) {
      console.error('Applications fetch error:', error || countResults.find((result) => result.error)?.error);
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
      counts: {
        all: countResults[0].count,
        ...Object.fromEntries(applicationStatuses.map((status, index) => [status, countResults[index + 1].count])),
      },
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
    const result = await registerApplicantApplication(await request.json());
    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({
      status: 'success',
      data: { id: result.id },
    });
  } catch (error) {
    console.error('Applications POST error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
