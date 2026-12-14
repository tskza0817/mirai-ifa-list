import { NextRequest, NextResponse } from 'next/server';
import { applicantFields, requireApplicant } from '@/lib/applicant-server';
import { isValidEmail } from '@/lib/validation';

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireApplicant(request);
    if (auth.error) return auth.error;
    const body: Record<string, unknown> = await request.json();
    if (typeof body.full_name !== 'string' || !body.full_name.trim() ||
        typeof body.furigana !== 'string' || !body.furigana.trim() ||
        typeof body.birth_date !== 'string' || !body.birth_date ||
        typeof body.email !== 'string' || !isValidEmail(body.email.trim()) ||
        typeof body.phone !== 'string' || !body.phone.trim() ||
        typeof body.address !== 'string' || !body.address.trim() ||
        typeof body.postal_code !== 'string' ||
        typeof body.current_affiliation !== 'string' ||
        typeof body.career_summary !== 'string' ||
        (body.ifa_type !== 'general' && body.ifa_type !== 'specialist')) {
      return NextResponse.json({ error: '入力内容を確認してください。' }, { status: 400 });
    }
    const { id } = await params;
    const { data, error } = await auth.supabase.rpc('update_applicant_application', {
      p_application_id: id,
      p_user_id: auth.user.id,
      p_values: {
        full_name: body.full_name.trim(),
        furigana: body.furigana.trim(),
        birth_date: body.birth_date,
        email: body.email.trim().toLowerCase(),
        phone: body.phone.trim(),
        postal_code: body.postal_code.trim() || null,
        address: body.address.trim(),
        current_affiliation: body.current_affiliation.trim() || null,
        career_summary: body.career_summary.trim() || null,
        ifa_type: body.ifa_type,
      },
    })
      .select(applicantFields).maybeSingle();
    if (error) {
      console.error('Applicant application update error:', error);
      return NextResponse.json({ error: '申請情報を更新できませんでした。' }, { status: 500 });
    }
    if (!data) return NextResponse.json({ error: '申請が見つかりません。' }, { status: 404 });
    return NextResponse.json({ data });
  } catch (error) {
    console.error('Applicant application update error:', error);
    return NextResponse.json({ error: '申請情報を更新できませんでした。' }, { status: 500 });
  }
}
