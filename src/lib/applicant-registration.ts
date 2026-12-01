import { createApplicantServiceClient } from '@/lib/applicant-server';
import { sendApplicantEmail } from '@/lib/email';
import { applicantAuthEmail, isInternalEmail } from '@/lib/applicant-identity';
import { generateApplicantPassword, isValidEmail } from '@/lib/validation';

type ApplicantRegistrationResult =
  | { success: true; id: string }
  | { success: false; status: number; error: string };

interface ApplicantApplicationBody extends Record<string, unknown> {
  full_name: string;
  furigana: string;
  birth_date: string;
  email: string;
  phone: string;
  postal_code?: string | null;
  address: string;
  current_affiliation?: string | null;
  career_summary?: string | null;
  ifa_type: 'general' | 'specialist';
  compliance_agreed?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isValidApplicationBody(body: unknown): body is ApplicantApplicationBody {
  if (!isRecord(body)) return false;
  return (
    typeof body.full_name === 'string' && !!body.full_name.trim() &&
    typeof body.furigana === 'string' && !!body.furigana.trim() &&
    typeof body.birth_date === 'string' && !!body.birth_date &&
    typeof body.email === 'string' && isValidEmail(body.email.trim()) && !isInternalEmail(body.email) &&
    typeof body.phone === 'string' && !!body.phone.trim() &&
    typeof body.address === 'string' && !!body.address.trim() &&
    (body.postal_code == null || typeof body.postal_code === 'string') &&
    (body.current_affiliation == null || typeof body.current_affiliation === 'string') &&
    (body.career_summary == null || typeof body.career_summary === 'string') &&
    (body.ifa_type === 'general' || body.ifa_type === 'specialist')
  );
}

export async function registerApplicantApplication(
  body: unknown
): Promise<ApplicantRegistrationResult> {
  if (!isValidApplicationBody(body)) {
    return { success: false, status: 400, error: '入力内容を確認してください。' };
  }
  if (body.compliance_agreed !== true) {
    return { success: false, status: 400, error: 'Compliance agreement is required' };
  }

  const supabase = createApplicantServiceClient();
  const email = body.email.trim().toLowerCase();
  const { data: existing, error: existingError } = await supabase
    .from('ifa_applications').select('applicant_user_id').eq('email', email).limit(1);
  if (existingError) {
    console.error('Application duplicate check error:', existingError);
    return { success: false, status: 500, error: '申請の確認に失敗しました。' };
  }
  if (existing.length) {
    const message = existing[0].applicant_user_id
      ? 'このメールアドレスは既に登録されています。マイページからログインしてください。'
      : 'このメールアドレスは既に登録されています。管理者へお問い合わせください。';
    return { success: false, status: 409, error: message };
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
      return {
        success: false,
        status: 409,
        error: 'このメールアドレスは既に登録されています。マイページからログインしてください。',
      };
    }
    console.error('Applicant account creation error:', authError);
    return { success: false, status: 500, error: 'アカウントを作成できませんでした。' };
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
      ifa_type: body.ifa_type,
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
    return {
      success: false,
      status: 500,
      error: '申請を保存できませんでした。管理者へお問い合わせください。',
    };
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
    return {
      success: false,
      status: 503,
      error: '案内メールを送信できませんでした。管理者へお問い合わせください。',
    };
  }

  return { success: true, id: data.id };
}
