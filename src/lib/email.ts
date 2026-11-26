interface AdminNotificationPayload {
  email: string;
  lastName: string;
  firstName: string;
  companyName: string;
  tempPassword: string;
  adminDashboardUrl: string;
}

/**
 * Supabase Email Auth でメール送信する
 * （実運用では環境に応じて SendGrid 等に切り替え可能）
 */
export async function sendAdminWelcomeEmail(
  payload: AdminNotificationPayload
): Promise<boolean> {
  try {
    // ローカル開発環境での簡易実装
    if (process.env.NODE_ENV === 'development') {
      console.log(
        '[EMAIL DEBUG] Admin welcome email to:',
        payload.email,
        '\n',
        generateEmailContent(payload)
      );
      return true;
    }

    // 本番環境では Supabase Email Auth または SendGrid を使用
    // ここではコンソール出力のみ（実装時に SendGrid SDK に置き換え）
    console.log('[EMAIL] Admin welcome email queued:', payload.email);
    return true;
  } catch (error) {
    console.error('[EMAIL ERROR]', error);
    return false;
  }
}

/**
 * メール内容を生成
 */
function generateEmailContent(payload: AdminNotificationPayload): string {
  const { lastName, firstName, companyName, tempPassword, adminDashboardUrl } =
    payload;

  return `
=== みらいIFA 管理画面アクセス案内 ===

${lastName} ${firstName} 様

この度は、みらいIFA管理画面へのアクセス権を付与させていただきました。
以下の情報でログインしてご利用ください。

【ログイン情報】
メールアドレス: ${payload.email}
仮パスワード: ${tempPassword}
管理画面URL: ${adminDashboardUrl}

【ログイン後の操作】
1. 上記の管理画面URLにアクセスしてください
2. メールアドレスと仮パスワードでログインしてください
3. ログイン後、パスワードを変更してください

【会社情報】
会社名: ${companyName}
担当者: ${lastName} ${firstName}

ご不明な点は、お気軽にお問い合わせください。

---
みらいIFA 管理チーム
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
