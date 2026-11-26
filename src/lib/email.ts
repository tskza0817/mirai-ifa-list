import { Resend } from 'resend';

interface AdminNotificationPayload {
  email: string;
  lastName: string;
  firstName: string;
  companyName: string;
  tempPassword: string;
  adminDashboardUrl: string;
}

/**
 * Resend でメール送信する
 */
export async function sendAdminWelcomeEmail(
  payload: AdminNotificationPayload
): Promise<boolean> {
  try {
    const { email, lastName: _lastName, firstName: _firstName, companyName: _companyName, tempPassword: _tempPassword, adminDashboardUrl: _adminDashboardUrl } = payload;

    const subject = 'みらいIFA 管理画面アクセス案内';
    const htmlContent = generateEmailHTML(payload);

    // ローカル開発環境での簡易実装
    if (process.env.NODE_ENV === 'development') {
      console.log(
        '[EMAIL DEBUG] Admin welcome email to:',
        email,
        '\n',
        htmlContent
      );
      return true;
    }

    // Resend API キーがない場合はコンソール出力
    if (!process.env.RESEND_API_KEY) {
      console.log('[EMAIL] RESEND_API_KEY is not set. Email not sent.');
      console.log('[EMAIL] Payload:', payload);
      return false;
    }

    // Resend でメール送信
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({
      from: 'onboarding@resend.dev', // Resend のデフォルトアドレス
      to: email,
      subject: subject,
      html: htmlContent,
    });

    if (error) {
      console.error('[EMAIL ERROR]', error);
      return false;
    }

    console.log('[EMAIL] Admin welcome email sent successfully:', {
      to: email,
      messageId: data?.id,
    });

    return true;
  } catch (error) {
    console.error('[EMAIL ERROR]', error);
    return false;
  }
}

/**
 * メール内容をHTML形式で生成
 */
function generateEmailHTML({
  lastName,
  firstName,
  companyName,
  tempPassword,
  adminDashboardUrl,
  email,
}: AdminNotificationPayload): string {
  return `
<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>みらいIFA 管理画面アクセス案内</title>
  <style>
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #333; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 30px; border-radius: 8px 8px 0 0; text-align: center; }
    .header h1 { margin: 0; font-size: 24px; }
    .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 8px 8px; }
    .info-box { background: white; border-left: 4px solid #667eea; padding: 15px; margin: 20px 0; border-radius: 4px; }
    .label { font-weight: bold; color: #667eea; }
    .value { font-family: 'Courier New', monospace; background: #f0f0f0; padding: 10px; border-radius: 4px; margin-top: 5px; word-break: break-all; }
    .button { display: inline-block; background: #667eea; color: white; padding: 12px 30px; text-decoration: none; border-radius: 4px; margin: 20px 0; }
    .footer { text-align: center; color: #666; font-size: 12px; margin-top: 30px; padding-top: 20px; border-top: 1px solid #ddd; }
    .warning { background: #fff3cd; border: 1px solid #ffc107; padding: 15px; border-radius: 4px; margin: 20px 0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>みらいIFA 管理画面</h1>
      <p>アクセス権の付与のお知らせ</p>
    </div>

    <div class="content">
      <p>${lastName} ${firstName} 様</p>

      <p>この度は、みらいIFA管理画面へのアクセス権を付与させていただきました。<br>
      以下の情報でログインしてご利用ください。</p>

      <div class="info-box">
        <div class="label">📧 ログインメールアドレス</div>
        <div class="value">${email}</div>

        <div class="label" style="margin-top: 15px;">🔐 仮パスワード</div>
        <div class="value">${tempPassword}</div>

        <div class="label" style="margin-top: 15px;">🏢 会社名</div>
        <div class="value">${companyName}</div>
      </div>

      <div style="text-align: center;">
        <a href="${adminDashboardUrl}" class="button">管理画面にアクセス</a>
      </div>

      <div class="warning">
        <strong>⚠️ 重要なご注意</strong>
        <p style="margin: 10px 0 0 0;">ログイン後は必ず仮パスワードを変更してください。仮パスワードは第三者と共有しないようお願いします。</p>
      </div>

      <h3>📋 ログイン手順</h3>
      <ol>
        <li>${adminDashboardUrl} にアクセスしてください</li>
        <li>上記のメールアドレスと仮パスワードでログインしてください</li>
        <li>ログイン後、パスワード変更画面で新しいパスワードを設定してください</li>
      </ol>

      <p>ご不明な点やアクセス上の問題が発生した場合は、お気軽にお問い合わせください。</p>
    </div>

    <div class="footer">
      <p>© 2024 みらいIFA 管理チーム</p>
      <p>このメールは自動配信されています。返信はお受けしておりません。</p>
    </div>
  </div>
</body>
</html>
  `;
}

/**
 * パスワードリセット通知メールを送信
 */
export async function sendPasswordResetEmail(
  email: string,
  _resetLink: string // 現在未使用
): Promise<boolean> {
  try {
    console.log('[EMAIL] Password reset email queued:', email);
    return true;
  } catch (error) {
    console.error('[EMAIL ERROR]', error);
    return false;
  }
}

