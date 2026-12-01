'use client';

import { useState } from 'react';

interface ApplicantForm {
  full_name: string;
  furigana: string;
  birth_date: string;
  email: string;
  phone: string;
  postal_code: string;
  address: string;
  current_affiliation: string;
  career_summary: string;
  ifa_type: 'general' | 'specialist';
  compliance_agreed: boolean;
}

interface ApplicantRegistrationProps {
  currentToken: string;
  onCreated: () => void | Promise<void>;
}

const emptyForm: ApplicantForm = {
  full_name: '',
  furigana: '',
  birth_date: '',
  email: '',
  phone: '',
  postal_code: '',
  address: '',
  current_affiliation: '',
  career_summary: '',
  ifa_type: 'general',
  compliance_agreed: false,
};

export default function ApplicantRegistration({
  currentToken,
  onCreated,
}: ApplicantRegistrationProps) {
  const [form, setForm] = useState<ApplicantForm>(emptyForm);
  const [isOpen, setIsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage(null);

    try {
      const response = await fetch('/api/admin/applications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${currentToken}`,
        },
        body: JSON.stringify(form),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '申請者の登録に失敗しました。');

      setForm(emptyForm);
      setMessage({ type: 'success', text: '申請者を登録し、本人宛に申請受付メールを送信しました。' });
      await onCreated();
    } catch (error) {
      console.error('Admin applicant registration error:', error);
      setMessage({
        type: 'error',
        text: error instanceof Error ? error.message : '申請者の登録に失敗しました。',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const updateField = <K extends keyof ApplicantForm>(key: K, value: ApplicantForm[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  return (
    <section className="bg-white rounded-lg shadow mb-6">
      <div className="px-6 py-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-900">申請者を登録</h2>
        <button
          type="button"
          onClick={() => setIsOpen((open) => !open)}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 text-sm font-medium"
        >
          {isOpen ? '閉じる' : '新規登録'}
        </button>
      </div>

      {message && (
        <p
          role="status"
          className={`mx-6 mb-4 p-3 rounded-lg text-sm ${
            message.type === 'success'
              ? 'bg-green-50 text-green-800 border border-green-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          {message.text}
        </p>
      )}

      {isOpen && (
        <form onSubmit={handleSubmit} className="px-6 pb-6 border-t pt-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="text-sm font-medium text-gray-700">
              氏名 *
              <input required value={form.full_name} onChange={(event) => updateField('full_name', event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-lg" />
            </label>
            <label className="text-sm font-medium text-gray-700">
              フリガナ *
              <input required value={form.furigana} onChange={(event) => updateField('furigana', event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-lg" />
            </label>
            <label className="text-sm font-medium text-gray-700">
              生年月日 *
              <input required type="date" value={form.birth_date} onChange={(event) => updateField('birth_date', event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-lg" />
            </label>
            <label className="text-sm font-medium text-gray-700">
              IFAタイプ *
              <select value={form.ifa_type} onChange={(event) => updateField('ifa_type', event.target.value as ApplicantForm['ifa_type'])} className="mt-1 w-full px-3 py-2 border rounded-lg">
                <option value="general">一般IFA</option>
                <option value="specialist">専門IFA</option>
              </select>
            </label>
            <label className="text-sm font-medium text-gray-700">
              メールアドレス *
              <input required type="email" value={form.email} onChange={(event) => updateField('email', event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-lg" />
            </label>
            <label className="text-sm font-medium text-gray-700">
              電話番号 *
              <input required type="tel" value={form.phone} onChange={(event) => updateField('phone', event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-lg" />
            </label>
            <label className="text-sm font-medium text-gray-700">
              郵便番号
              <input value={form.postal_code} onChange={(event) => updateField('postal_code', event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-lg" />
            </label>
            <label className="text-sm font-medium text-gray-700">
              住所 *
              <input required value={form.address} onChange={(event) => updateField('address', event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-lg" />
            </label>
            <label className="text-sm font-medium text-gray-700">
              現在の所属
              <input value={form.current_affiliation} onChange={(event) => updateField('current_affiliation', event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-lg" />
            </label>
            <label className="text-sm font-medium text-gray-700 md:col-span-2">
              経歴サマリー
              <textarea rows={3} value={form.career_summary} onChange={(event) => updateField('career_summary', event.target.value)} className="mt-1 w-full px-3 py-2 border rounded-lg" />
            </label>
          </div>

          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input
              required
              type="checkbox"
              checked={form.compliance_agreed}
              onChange={(event) => updateField('compliance_agreed', event.target.checked)}
              className="mt-1"
            />
            本人からコンプライアンスポリシーへの同意を取得済み *
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 disabled:bg-gray-400"
          >
            {submitting ? '登録中...' : '申請者を登録してメールを送信'}
          </button>
        </form>
      )}
    </section>
  );
}
