'use client';

import { useEffect, useState, useRef } from 'react';
import Image from 'next/image';
import AdminManagement from '@/components/AdminManagement';
import ApplicantRegistration from '@/components/ApplicantRegistration';
import PasswordChange from '@/components/PasswordChange';
import type { IFAApplication, AdminUser, ApplicationStatus } from '@/types/application';
import type { SupabaseClient } from '@supabase/supabase-js';

const emptyFilters = {
  full_name: '',
  furigana: '',
  email: '',
  phone: '',
  address: '',
  status: '',
  application_date: '',
};

export default function AdminPage() {
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [currentTab, setCurrentTab] = useState<'applications' | 'admin-management' | 'password'>('applications');
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [applications, setApplications] = useState<IFAApplication[]>([]);
  const [selectedApplication, setSelectedApplication] = useState<IFAApplication | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [filters, setFilters] = useState(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState(emptyFilters);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalApplications, setTotalApplications] = useState(0);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState('');
  const [updating, setUpdating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editData, setEditData] = useState<Partial<IFAApplication>>({});

  const pageSize = 20;
  const supabaseRef = useRef<SupabaseClient | null>(null);
  const listRequestRef = useRef(0);

  useEffect(() => {
    if (!supabaseRef.current) {
      const { createClient } = require('@/lib/supabase');
      supabaseRef.current = createClient();
    }

    const checkAdmin = async () => {
      try {
        const {
          data: { session },
        } = await supabaseRef.current!.auth.getSession();

        if (!session) {
          setLoading(false);
          return;
        }

        const token = session.access_token;
        const response = await fetch('/api/admin/check', {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        console.log('[admin/page] /api/admin/check response status:', response.status);
        
        if (!response.ok) {
          setAccessDenied(true);
          setLoading(false);
          return;
        }

        const data = await response.json();
        console.log('[admin/page] adminUser:', data.data);
        setAdminUser(data.data);
        setIsOwner(data.isOwner === true);
        setAccessToken(token);
        
      } catch (error) {
        console.error('Admin check error:', error);
      } finally {
        setLoading(false);
      }
    };

    checkAdmin();
  }, []);

  useEffect(() => {
    if (accessToken && adminUser && currentTab === 'applications') {
      fetchApplications(currentPage);
    }
  }, [currentPage, appliedFilters, accessToken, adminUser, currentTab]);

  const fetchApplications = async (page: number) => {
    const requestId = ++listRequestRef.current;
    setListLoading(true);
    setListError('');
    try {
      const { data: { session }, error } = await supabaseRef.current!.auth.getSession();
      if (error || !session) {
        throw new Error('ログイン情報を確認できませんでした。再度ログインしてください。');
      }

      const params = new URLSearchParams();
      params.append('page', page.toString());
      for (const [key, value] of Object.entries(appliedFilters)) {
        if (value.trim()) params.append(key, value.trim());
      }

      const response = await fetch(`/api/applications?${params}`, {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (!response.ok) {
        throw new Error('申請一覧を取得できませんでした。');
      }

      const data = await response.json();
      if (requestId === listRequestRef.current) {
        setApplications(data.data || []);
        setTotalApplications(data.total || 0);
      }
    } catch (error) {
      console.error('Fetch applications error:', error);
      if (requestId === listRequestRef.current) {
        setListError(error instanceof Error ? error.message : '申請一覧を取得できませんでした。');
      }
    } finally {
      if (requestId === listRequestRef.current) setListLoading(false);
    }
  };

  const handleLogout = async () => {
    if (!supabaseRef.current) {
      const { createClient } = require('@/lib/supabase');
      supabaseRef.current = createClient();
    }

    await supabaseRef.current!.auth.signOut();
    setAdminUser(null);
    setAccessDenied(false);
    setIsOwner(false);
    setAccessToken(null);
    setCurrentTab('applications');
    setApplications([]);
    setFilters(emptyFilters);
    setAppliedFilters(emptyFilters);
    setCurrentPage(1);
    listRequestRef.current++;
  };

  const handleSearch = (event: React.FormEvent) => {
    event.preventDefault();
    setCurrentPage(1);
    setAppliedFilters({ ...filters });
  };

  const clearFilters = () => {
    setFilters(emptyFilters);
    setAppliedFilters({ ...emptyFilters });
    setCurrentPage(1);
  };

  const handleDetailClick = async (app: IFAApplication) => {
    setSelectedApplication(app);
    setEditData(app);
    setEditMode(false);
    setShowDetailModal(true);
  };

  const handleUpdateApplication = async () => {
    if (!selectedApplication) return;

    setUpdating(true);
    try {
      if (!supabaseRef.current) {
        const { createClient } = require('@/lib/supabase');
        supabaseRef.current = createClient();
      }

      const {
        data: { session },
      } = await supabaseRef.current!.auth.getSession();

      if (!session) return;

      const response = await fetch(
        `/api/applications/${selectedApplication.id}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            full_name: editData.full_name,
            furigana: editData.furigana,
            birth_date: editData.birth_date,
            email: editData.email,
            phone: editData.phone,
            postal_code: editData.postal_code,
            address: editData.address,
            current_affiliation: editData.current_affiliation,
            career_summary: editData.career_summary,
            ifa_type: editData.ifa_type,
            status: editData.status,
            admin_memo: editData.admin_memo,
          }),
        }
      );

      if (!response.ok) {
        console.error('Failed to update application');
        setUpdating(false);
        return;
      }

      const updated = await response.json();
      setSelectedApplication(updated.data);
      setEditData(updated.data);
      setApplications((prev) =>
        prev.map((app) =>
          app.id === updated.data.id ? updated.data : app
        )
      );
      alert('申請情報を更新しました');
      setEditMode(false);
    } catch (error) {
      console.error('Update error:', error);
      alert('更新に失敗しました');
    } finally {
      setUpdating(false);
    }
  };

  const handleDeleteApplication = async () => {
    if (!selectedApplication || deleting) return;
    if (!window.confirm(`${selectedApplication.full_name}さんの申請情報と紐付くログインアカウントを削除しますか？\nこの操作は取り消せません。`)) return;

    setDeleting(true);
    try {
      const { data: { session }, error } = await supabaseRef.current!.auth.getSession();
      if (error || !session) throw new Error('ログイン情報を確認できませんでした。再度ログインしてください。');
      const response = await fetch(`/api/applications/${selectedApplication.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '申請情報を削除できませんでした。');
      setShowDetailModal(false);
      setSelectedApplication(null);
      setEditData({});
      setApplications((previous) => previous.filter((app) => app.id !== selectedApplication.id));
      setTotalApplications((previous) => Math.max(0, previous - 1));
      alert('申請情報を削除しました。紐付くログインアカウントがある場合は、併せて削除しました。');
      const page = currentPage > 1 && applications.length === 1 ? currentPage - 1 : currentPage;
      if (page === currentPage) await fetchApplications(page);
      else setCurrentPage(page);
    } catch (error) {
      console.error('Delete application error:', error);
      alert(error instanceof Error ? error.message : '申請情報を削除できませんでした。');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">読み込み中...</p>
        </div>
      </div>
    );
  }

  if (!adminUser) {
    return <AdminLoginPage onLoginSuccess={(user, token, owner) => {
      setAdminUser(user);
      setAccessToken(token);
      setIsOwner(owner);
      setAccessDenied(false);
    }} />;
  }

  if (accessDenied) {
    return (
      <div className="min-h-screen bg-red-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-lg p-8 max-w-md w-full text-center">
          <h1 className="text-2xl font-bold text-red-600 mb-4">アクセス拒否</h1>
          <p className="text-gray-700 mb-6">
            申し訳ありませんが、このページにアクセスする権限がありません。
          </p>
          <button
            onClick={handleLogout}
            className="w-full bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700 transition-colors"
          >
            ログアウト
          </button>
        </div>
      </div>
    );
  }

  const totalPages = Math.ceil(totalApplications / pageSize);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Image
              src="/images/mirai-ifa-logo.png"
              alt="みらいIFA"
              width={50}
              height={50}
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <div>
              <h1 className="text-2xl font-bold text-gray-900">
                管理者画面
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-6">
            <div className="text-right">
              <p className="text-sm text-gray-600">ログイン中</p>
              <p className="font-semibold text-gray-900">
                {adminUser.company_name}
              </p>
              <p className="text-sm text-gray-700">
                {adminUser.last_name} {adminUser.first_name}
              </p>
              <p className="text-xs text-gray-500">{adminUser.email}</p>
            </div>
            <button
              onClick={handleLogout}
              className="bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition-colors text-sm font-medium"
            >
              ログアウト
            </button>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex gap-8">
            <button
              onClick={() => setCurrentTab('applications')}
              className={`py-4 px-1 border-b-2 font-medium text-sm transition-colors ${
                currentTab === 'applications'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-700 hover:text-gray-900 hover:border-gray-300'
              }`}
            >
              申請一覧
            </button>
            {isOwner && <button
              onClick={() => setCurrentTab('admin-management')}
              className={`py-4 px-1 border-b-2 font-medium text-sm transition-colors ${
                currentTab === 'admin-management'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-700 hover:text-gray-900 hover:border-gray-300'
              }`}
            >
              管理者管理
            </button>}
            <button
              onClick={() => setCurrentTab('password')}
              className={`py-4 px-1 border-b-2 font-medium text-sm transition-colors ${
                currentTab === 'password'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-700 hover:text-gray-900 hover:border-gray-300'
              }`}
            >
              パスワード変更
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-6 py-8">
        {currentTab === 'applications' && (
          <>
            {accessToken && (
              <ApplicantRegistration
                currentToken={accessToken}
                onCreated={() => fetchApplications(currentPage)}
              />
            )}
        <form onSubmit={handleSearch}>
          <div className="flex flex-wrap items-end gap-3 mb-4">
            <label className="text-sm font-medium text-gray-700">
              住所
              <input
                type="text"
                value={filters.address}
                onChange={(event) => setFilters({ ...filters, address: event.target.value })}
                placeholder="住所で絞り込み"
                className="block mt-1 px-3 py-2 border border-gray-300 rounded-lg"
              />
            </label>
            <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 text-sm font-medium">
              絞り込む
            </button>
            <button type="button" onClick={clearFilters} className="border border-gray-300 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-100 text-sm font-medium">
              条件をクリア
            </button>
            <p className="text-sm text-gray-600 ml-auto">件数: {totalApplications}　ページ {currentPage} / {totalPages || 1}</p>
          </div>

        <div className="bg-white rounded-lg shadow overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-100 border-b border-gray-200">
                  <tr>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      氏名
                      <input aria-label="氏名で絞り込み" type="text" value={filters.full_name} onChange={(event) => setFilters({ ...filters, full_name: event.target.value })} className="block mt-2 w-32 px-2 py-1 border border-gray-300 rounded font-normal" />
                    </th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      フリガナ
                      <input aria-label="フリガナで絞り込み" type="text" value={filters.furigana} onChange={(event) => setFilters({ ...filters, furigana: event.target.value })} className="block mt-2 w-32 px-2 py-1 border border-gray-300 rounded font-normal" />
                    </th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      メール
                      <input aria-label="メールで絞り込み" type="text" value={filters.email} onChange={(event) => setFilters({ ...filters, email: event.target.value })} className="block mt-2 w-40 px-2 py-1 border border-gray-300 rounded font-normal" />
                    </th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      電話
                      <input aria-label="電話で絞り込み" type="text" value={filters.phone} onChange={(event) => setFilters({ ...filters, phone: event.target.value })} className="block mt-2 w-32 px-2 py-1 border border-gray-300 rounded font-normal" />
                    </th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      ステータス
                      <select aria-label="ステータスで絞り込み" value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })} className="block mt-2 w-32 px-2 py-1 border border-gray-300 rounded font-normal">
                        <option value="">すべて</option>
                        <option value="pending">待機中</option>
                        <option value="reviewing">審査中</option>
                        <option value="approved">承認</option>
                        <option value="rejected">却下</option>
                        <option value="on_hold">保留</option>
                        <option value="terminated">委託解除</option>
                      </select>
                    </th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      申請日
                      <input aria-label="申請日で絞り込み" type="date" value={filters.application_date} onChange={(event) => setFilters({ ...filters, application_date: event.target.value })} className="block mt-2 w-40 px-2 py-1 border border-gray-300 rounded font-normal" />
                    </th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-gray-900">
                      操作
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {listLoading ? (
                    <tr><td colSpan={7} className="p-8 text-center text-gray-500">申請一覧を読み込み中...</td></tr>
                  ) : listError ? (
                    <tr><td colSpan={7} className="p-8 text-center text-red-700" role="alert">{listError}</td></tr>
                  ) : applications.length === 0 ? (
                    <tr><td colSpan={7} className="p-8 text-center text-gray-500">該当する申請がありません</td></tr>
                  ) : applications.map((app) => (
                    <tr
                      key={app.id}
                      className="hover:bg-gray-50 cursor-pointer transition-colors"
                    >
                      <td className="px-6 py-4 text-sm text-gray-900 font-medium">
                        {app.full_name}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-700">
                        {app.furigana}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-700">
                        {app.email}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-700">
                        {app.phone}
                      </td>
                      <td className="px-6 py-4 text-sm">
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-medium ${
                            app.status === 'pending'
                              ? 'bg-yellow-100 text-yellow-800'
                              : app.status === 'reviewing'
                              ? 'bg-blue-100 text-blue-800'
                              : app.status === 'approved'
                              ? 'bg-green-100 text-green-800'
                              : app.status === 'rejected'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-gray-100 text-gray-800'
                          }`}
                        >
                          {app.status === 'pending'
                            ? '待機中'
                            : app.status === 'reviewing'
                            ? '審査中'
                            : app.status === 'approved'
                            ? '承認'
                            : app.status === 'rejected'
                            ? '却下'
                            : app.status === 'terminated'
                            ? '委託解除'
                            : '保留'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-700">
                        {new Date(app.created_at).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' })}
                      </td>
                      <td className="px-6 py-4 text-sm">
                        <button
                          type="button"
                          onClick={() => handleDetailClick(app)}
                          className="text-blue-600 hover:text-blue-800 font-medium"
                        >
                          詳細
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

          {/* Pagination */}
          {!listLoading && !listError && totalPages > 1 && (
            <div className="bg-gray-50 px-6 py-4 border-t border-gray-200 flex justify-between items-center">
              <button
                type="button"
                onClick={() => setCurrentPage(currentPage - 1)}
                disabled={currentPage === 1}
                className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                前へ
              </button>

              <div className="flex gap-2">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                  (page) => (
                    <button
                      key={page}
                      type="button"
                      onClick={() => setCurrentPage(page)}
                      className={`px-3 py-1 rounded-lg transition-colors ${
                        currentPage === page
                          ? 'bg-blue-600 text-white'
                          : 'border border-gray-300 text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      {page}
                    </button>
                  )
                )}
              </div>

              <button
                type="button"
                onClick={() => setCurrentPage(currentPage + 1)}
                disabled={currentPage === totalPages}
                className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                次へ
              </button>
            </div>
          )}
        </div>
        </form>
          </>
        )}

        {currentTab === 'admin-management' && isOwner && accessToken && (
          <AdminManagement
            currentToken={accessToken}
            currentAdminEmail={adminUser.email}
          />
        )}
        {currentTab === 'password' && <PasswordChange />}
      </main>

      {/* Detail Modal */}
      {showDetailModal && selectedApplication && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-lg shadow-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-4">
                <h2 className="text-xl font-bold text-gray-900">
                  申請詳細 - {selectedApplication.full_name}
                </h2>
                {!editMode && (
                  <button
                    onClick={() => setEditMode(true)}
                    className="text-blue-600 hover:text-blue-800 text-sm font-medium"
                  >
                    編集
                  </button>
                )}
              </div>
              <button
                onClick={() => {
                  setShowDetailModal(false);
                  setEditMode(false);
                }}
                disabled={deleting}
                className="text-gray-500 hover:text-gray-700 text-2xl font-bold"
              >
                ✕
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 space-y-6">
              {/* Basic Info */}
              <div>
                <h3 className="text-lg font-semibold text-gray-800 mb-4">
                  基本情報
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-2">氏名</label>
                    {editMode ? (
                      <input
                        type="text"
                        value={editData.full_name || ''}
                        onChange={(e) => setEditData({ ...editData, full_name: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    ) : (
                      <p className="text-gray-900">{selectedApplication.full_name}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-2">フリガナ</label>
                    {editMode ? (
                      <input
                        type="text"
                        value={editData.furigana || ''}
                        onChange={(e) => setEditData({ ...editData, furigana: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    ) : (
                      <p className="text-gray-900">{selectedApplication.furigana}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-2">生年月日</label>
                    {editMode ? (
                      <input
                        type="date"
                        value={editData.birth_date || ''}
                        onChange={(e) => setEditData({ ...editData, birth_date: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    ) : (
                      <p className="text-gray-900">{new Date(selectedApplication.birth_date).toLocaleDateString('ja-JP')}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-2">IFAタイプ</label>
                    {editMode ? (
                      <select
                        value={editData.ifa_type || 'general'}
                        onChange={(e) => setEditData({ ...editData, ifa_type: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="general">一般IFA</option>
                        <option value="specialist">専門IFA</option>
                      </select>
                    ) : (
                      <p className="text-gray-900">{selectedApplication.ifa_type === 'general' ? '一般IFA' : '専門IFA'}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Contact Info */}
              <div>
                <h3 className="text-lg font-semibold text-gray-800 mb-4">連絡先</h3>
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-2">メールアドレス</label>
                    {editMode ? (
                      <input
                        type="email"
                        value={editData.email || ''}
                        onChange={(e) => setEditData({ ...editData, email: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    ) : (
                      <p className="text-gray-900">{selectedApplication.email}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-2">電話番号</label>
                    {editMode ? (
                      <input
                        type="tel"
                        value={editData.phone || ''}
                        onChange={(e) => setEditData({ ...editData, phone: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    ) : (
                      <p className="text-gray-900">{selectedApplication.phone}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Address */}
              <div>
                <h3 className="text-lg font-semibold text-gray-800 mb-4">住所</h3>
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-2">郵便番号</label>
                    {editMode ? (
                      <input
                        type="text"
                        value={editData.postal_code || ''}
                        onChange={(e) => setEditData({ ...editData, postal_code: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    ) : (
                      <p className="text-gray-900">{selectedApplication.postal_code || '-'}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-2">住所</label>
                    {editMode ? (
                      <input
                        type="text"
                        value={editData.address || ''}
                        onChange={(e) => setEditData({ ...editData, address: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    ) : (
                      <p className="text-gray-900">{selectedApplication.address}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Career */}
              <div>
                <h3 className="text-lg font-semibold text-gray-800 mb-4">経歴・所属</h3>
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-2">現在の所属</label>
                    {editMode ? (
                      <input
                        type="text"
                        value={editData.current_affiliation || ''}
                        onChange={(e) => setEditData({ ...editData, current_affiliation: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                        placeholder="会社名など"
                      />
                    ) : (
                      <p className="text-gray-900">{selectedApplication.current_affiliation || '-'}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-600 mb-2">経歴サマリー</label>
                    {editMode ? (
                      <textarea
                        value={editData.career_summary || ''}
                        onChange={(e) => setEditData({ ...editData, career_summary: e.target.value })}
                        rows={3}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                        placeholder="金融業界での経歴をご記入ください..."
                      />
                    ) : (
                      <p className="text-gray-900 whitespace-pre-wrap">{selectedApplication.career_summary || '-'}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Admin Section */}
              <div className="border-t pt-6">
                <h3 className="text-lg font-semibold text-gray-800 mb-4">管理情報</h3>

                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">ステータス</label>
                    <select
                      value={editData.status || 'pending'}
                      onChange={(e) => setEditData({ ...editData, status: e.target.value as ApplicationStatus })}
                      disabled={!editMode}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
                    >
                      <option value="pending">待機中</option>
                      <option value="reviewing">審査中</option>
                      <option value="approved">承認</option>
                      <option value="rejected">却下</option>
                      <option value="on_hold">保留</option>
                      <option value="terminated">委託解除</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">管理者メモ</label>
                    <textarea
                      value={editData.admin_memo || ''}
                      onChange={(e) => setEditData({ ...editData, admin_memo: e.target.value })}
                      rows={4}
                      disabled={!editMode}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
                      placeholder="管理者向けメモ..."
                    />
                  </div>

                  <div className="text-sm text-gray-600 bg-gray-50 p-4 rounded-lg">
                    <p>申請日時: {new Date(selectedApplication.created_at).toLocaleString('ja-JP')}</p>
                    <p>更新日時: {new Date(selectedApplication.updated_at).toLocaleString('ja-JP')}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="sticky bottom-0 bg-gray-50 border-t border-gray-200 px-6 py-4 flex justify-end gap-3">
              {!editMode && (
                <button
                  type="button"
                  onClick={handleDeleteApplication}
                  disabled={deleting}
                  className="mr-auto px-6 py-2 rounded-lg bg-red-700 text-white hover:bg-red-800 disabled:bg-gray-400 disabled:cursor-not-allowed font-medium"
                >
                  {deleting ? '削除中...' : '申請を削除'}
                </button>
              )}
              {editMode && (
                <button
                  onClick={() => {
                    setEditMode(false);
                    setEditData(selectedApplication);
                  }}
                  className="px-6 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 transition-colors font-medium"
                >
                  キャンセル
                </button>
              )}
              <button
                onClick={() => {
                  if (editMode) {
                    handleUpdateApplication();
                  } else {
                    setShowDetailModal(false);
                  }
                }}
                disabled={updating || deleting}
                className={`px-6 py-2 rounded-lg transition-colors font-medium ${
                  editMode
                    ? 'bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-400'
                    : 'border border-gray-300 text-gray-700 hover:bg-gray-100'
                } disabled:cursor-not-allowed`}
              >
                {editMode ? (updating ? '更新中...' : '保存') : '閉じる'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminLoginPage({
  onLoginSuccess,
}: {
  onLoginSuccess: (user: AdminUser, token: string, isOwner: boolean) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const supabaseRef = useRef<SupabaseClient | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      if (!supabaseRef.current) {
        const { createClient } = require('@/lib/supabase');
        supabaseRef.current = createClient();
      }

      const { error: authError } = await supabaseRef.current!.auth.signInWithPassword({
        email,
        password,
      });

      if (authError) {
        setError(authError.message);
        setLoading(false);
        return;
      }

      const { data: { session } } = await supabaseRef.current!.auth.getSession();
      if (!session) {
        setError('セッション取得に失敗しました');
        setLoading(false);
        return;
      }

      const response = await fetch('/api/admin/check', {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (!response.ok) {
        setError('管理者として認識されていません');
        await supabaseRef.current!.auth.signOut();
        setLoading(false);
        return;
      }

      const data = await response.json();
      onLoginSuccess(data.data, session.access_token, data.isOwner === true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ログインエラーが発生しました'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg shadow-xl p-8 max-w-md w-full">
        <div className="mb-6 flex justify-center">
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
        <h1 className="text-2xl font-bold text-gray-900 mb-2 text-center">
          管理者ログイン
        </h1>
        <p className="text-gray-600 text-center mb-6">
          管理者用の認証情報でログインしてください
        </p>

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              メールアドレス
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@example.com"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              パスワード
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded text-sm">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 text-white font-bold py-2 px-4 rounded-lg hover:bg-blue-700 transition-colors disabled:bg-gray-400 disabled:cursor-not-allowed"
          >
            {loading ? 'ログイン中...' : 'ログイン'}
          </button>
        </form>
      </div>
    </div>
  );
}
