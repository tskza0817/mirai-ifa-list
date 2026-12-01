import { createHash } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireApplicant } from '@/lib/applicant-server';

export async function POST(request: NextRequest) {
  try {
    const auth = await requireApplicant(request);
    if (auth.error) return auth.error;
    const body: { code?: unknown } = await request.json();
    if (typeof body.code !== 'string' || !/^\d{8}$/.test(body.code)) {
      return NextResponse.json({ error: '確認コードを入力してください。' }, { status: 400 });
    }
    const codeHash = createHash('sha256').update(body.code).digest('hex');
    const { data, error } = await auth.supabase.rpc('claim_applicant_applications', {
      p_email: auth.user.email!.toLowerCase(),
      p_user_id: auth.user.id,
      p_code_hash: codeHash,
    });
    if (error) {
      console.error('Applicant claim error:', error);
      return NextResponse.json({ error: '申請情報を確認できませんでした。' }, { status: 500 });
    }
    if (!data) {
      return NextResponse.json({ error: '確認コードが正しくないか、有効期限が切れています。' }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Applicant claim error:', error);
    return NextResponse.json({ error: '申請情報を確認できませんでした。' }, { status: 500 });
  }
}
