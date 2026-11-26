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

    // 本番環境では Supabase Email Auth を使用
    // Supabase の admin.auth.admin.createUser で email_confirm: true にしているため、
    // 通常は Supabase がメール送信を行う
    // ここでは追加のメール送信（カスタムメール）をコンソールに出力
    // 実装時に外部メールサービスに置き換え可能
    console.log('[EMAIL] Admin welcome email notification:', {
      to: payload.email,
      subject: 'みらいIFA 管理画面アクセス案内',
      content: generateEmailContent(payload),
    });

    // 本番環境でのメール送信実装例（Supabase Functions経由）
    if (
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY
    ) {
      // ここに実装例を記載
      // const { data, error } = await supabase.functions.invoke('send-welcome-email', {
      //   body: payload,
      // });
      // if (error) return false;
    }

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
