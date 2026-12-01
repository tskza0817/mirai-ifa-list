import { NextRequest, NextResponse } from 'next/server';
import { OWNER_EMAIL, requireAdminOwner } from '@/lib/admin-owner';

/**
 * DELETE /api/admin/users/[id] - 管理者を削除（所有者のみ）
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const auth = await requireAdminOwner(request);
    if (auth.error) return auth.error;
    const supabase = auth.supabase;

    // 削除対象の管理者を取得
    const { data: targetAdmin, error: fetchError } = await supabase
      .from('admin_users')
      .select('id, email, user_id, is_active')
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

    if (targetAdmin.user_id) {
      const { data: linkedApplications, error: linkedError } = await supabase
        .from('ifa_applications').select('id').eq('applicant_user_id', targetAdmin.user_id).limit(1);
      if (linkedError) {
        console.error('Linked application lookup error:', linkedError);
        return NextResponse.json({ error: 'Failed to check linked applications' }, { status: 500 });
      }
      if (linkedApplications.length) {
        return NextResponse.json(
          { error: '申請者アカウントに紐付いている管理者は削除できません。' },
          { status: 409 }
        );
      }
    }

    // 管理者を完全削除
    const { error: deleteError } = await supabase
      .from('admin_users')
      .delete()
      .eq('id', id);

    if (deleteError) {
      console.error('Database error:', deleteError);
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
        const { error: authDeleteError } = await supabase.auth.admin.deleteUser(authUser.id);
        if (authDeleteError) {
          console.error('Auth user deletion error:', authDeleteError);
          return NextResponse.json({ error: '管理者情報は削除されましたが、ログインアカウントを削除できませんでした。' }, { status: 500 });
        }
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

    const auth = await requireAdminOwner(request);
    if (auth.error) return auth.error;
    const supabase = auth.supabase;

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
