import { NextRequest, NextResponse } from 'next/server';
import { applicantFields, requireApplicant } from '@/lib/applicant-server';

export async function GET(request: NextRequest) {
  try {
    const auth = await requireApplicant(request);
    if (auth.error) return auth.error;
    const { supabase, user } = auth;

    const { data, error } = await supabase.from('ifa_applications')
      .select(applicantFields).eq('applicant_user_id', user.id).order('created_at', { ascending: false });
    if (error) {
      console.error('Applicant application lookup error:', error);
      return NextResponse.json({ error: '申請情報を取得できませんでした。' }, { status: 500 });
    }
    return NextResponse.json({ data });
  } catch (error) {
    console.error('Applicant application error:', error);
    return NextResponse.json({ error: '申請情報を取得できませんでした。' }, { status: 500 });
  }
}
