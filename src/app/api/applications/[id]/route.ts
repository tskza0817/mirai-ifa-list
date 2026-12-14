import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createApplicantServiceClient } from '@/lib/applicant-server';
import { findActiveAdmin } from '@/lib/active-admin';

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

  return { authorized: true, supabase, user, adminUser };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyAdminAccess(request);
    if (!auth.authorized) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.error === 'Access denied' ? 403 : 401 }
      );
    }

    const { id } = await params;

    const { data, error } = await auth.supabase!
      .from('ifa_applications')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'Application not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      status: 'success',
      data,
    });
  } catch (error) {
    console.error('Application detail GET error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await verifyAdminAccess(request);
    if (!auth.authorized) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.error === 'Access denied' ? 403 : 401 }
      );
    }

    const { id } = await params;
    const body = await request.json();
    const updateData: { status?: string; admin_memo?: string } = {};

    if (body.status !== undefined) {
      updateData.status = body.status;
    }
    if (body.admin_memo !== undefined) {
      updateData.admin_memo = body.admin_memo;
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { error: 'No fields to update' },
        { status: 400 }
      );
    }

    const { data, error } = await createApplicantServiceClient()
      .rpc('update_admin_application', {
        p_application_id: id,
        p_admin_id: auth.adminUser!.id,
        p_values: updateData,
      })
      .select()
      .single();

    if (error) {
      console.error('Application update error:', error);
      return NextResponse.json(
        { error: 'Failed to update application' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      status: 'success',
      data,
    });
  } catch (error) {
    console.error('Application detail PATCH error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authorization = request.headers.get('authorization');
    if (!authorization?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'ログインしてください。' }, { status: 401 });
    }

    const supabase = createApplicantServiceClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser(authorization.slice(7));
    if (userError || !user) {
      return NextResponse.json({ error: 'ログイン情報を確認できませんでした。' }, { status: 401 });
    }
    if (!await findActiveAdmin(supabase, user)) {
      return NextResponse.json({ error: '削除する権限がありません。' }, { status: 403 });
    }

    const { id } = await params;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return NextResponse.json({ error: '申請IDが正しくありません。' }, { status: 400 });
    }

    const { data, error } = await supabase.rpc('delete_applicant_application', { p_application_id: id });
    if (error) {
      console.error('Application delete error:', error);
      return NextResponse.json({ error: '申請情報を削除できませんでした。' }, { status: 500 });
    }
    if (data === 'not_found') {
      return NextResponse.json({ error: '申請が見つかりません。' }, { status: 404 });
    }
    if (data === 'admin_account') {
      return NextResponse.json({ error: '管理者と共用しているアカウントは削除できません。' }, { status: 409 });
    }
    if (data === 'shared_account') {
      return NextResponse.json({ error: '他の申請に紐付いているアカウントは削除できません。システム管理者へお問い合わせください。' }, { status: 409 });
    }
    if (data !== 'deleted') {
      console.error('Unexpected application delete result:', data);
      return NextResponse.json({ error: '申請情報を削除できませんでした。' }, { status: 500 });
    }
    return NextResponse.json({ status: 'success' });
  } catch (error) {
    console.error('Application delete error:', error);
    return NextResponse.json({ error: '申請情報を削除できませんでした。' }, { status: 500 });
  }
}
