import { randomBytes } from 'crypto';

/**
 * 安全なランダム仮パスワードを生成
 * 大文字・小文字・数字・特殊文字を含む12文字
 */
export function generateTempPassword(length: number = 12): string {
  const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lowercase = 'abcdefghijklmnopqrstuvwxyz';
  const numbers = '0123456789';
  const special = '!@#$%^&*';

  const chars = uppercase + lowercase + numbers + special;
  let password = '';

  // 各種類から最低1文字を保証
  password += uppercase[Math.floor(Math.random() * uppercase.length)];
  password += lowercase[Math.floor(Math.random() * lowercase.length)];
  password += numbers[Math.floor(Math.random() * numbers.length)];
  password += special[Math.floor(Math.random() * special.length)];

  // 残りをランダムに生成
  for (let i = password.length; i < length; i++) {
    password += chars[Math.floor(Math.random() * chars.length)];
  }

  // シャッフル
  return password
    .split('')
    .sort(() => Math.random() - 0.5)
    .join('');
}

/**
 * メールアドレスのバリデーション
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * 名前のバリデーション（2文字以上）
 */
export function isValidName(name: string): boolean {
  return name.trim().length >= 2;
}

export function generateApplicantPassword(): string {
  return `Aa1!${randomBytes(18).toString('base64url')}`;
}
