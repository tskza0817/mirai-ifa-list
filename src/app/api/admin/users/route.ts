import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { sendAdminWelcomeEmail } from '@/lib/email';
import {
  generateTempPassword,
  isValidEmail,
  isValidName,
} from '@/lib/validation';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY!;

/**
 * POST /api/admin/users - 新規管理者を追加
 */
export async function POST(request: NextRequest) {
  try {
    // リクエストボディを取得
    const body = await request.json();
    const { email, lastName, firstName, companyName } = body;

    // バリデーション
    if (!email || !isValidEmail(email)) {
      return NextResponse.json(
        { error: 'Invalid email address' },
        { status: 400 }
      );
    }

    if (!lastName || !isValidName(lastName)) {
      return NextResponse.json(
        { error: 'Invalid last name' },
        { status: 400 }
      );
    }

    if (!firstName || !isValidName(firstName)) {
      return NextResponse.json(
        { error: 'Invalid first name' },
        { status: 400 }
      );
    }

    if (!companyName || companyName.trim().length === 0) {
      return NextResponse.json(
        { error: 'Company name is required' },
        { status: 400 }
      );
    }

    // 認証の確認（管理者のみ）
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.substring(7);

    // Service Role で Supabase クライアントを作成
    const supabase = createClient(supabaseUrl, supabaseServiceRole, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    // リクエスト者が有効な管理者か確認
    const { data: userData, error: userError } = await supabase.auth.getUser(
      token
    );

    if (userError || !userData.user) {
      return NextResponse.json(
        { error: 'Invalid authentication token' },
        { status: 401 }
      );
    }

    const requestingAdminEmail = userData.user.email;

    // admin_users テーブルでリクエスト者が有効な管理者か確認
    const { data: adminCheck } = await supabase
      .from('admin_users')
      .select('id, is_active')
      .or(
        `email.eq.${requestingAdminEmail},user_id.eq.${userData.user.id}`
      )
      .eq('is_active', true)
      .single();

    if (!adminCheck) {
      return NextResponse.json(
        { error: 'Only active admins can add users' },
        { status: 403 }
      );
    }

    // 既存ユーザーか確認
    const { data: existingAdmin } = await supabase
      .from('admin_users')
      .select('id, email')
      .eq('email', email.toLowerCase())
      .single();

    if (existingAdmin) {
      return NextResponse.json(
        { error: 'Admin user already exists' },
        { status: 409 }
      );
    }

    // 仮パスワードを生成
    const tempPassword = generateTempPassword();

    // Supabase Auth にユーザーを作成
    const { data: authData, error: authError } = await supabase.auth.admin
      .createUser({
        email: email.toLowerCase(),
        password: tempPassword,
        email_confirm: true, // メール確認済みにする
      });

    if (authError || !authData.user) {
      console.error('Auth error:', authError);
      return NextResponse.json(
        { error: 'Failed to create auth user' },
        { status: 500 }
      );
    }

    // admin_users テーブルに管理者を追加
    const { data: newAdmin, error: dbError } = await supabase
      .from('admin_users')
      .insert({
        email: email.toLowerCase(),
        last_name: lastName.trim(),
        first_name: firstName.trim(),
        company_name: companyName.trim(),
        user_id: authData.user.id,
        is_active: true,
      })
      .select()
      .single();

    if (dbError) {
      // Auth ユーザーは作成されたが、DB ユーザーが作成できなかった場合は Auth ユーザーを削除
      await supabase.auth.admin.deleteUser(authData.user.id);
      console.error('Database error:', dbError);
      return NextResponse.json(
        { error: 'Failed to add admin user' },
        { status: 500 }
      );
    }

    // ウェルカムメールを送信
    const adminDashboardUrl = `${process.env.NEXT_PUBLIC_APP_URL || 'https://miraiifalist.vercel.app'}/admin`;
    await sendAdminWelcomeEmail({
      email: email.toLowerCase(),
      lastName,
      firstName,
      companyName,
      tempPassword,
      adminDashboardUrl,
    });

    // レスポンスを返す（パスワードは含めない）
    return NextResponse.json(
      {
        success: true,
        message: 'Admin user created successfully',
        admin: {
          id: newAdmin.id,
          email: newAdmin.email,
          lastName: newAdmin.last_name,
          firstName: newAdmin.first_name,
          companyName: newAdmin.company_name,
          createdAt: newAdmin.created_at,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * GET /api/admin/users - 全管理者を取得（管理者のみ）
 */
export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      console.error('[GET /api/admin/users] No authorization header');
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.substring(7);
    console.log('[GET /api/admin/users] Token received:', token.substring(0, 20) + '...');

    // JWT をデコード（署名検証なし、ヘッダーと署名を skip）
    let userEmail: string | null = null;
    let userId: string | null = null;

    try {
      const parts = token.split('.');
      if (parts.length !== 3) {
        throw new Error('Invalid JWT format');
      }

      // Payload をデコード
      const payload = JSON.parse(
        Buffer.from(parts[1], 'base64').toString('utf-8')
      );

      userEmail = payload.email;
      userId = payload.sub;
      console.log('[GET /api/admin/users] Decoded JWT - email:', userEmail, 'userId:', userId);
    } catch (decodeError) {
      console.error('[GET /api/admin/users] JWT decode error:', decodeError);
      return NextResponse.json(
        { error: 'Invalid token format' },
        { status: 401 }
      );
    }

    if (!userEmail) {
      console.error('[GET /api/admin/users] No email in JWT');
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

    console.log('[GET /api/admin/users] Checking admin status for email:', userEmail);

    // admin_users テーブルでリクエスト者が有効な管理者か確認
    const { data: adminCheck, error: checkError } = await supabase
      .from('admin_users')
      .select('id, is_active')
      .or(
        `email.ilike.${userEmail},user_id.eq.${userId}`
      )
      .eq('is_active', true)
      .single();

    if (checkError) {
      console.error('[GET /api/admin/users] Admin check error:', checkError);
    }

    if (!adminCheck) {
      console.error('[GET /api/admin/users] Admin not found or inactive - email:', userEmail);
      return NextResponse.json(
        { error: 'Only active admins can view users' },
        { status: 403 }
      );
    }

    console.log('[GET /api/admin/users] Admin verified, fetching all admins');

    // すべての管理者を取得（有効/無効両方）
    const { data: admins, error: dbError } = await supabase
      .from('admin_users')
      .select(
        'id, email, last_name, first_name, company_name, is_active, created_at'
      )
      .order('created_at', { ascending: false });

    if (dbError) {
      console.error('[GET /api/admin/users] DB error:', dbError);
      return NextResponse.json(
        { error: 'Failed to fetch admin users' },
        { status: 500 }
      );
    }

    console.log('[GET /api/admin/users] Successfully fetched', admins?.length || 0, 'admins');

    return NextResponse.json(
      {
        success: true,
        admins: admins || [],
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('[GET /api/admin/users] Internal error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
