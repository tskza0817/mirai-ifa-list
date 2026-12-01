import { NextRequest, NextResponse } from 'next/server';
import { createApplicantServiceClient } from '@/lib/applicant-server';
import { findActiveAdmin } from '@/lib/active-admin';
import { registerApplicantApplication } from '@/lib/applicant-registration';

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get('authorization');
    if (!authorization?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'ログインしてください。' }, { status: 401 });
    }

    const supabase = createApplicantServiceClient();
    const { data: { user }, error } = await supabase.auth.getUser(authorization.slice(7));
    if (error || !user) {
      return NextResponse.json({ error: 'ログイン情報を確認できませんでした。' }, { status: 401 });
    }
    if (!await findActiveAdmin(supabase, user)) {
      return NextResponse.json({ error: '登録する権限がありません。' }, { status: 403 });
    }

    const result = await registerApplicantApplication(await request.json());
    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ status: 'success', data: { id: result.id } });
  } catch (error) {
    console.error('Admin application POST error:', error);
    return NextResponse.json({ error: '申請を登録できませんでした。' }, { status: 500 });
  }
}
