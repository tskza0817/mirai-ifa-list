import { NextRequest, NextResponse } from 'next/server';
import { createHash, randomInt } from 'crypto';
import { createApplicantServiceClient } from '@/lib/applicant-server';
import { sendApplicantEmail } from '@/lib/email';
import { generateApplicantPassword, isValidEmail } from '@/lib/validation';

export async function POST(request: NextRequest) {
  try {
    const body: { email?: unknown } = await request.json();
    if (typeof body.email !== 'string' || !isValidEmail(body.email.trim())) {
      return NextResponse.json({ error: 'メールアドレスを確認してください。' }, { status: 400 });
    }
    const email = body.email.trim().toLowerCase();
    const supabase = createApplicantServiceClient();
    const { data: reserved, error: reserveError } = await supabase.rpc('reserve_applicant_setup', { p_email: email });
    if (reserveError) {
      console.error('Applicant setup rate limit error:', reserveError);
      return NextResponse.json({ error: '受付に失敗しました。管理者へお問い合わせください。' }, { status: 500 });
    }
    if (!reserved) {
      return NextResponse.json({ error: 'しばらく時間をおいてから再度お試しください。' }, { status: 429 });
    }
    const { data: applications, error: lookupError } = await supabase
      .from('ifa_applications').select('id').eq('email', email).is('applicant_user_id', null).limit(1);
    if (lookupError) {
      console.error('Applicant setup lookup error:', lookupError);
      return NextResponse.json({ error: '受付に失敗しました。管理者へお問い合わせください。' }, { status: 500 });
    }
    if (!applications.length) return NextResponse.json({ success: true });

    const password = generateApplicantPassword();
    const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
    const url = `${process.env.NEXT_PUBLIC_APP_URL || 'https://miraiifalist.vercel.app'}/mypage`;
    const existingAccount = error?.code === 'email_exists' || error?.code === 'user_already_exists';
    if (!existingAccount && (error || !data.user)) {
      console.error('Applicant setup account error:', error);
      return NextResponse.json({ error: '受付に失敗しました。管理者へお問い合わせください。' }, { status: 500 });
    }

    try {
      let loginInstructions: string;
      if (existingAccount) {
        const { data: link, error: linkError } = await supabase.auth.admin.generateLink({
          type: 'recovery',
          email,
          options: { redirectTo: `${url}?recovery=1` },
        });
        if (linkError || !link.properties?.action_link) {
          throw linkError || new Error('Recovery link is missing');
        }
        loginInstructions = `以下のリンクからパスワードを設定してください。\n${link.properties.action_link}`;
      } else {
        loginInstructions = `マイページ: ${url}\nログインメールアドレス: ${email}\n仮パスワード: ${password}\nログイン後、パスワードを変更してください。`;
      }

      const code = randomInt(0, 100000000).toString().padStart(8, '0');
      const { error: codeError } = await supabase.from('applicant_setup_requests').update({
        code_hash: createHash('sha256').update(code).digest('hex'),
        expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      }).eq('email', email);
      if (codeError) throw codeError;
      await sendApplicantEmail(email, 'みらいIFA マイページ利用開始のご案内',
        `マイページの利用開始を受け付けました。\n\n${loginInstructions}\n\n申請紐付け用の確認コード: ${code}\n有効期限: 15分\nログイン後、申請内容画面で確認コードを入力してください。\n\nお心当たりがない場合は、このメールを破棄してください。`);
    } catch (mailError) {
      if (!existingAccount && data.user) {
        const { error: cleanupError } = await supabase.auth.admin.deleteUser(data.user.id);
        if (cleanupError) console.error('Applicant setup cleanup error:', cleanupError);
      }
      throw mailError;
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Applicant setup error:', error);
    return NextResponse.json({ error: '案内メールを送信できませんでした。管理者へお問い合わせください。' }, { status: 503 });
  }
}
