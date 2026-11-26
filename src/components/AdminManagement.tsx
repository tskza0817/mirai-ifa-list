'use client';

import { useState, useEffect } from 'react';

interface AdminUser {
  id: string;
  email: string;
  last_name: string;
  first_name: string;
  company_name: string;
  is_active: boolean;
  created_at: string;
}

interface AdminManagementProps {
  currentToken: string;
  currentAdminEmail?: string;
}

export default function AdminManagement({
  currentToken,
  currentAdminEmail,
}: AdminManagementProps) {
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isOwner] = useState(currentAdminEmail === 't-aoki@onefp.co.jp');

  const [formData, setFormData] = useState({
    email: '',
    lastName: '',
    firstName: '',
    companyName: '',
  });

  // 管理者一覧を取得
  const fetchAdmins = async () => {
    setLoading(true);
    console.log('[AdminManagement] fetchAdmins called with token:', currentToken?.substring(0, 20) + '...');
    try {
      const response = await fetch('/api/admin/users', {
        headers: {
          Authorization: `Bearer ${currentToken}`,
        },
      });

      console.log('[AdminManagement] /api/admin/users response status:', response.status);

      if (!response.ok) {
        const errorData = await response.json();
        console.error('[AdminManagement] API error:', errorData);
        throw new Error('Failed to fetch admins');
      }

      const data = await response.json();
      console.log('[AdminManagement] Admins fetched:', data.admins?.length);
      setAdmins(data.admins || []);
    } catch (error) {
      console.error('[AdminManagement] Fetch admins error:', error);
      setMessage({
        type: 'error',
        text: '管理者一覧の取得に失敗しました',
      });
    } finally {
      setLoading(false);
    }
  };

  // 初回ロード時に管理者一覧を取得
  useEffect(() => {
    fetchAdmins();
  }, [currentToken]);

  // フォーム表示トグル
  const handleOpenForm = () => {
    setShowAddForm(!showAddForm);
  };

  // 管理者を削除（所有者のみ）
  const handleDeleteAdmin = async (adminId: string, adminEmail: string) => {
    if (!isOwner) {
      setMessage({
        type: 'error',
        text: '管理者の削除は所有者のみが可能です',
      });
      return;
    }

    if (adminEmail === 't-aoki@onefp.co.jp') {
      setMessage({
        type: 'error',
        text: '所有者アカウントは削除できません',
      });
      return;
    }

    if (!window.confirm(
      `${adminEmail} をシステムから完全削除します。\nこの操作は取り消せません。よろしいですか？`
    )) {
      return;
    }

    setDeletingId(adminId);
    try {
      const response = await fetch(`/api/admin/users/${adminId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${currentToken}`,
        },
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || '削除に失敗しました');
      }

      setMessage({
        type: 'success',
        text: `${adminEmail} を削除しました`,
      });

      // 一覧を更新
      await fetchAdmins();
    } catch (error) {
      console.error('Delete error:', error);
      setMessage({
        type: 'error',
        text: error instanceof Error ? error.message : '削除に失敗しました',
      });
    } finally {
      setDeletingId(null);
    }
  };

  // 管理者を無効化（所有者のみ）
  const handleToggleActive = async (
    adminId: string,
    adminEmail: string,
    currentStatus: boolean
  ) => {
    if (!isOwner) {
      setMessage({
        type: 'error',
        text: '管理者ステータスの変更は所有者のみが可能です',
      });
      return;
    }

    if (adminEmail === 't-aoki@onefp.co.jp') {
      setMessage({
        type: 'error',
        text: '所有者アカウントは無効化できません',
      });
      return;
    }

    setDeletingId(adminId);
    try {
      const response = await fetch(`/api/admin/users/${adminId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${currentToken}`,
        },
        body: JSON.stringify({
          is_active: !currentStatus,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'ステータス変更に失敗しました');
      }

      setMessage({
        type: 'success',
        text: `${adminEmail} を${!currentStatus ? '有効化' : '無効化'}しました`,
      });

      // 一覧を更新
      await fetchAdmins();
    } catch (error) {
      console.error('Toggle error:', error);
      setMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'ステータス変更に失敗しました',
      });
    } finally {
      setDeletingId(null);
    }
  };

  // フォーム送信
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (
      !formData.email ||
      !formData.lastName ||
      !formData.firstName ||
      !formData.companyName
    ) {
      setMessage({ type: 'error', text: 'すべてのフィールドを入力してください' });
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${currentToken}`,
        },
        body: JSON.stringify({
          email: formData.email,
          lastName: formData.lastName,
          firstName: formData.firstName,
          companyName: formData.companyName,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || '管理者の追加に失敗しました');
      }

      await response.json(); // レスポンス本体を消費（キャッシュクリア用）
      setMessage({
        type: 'success',
        text: `${formData.email} を管理者として追加しました。ウェルカムメールを送信しました。`,
      });

      // フォームをリセット
      setFormData({
        email: '',
        lastName: '',
        firstName: '',
        companyName: '',
      });

      // 一覧を更新
      await fetchAdmins();
      setShowAddForm(false);
    } catch (error) {
      console.error('Submit error:', error);
      setMessage({
        type: 'error',
        text: error instanceof Error ? error.message : '管理者の追加に失敗しました',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white rounded-lg shadow">
      {/* Header */}
      <div className="border-b px-6 py-4 flex items-center justify-between">
        <h2 className="text-xl font-bold text-gray-900">管理者管理</h2>
        <button
          onClick={handleOpenForm}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
        >
          {showAddForm ? 'キャンセル' : '新規管理者を追加'}
        </button>
      </div>

      {/* Message */}
      {message && (
        <div
          className={`mx-6 mt-4 p-4 rounded-lg ${
            message.type === 'success'
              ? 'bg-green-50 text-green-800 border border-green-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Add Form */}
      {showAddForm && (
        <div className="p-6 border-b bg-blue-50">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">
            新規管理者を追加
          </h3>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  メールアドレス <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) =>
                    setFormData({ ...formData, email: e.target.value })
                  }
                  placeholder="admin@example.com"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  disabled={submitting}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  会社名 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={formData.companyName}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      companyName: e.target.value,
                    })
                  }
                  placeholder="株式会社XXX"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  disabled={submitting}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  姓 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={formData.lastName}
                  onChange={(e) =>
                    setFormData({ ...formData, lastName: e.target.value })
                  }
                  placeholder="山田"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  disabled={submitting}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  名 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={formData.firstName}
                  onChange={(e) =>
                    setFormData({ ...formData, firstName: e.target.value })
                  }
                  placeholder="太郎"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  disabled={submitting}
                />
              </div>
            </div>

            <div className="flex gap-4 pt-4">
              <button
                type="submit"
                disabled={submitting}
                className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition-colors font-medium disabled:bg-gray-400 disabled:cursor-not-allowed"
              >
                {submitting ? '処理中...' : '追加する'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddForm(false);
                  setFormData({
                    email: '',
                    lastName: '',
                    firstName: '',
                    companyName: '',
                  });
                }}
                className="bg-gray-300 text-gray-900 px-6 py-2 rounded-lg hover:bg-gray-400 transition-colors font-medium"
              >
                キャンセル
              </button>
            </div>

            <p className="text-sm text-gray-600 mt-4">
              ※
              追加した管理者に対して、自動でウェルカムメールと仮パスワードを送信します。
            </p>

            <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-800">
              <p className="font-medium mb-2">操作説明：</p>
              <ul className="space-y-1 text-xs">
                <li>• <strong>無効化</strong>：管理者をリスト内で無効状態にします（ログイン不可）</li>
                <li>• <strong>削除</strong>：管理者をシステムから完全削除します（復元不可）</li>
              </ul>
            </div>
          </form>
        </div>
      )}

      {/* Admin List */}
      <div className="p-6">
        {loading ? (
          <div className="text-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-2"></div>
            <p className="text-gray-600">読み込み中...</p>
          </div>
        ) : (
          <>
            <h3 className="text-lg font-semibold text-gray-900 mb-4">
              管理者一覧（全{admins.length}人）
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-gray-50">
                    <th className="px-4 py-3 text-left font-semibold text-gray-900">
                      メールアドレス
                    </th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-900">
                      氏名
                    </th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-900">
                      会社名
                    </th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-900">
                      ステータス
                    </th>
                    <th className="px-4 py-3 text-left font-semibold text-gray-900">
                      登録日時
                    </th>
                    {isOwner && (
                      <th className="px-4 py-3 text-left font-semibold text-gray-900">
                        操作
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {admins.map((admin) => (
                    <tr
                      key={admin.id}
                      className="border-b hover:bg-blue-50 transition-colors"
                    >
                      <td className="px-4 py-3 text-gray-900">
                        {admin.email}
                        {admin.email === currentAdminEmail && (
                          <span className="ml-2 inline-block bg-blue-100 text-blue-800 text-xs px-2 py-1 rounded">
                            あなた
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-700">
                        {admin.last_name} {admin.first_name}
                      </td>
                      <td className="px-4 py-3 text-gray-700">
                        {admin.company_name}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-3 py-1 rounded-full text-xs font-medium ${
                            admin.is_active
                              ? 'bg-green-100 text-green-800'
                              : 'bg-gray-100 text-gray-800'
                          }`}
                        >
                          {admin.is_active ? '有効' : '無効'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {new Date(admin.created_at).toLocaleString('ja-JP')}
                      </td>
                      {isOwner && (
                        <td className="px-4 py-3 text-sm space-y-2">
                          {admin.email !== 't-aoki@onefp.co.jp' && (
                            <>
                              <button
                                onClick={() =>
                                  handleToggleActive(
                                    admin.id,
                                    admin.email,
                                    admin.is_active
                                  )
                                }
                                disabled={deletingId === admin.id}
                                className={`block w-full px-3 py-1 rounded text-xs font-medium transition-colors ${
                                  admin.is_active
                                    ? 'bg-yellow-100 text-yellow-800 hover:bg-yellow-200'
                                    : 'bg-green-100 text-green-800 hover:bg-green-200'
                                } disabled:bg-gray-200 disabled:cursor-not-allowed`}
                              >
                                {deletingId === admin.id
                                  ? '処理中...'
                                  : admin.is_active
                                  ? '無効化'
                                  : '有効化'}
                              </button>
                              <button
                                onClick={() =>
                                  handleDeleteAdmin(admin.id, admin.email)
                                }
                                disabled={deletingId === admin.id}
                                className="block w-full px-3 py-1 rounded text-xs font-medium bg-red-100 text-red-800 hover:bg-red-200 transition-colors disabled:bg-gray-200 disabled:cursor-not-allowed"
                              >
                                {deletingId === admin.id ? '処理中...' : '削除'}
                              </button>
                            </>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {admins.length === 0 && (
                <div className="text-center py-8 text-gray-600">
                  管理者がまだ登録されていません
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
