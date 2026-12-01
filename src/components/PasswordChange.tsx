'use client';

import { useState } from 'react';
import { createApplicantClient, createClient } from '@/lib/supabase';

export default function PasswordChange({ applicant = false }: { applicant?: boolean }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage(null);

    if (password.length < 8) {
      setMessage({ type: 'error', text: 'パスワードは8文字以上で入力してください。' });
      return;
    }
    if (password !== confirmation) {
      setMessage({ type: 'error', text: '確認用パスワードが一致しません。' });
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await (applicant ? createApplicantClient() : createClient()).auth.updateUser({ password });
      if (error) {
        setMessage({
          type: 'error',
          text: error.code === 'reauthentication_needed' || error.code === 'reauth_nonce_missing'
            ? 'セキュリティ確認が必要です。ログアウトして再ログイン後、もう一度お試しください。'
            : `パスワードを変更できませんでした: ${error.message}`,
        });
        return;
      }
      setPassword('');
      setConfirmation('');
      setMessage({ type: 'success', text: 'パスワードを変更しました。次回から新しいパスワードでログインしてください。' });
    } catch (error) {
      console.error('Password change error:', error);
      setMessage({ type: 'error', text: 'パスワードを変更できませんでした。時間をおいて再度お試しください。' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white rounded-lg shadow p-6 max-w-lg">
      <h2 className="text-xl font-bold text-gray-900 mb-4">パスワード変更</h2>
      <p className="text-sm text-gray-600 mb-4">新しいパスワードを8文字以上で設定してください。</p>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="new-password" className="block text-sm font-medium text-gray-700 mb-2">
            新しいパスワード
          </label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            disabled={submitting}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <label htmlFor="confirm-password" className="block text-sm font-medium text-gray-700 mb-2">
            新しいパスワード（確認）
          </label>
          <input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            required
            disabled={submitting}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        {message && (
          <div
            role={message.type === 'error' ? 'alert' : 'status'}
            className={`p-4 rounded-lg text-sm ${
              message.type === 'success'
                ? 'bg-green-50 text-green-800 border border-green-200'
                : 'bg-red-50 text-red-800 border border-red-200'
            }`}
          >
            {message.text}
          </div>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition-colors font-medium disabled:bg-gray-400 disabled:cursor-not-allowed"
        >
          {submitting ? '変更中...' : 'パスワードを変更'}
        </button>
      </form>
    </div>
  );
}
