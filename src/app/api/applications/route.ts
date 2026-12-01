import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { createApplicantServiceClient } from '@/lib/applicant-server';
import { sendApplicantEmail } from '@/lib/email';
import { generateApplicantPassword, isValidEmail } from '@/lib/validation';
import { findActiveAdmin } from '@/lib/active-admin';
import { applicantAuthEmail, isInternalEmail } from '@/lib/applicant-identity';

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
    const body: Record<string, unknown> = await request.json();

    if (typeof body.full_name !== 'string' || !body.full_name.trim() ||
        typeof body.furigana !== 'string' || !body.furigana.trim() ||
        typeof body.birth_date !== 'string' || !body.birth_date ||
        typeof body.email !== 'string' || !isValidEmail(body.email.trim()) || isInternalEmail(body.email) ||
        typeof body.phone !== 'string' || !body.phone.trim() ||
        typeof body.address !== 'string' || !body.address.trim() ||
        (body.postal_code != null && typeof body.postal_code !== 'string') ||
        (body.current_affiliation != null && typeof body.current_affiliation !== 'string') ||
        (body.career_summary != null && typeof body.career_summary !== 'string') ||
        (body.ifa_type !== 'general' && body.ifa_type !== 'specialist')) {
      return NextResponse.json(
        { error: '入力内容を確認してください。' },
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

    const supabase = createApplicantServiceClient();
    const email = body.email.trim().toLowerCase();
    const { data: existing, error: existingError } = await supabase
      .from('ifa_applications').select('applicant_user_id').eq('email', email).limit(1);
    if (existingError) {
      console.error('Application duplicate check error:', existingError);
      return NextResponse.json({ error: '申請の確認に失敗しました。' }, { status: 500 });
    }
    if (existing.length) {
      const message = existing[0].applicant_user_id
        ? 'このメールアドレスは既に登録されています。マイページからログインしてください。'
        : 'このメールアドレスは既に登録されています。管理者へお問い合わせください。';
      return NextResponse.json({ error: message }, { status: 409 });
    }

    const password = generateApplicantPassword();
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      email: await applicantAuthEmail(email),
      password,
      email_confirm: true,
      app_metadata: { applicant_login_email: email },
    });
    if (authError || !authData.user) {
      if (authError?.code === 'email_exists' || authError?.code === 'user_already_exists') {
        return NextResponse.json({ error: 'このメールアドレスは既に登録されています。マイページからログインしてください。' }, { status: 409 });
      }
      console.error('Applicant account creation error:', authError);
      return NextResponse.json({ error: 'アカウントを作成できませんでした。' }, { status: 500 });
    }
    const userId = authData.user.id;

    const { data, error } = await supabase
      .from('ifa_applications')
      .insert({
        full_name: body.full_name.trim(),
        furigana: body.furigana.trim(),
        birth_date: body.birth_date,
        email,
        phone: body.phone.trim(),
        postal_code: body.postal_code?.trim() || null,
        address: body.address.trim(),
        current_affiliation: body.current_affiliation?.trim() || null,
        career_summary: body.career_summary?.trim() || null,
        ifa_type: body.ifa_type || 'general',
        compliance_agreed: true,
        status: 'pending',
        admin_memo: '',
        applicant_user_id: userId,
      })
      .select()
      .single();

    if (error) {
      const { error: cleanupError } = await supabase.auth.admin.deleteUser(userId);
      if (cleanupError) console.error('Applicant account cleanup error:', cleanupError);
      console.error('Application insert error:', error);
      return NextResponse.json(
        { error: '申請を保存できませんでした。管理者へお問い合わせください。' },
        { status: 500 }
      );
    }

    try {
      const url = `${process.env.NEXT_PUBLIC_APP_URL || 'https://miraiifalist.vercel.app'}/mypage`;
      await sendApplicantEmail(email, 'みらいIFA 申請受付とマイページのご案内',
        `申請を受け付けました。\n受付ID: ${data.id}\n\nマイページ: ${url}\nログインメールアドレス: ${email}\n仮パスワード: ${password}\n\nログイン後、パスワードを変更してください。`);
    } catch (mailError) {
      console.error('Applicant welcome email error:', mailError);
      const { error: deleteError } = await supabase.from('ifa_applications')
        .delete().eq('id', data.id).eq('applicant_user_id', userId);
      if (deleteError) {
        console.error('Application cleanup error:', deleteError);
      } else {
        const { error: cleanupError } = await supabase.auth.admin.deleteUser(userId);
        if (cleanupError) console.error('Applicant account cleanup error:', cleanupError);
      }
      return NextResponse.json({ error: '案内メールを送信できませんでした。管理者へお問い合わせください。' }, { status: 503 });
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
