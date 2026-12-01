'use client';

import { useState } from 'react';
import Image from 'next/image';

interface FormData {
  full_name: string;
  furigana: string;
  birth_date: string;
  email: string;
  phone: string;
  postal_code: string;
  address: string;
  current_affiliation: string;
  career_summary: string;
  ifa_type: string;
  compliance_agreed: boolean;
}

interface FormErrors {
  [key: string]: string;
}

interface SuccessState {
  applicationId: string;
  fullName: string;
}

export default function ApplicationPage() {
  const [formData, setFormData] = useState<FormData>({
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
  });

  const [errors, setErrors] = useState<FormErrors>({});
  const [loading, setLoading] = useState(false);
  const [successData, setSuccessData] = useState<SuccessState | null>(null);

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {};

    if (!formData.full_name.trim()) {
      newErrors.full_name = '氏名は必須です';
    }
    if (!formData.furigana.trim()) {
      newErrors.furigana = 'フリガナは必須です';
    }
    if (!formData.birth_date) {
      newErrors.birth_date = '生年月日は必須です';
    }
    if (!formData.email.trim()) {
      newErrors.email = 'メールアドレスは必須です';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = '有効なメールアドレスを入力してください';
    }
    if (!formData.phone.trim()) {
      newErrors.phone = '電話番号は必須です';
    }
    if (!formData.address.trim()) {
      newErrors.address = '住所は必須です';
    }
    if (!formData.compliance_agreed) {
      newErrors.compliance_agreed = 'コンプライアンスに同意する必要があります';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >
  ) => {
    const { name, value, type } = e.target;
    if (type === 'checkbox') {
      setFormData((prev) => ({
        ...prev,
        [name]: (e.target as HTMLInputElement).checked,
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        [name]: value,
      }));
    }
    if (errors[name]) {
      setErrors((prev) => ({
        ...prev,
        [name]: '',
      }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    setLoading(true);

    try {
      const response = await fetch('/api/applications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      });

      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || '申請の送信に失敗しました');
      }

      const result = await response.json();
      setSuccessData({
        applicationId: result.data.id,
        fullName: formData.full_name,
      });
    } catch (error) {
      setErrors({
        submit: error instanceof Error ? error.message : '送信エラーが発生しました',
      });
    } finally {
      setLoading(false);
    }
  };

  if (successData) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-xl p-8 max-w-md w-full text-center">
          <div className="mb-6 flex justify-center">
            <Image
              src="/images/mirai-ifa-logo.png"
              alt="みらいIFA"
              width={120}
              height={120}
              priority
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
          <h2 className="text-2xl font-bold text-green-600 mb-4">
            申請が受け付けられました
          </h2>
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
            <p className="text-sm text-gray-600 mb-2">受付ID</p>
            <p className="text-lg font-mono font-bold text-blue-600 break-all">
              {successData.applicationId}
            </p>
          </div>
          <p className="text-gray-700 mb-6">
            {successData.fullName}様のお申し込みをありがとうございました。<br />
            マイページへのログイン情報をメールでお送りしました。
          </p>
          <a href="/mypage" className="block text-blue-700 underline mb-4">マイページへ</a>
          <button
            onClick={() => {
              setSuccessData(null);
              setFormData({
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
              });
            }}
            className="w-full bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700 transition-colors"
          >
            別の申請を送信
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 py-12 px-4">
      <div className="max-w-2xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-t-lg shadow-lg p-6 flex flex-col items-center border-b-4 border-blue-600">
          <div className="mb-4">
            <Image
              src="/images/mirai-ifa-logo.png"
              alt="みらいIFA"
              width={100}
              height={100}
              priority
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
          <h1 className="text-3xl font-bold text-gray-800">
            みらいIFA 登録申請フォーム
          </h1>
          <a href="/mypage" className="mt-4 text-blue-700 underline">マイページへログイン</a>
        </div>

        {/* Form */}
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-b-lg shadow-lg p-8 space-y-6"
        >
          {/* Basic Info Section */}
          <div className="border-b pb-6">
            <h2 className="text-xl font-bold text-gray-800 mb-4">基本情報</h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  氏名 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  name="full_name"
                  value={formData.full_name}
                  onChange={handleChange}
                  placeholder="山田太郎"
                  className={`w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    errors.full_name ? 'border-red-500' : 'border-gray-300'
                  }`}
                />
                {errors.full_name && (
                  <p className="text-red-500 text-sm mt-1">{errors.full_name}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  フリガナ <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  name="furigana"
                  value={formData.furigana}
                  onChange={handleChange}
                  placeholder="ヤマダタロウ"
                  className={`w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    errors.furigana ? 'border-red-500' : 'border-gray-300'
                  }`}
                />
                {errors.furigana && (
                  <p className="text-red-500 text-sm mt-1">{errors.furigana}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  生年月日 <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  name="birth_date"
                  value={formData.birth_date}
                  onChange={handleChange}
                  className={`w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                    errors.birth_date ? 'border-red-500' : 'border-gray-300'
                  }`}
                />
                {errors.birth_date && (
                  <p className="text-red-500 text-sm mt-1">{errors.birth_date}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  IFAタイプ
                </label>
                <select
                  name="ifa_type"
                  value={formData.ifa_type}
                  onChange={handleChange}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="general">一般IFA</option>
                  <option value="specialist">専門IFA</option>
                </select>
              </div>
            </div>
          </div>

          {/* Contact Section */}
          <div className="border-b pb-6">
            <h2 className="text-xl font-bold text-gray-800 mb-4">連絡先</h2>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                メールアドレス <span className="text-red-500">*</span>
              </label>
              <input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="example@example.com"
                className={`w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                  errors.email ? 'border-red-500' : 'border-gray-300'
                }`}
              />
              {errors.email && (
                <p className="text-red-500 text-sm mt-1">{errors.email}</p>
              )}
            </div>

            <div className="mt-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                電話番号 <span className="text-red-500">*</span>
              </label>
              <input
                type="tel"
                name="phone"
                value={formData.phone}
                onChange={handleChange}
                placeholder="090-1234-5678"
                className={`w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                  errors.phone ? 'border-red-500' : 'border-gray-300'
                }`}
              />
              {errors.phone && (
                <p className="text-red-500 text-sm mt-1">{errors.phone}</p>
              )}
            </div>
          </div>

          {/* Address Section */}
          <div className="border-b pb-6">
            <h2 className="text-xl font-bold text-gray-800 mb-4">住所</h2>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                郵便番号
              </label>
              <input
                type="text"
                name="postal_code"
                value={formData.postal_code}
                onChange={handleChange}
                placeholder="123-4567"
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="mt-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                住所 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="address"
                value={formData.address}
                onChange={handleChange}
                placeholder="東京都千代田区..."
                className={`w-full px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                  errors.address ? 'border-red-500' : 'border-gray-300'
                }`}
              />
              {errors.address && (
                <p className="text-red-500 text-sm mt-1">{errors.address}</p>
              )}
            </div>
          </div>

          {/* Career Section */}
          <div className="border-b pb-6">
            <h2 className="text-xl font-bold text-gray-800 mb-4">経歴・所属</h2>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                現在の所属
              </label>
              <input
                type="text"
                name="current_affiliation"
                value={formData.current_affiliation}
                onChange={handleChange}
                placeholder="会社名など"
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="mt-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                経歴サマリー
              </label>
              <textarea
                name="career_summary"
                value={formData.career_summary}
                onChange={handleChange}
                placeholder="金融業界での経歴をご記入ください..."
                rows={4}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Agreement Section */}
          <div>
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                name="compliance_agreed"
                checked={formData.compliance_agreed}
                onChange={handleChange}
                className="mt-1 w-5 h-5 text-blue-600 rounded focus:ring-2 focus:ring-blue-500"
              />
              <span className="text-sm text-gray-700">
                コンプライアンスポリシーに同意する
                <span className="text-red-500">*</span>
              </span>
            </label>
            {errors.compliance_agreed && (
              <p className="text-red-500 text-sm mt-2">{errors.compliance_agreed}</p>
            )}
          </div>

          {/* Error */}
          {errors.submit && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
              {errors.submit}
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 text-white font-bold py-3 px-4 rounded-lg hover:bg-blue-700 transition-colors disabled:bg-gray-400 disabled:cursor-not-allowed"
          >
            {loading ? '送信中...' : '申請を送信'}
          </button>
        </form>
      </div>
    </div>
  );
}
