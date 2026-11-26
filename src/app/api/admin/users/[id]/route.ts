import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseServiceRole = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const OWNER_EMAIL = 't-aoki@onefp.co.jp';

/**
 * DELETE /api/admin/users/[id] - 管理者を削除（所有者のみ）
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    // 認証の確認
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

    // リクエスト者を確認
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

    // 所有者（t-aoki@onefp.co.jp）のみに削除権限を与える
    if (requestingAdminEmail?.toLowerCase() !== OWNER_EMAIL.toLowerCase()) {
      return NextResponse.json(
        { error: 'Only the owner can delete admin users' },
        { status: 403 }
      );
    }

    // 削除対象の管理者を取得
    const { data: targetAdmin, error: fetchError } = await supabase
      .from('admin_users')
      .select('id, email, is_active')
      .eq('id', id)
      .single();

    if (fetchError || !targetAdmin) {
      return NextResponse.json(
        { error: 'Admin user not found' },
        { status: 404 }
      );
    }

    // 所有者自身は削除できない
    if (targetAdmin.email?.toLowerCase() === OWNER_EMAIL.toLowerCase()) {
      return NextResponse.json(
        { error: 'Cannot delete the owner account' },
        { status: 403 }
      );
    }

    // 管理者を無効化（論理削除）
    const { error: updateError } = await supabase
      .from('admin_users')
      .update({ is_active: false })
      .eq('id', id);

    if (updateError) {
      console.error('Database error:', updateError);
      return NextResponse.json(
        { error: 'Failed to delete admin user' },
        { status: 500 }
      );
    }

    // Auth ユーザーも削除
    if (targetAdmin.email) {
      const { data: authUsers } = await supabase.auth.admin.listUsers();
      const authUser = authUsers?.users.find(
        (u) => u.email?.toLowerCase() === targetAdmin.email?.toLowerCase()
      );

      if (authUser) {
        await supabase.auth.admin.deleteUser(authUser.id);
      }
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Admin user deleted successfully',
      },
      { status: 200 }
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
 * PATCH /api/admin/users/[id] - 管理者を無効化（所有者のみ）
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();
    const { is_active } = body;

    // 認証の確認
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

    // リクエスト者を確認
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

    // 所有者（t-aoki@onefp.co.jp）のみに権限を与える
    if (requestingAdminEmail?.toLowerCase() !== OWNER_EMAIL.toLowerCase()) {
      return NextResponse.json(
        { error: 'Only the owner can modify admin users' },
        { status: 403 }
      );
    }

    // 削除対象の管理者を取得
    const { data: targetAdmin, error: fetchError } = await supabase
      .from('admin_users')
      .select('id, email')
      .eq('id', id)
      .single();

    if (fetchError || !targetAdmin) {
      return NextResponse.json(
        { error: 'Admin user not found' },
        { status: 404 }
      );
    }

    // 所有者自身のステータスは変更できない
    if (targetAdmin.email?.toLowerCase() === OWNER_EMAIL.toLowerCase()) {
      return NextResponse.json(
        { error: 'Cannot modify the owner account' },
        { status: 403 }
      );
    }

    // 管理者ステータスを更新
    const { data: updated, error: updateError } = await supabase
      .from('admin_users')
      .update({ is_active })
      .eq('id', id)
      .select()
      .single();

    if (updateError) {
      console.error('Database error:', updateError);
      return NextResponse.json(
        { error: 'Failed to update admin user' },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message: 'Admin user updated successfully',
        admin: {
          id: updated.id,
          email: updated.email,
          is_active: updated.is_active,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
