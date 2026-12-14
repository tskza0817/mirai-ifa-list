'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import type { SupabaseClient } from '@supabase/supabase-js';
import AdminManagement from '@/components/AdminManagement';
import ApplicationWorkspace from '@/components/ApplicationWorkspace';
import PasswordChange from '@/components/PasswordChange';
import type { AdminUser } from '@/types/application';

export default function AdminPage() {
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [currentTab, setCurrentTab] = useState<'applications' | 'admin-management' | 'password'>('applications');
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const supabaseRef = useRef<SupabaseClient | null>(null);

  useEffect(() => {
    if (!supabaseRef.current) {
      const { createClient } = require('@/lib/supabase');
      supabaseRef.current = createClient();
    }

    const checkAdmin = async () => {
      try {
        const { data: { session } } = await supabaseRef.current!.auth.getSession();
        if (!session) return;
        const response = await fetch('/api/admin/check', {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        if (!response.ok) {
          setAccessDenied(true);
          return;
        }
        const data = await response.json();
        setAdminUser(data.data);
        setIsOwner(data.isOwner === true);
        setAccessToken(session.access_token);
      } catch (error) {
        console.error('Admin check error:', error);
        setAccessDenied(true);
      } finally {
        setLoading(false);
      }
    };
    checkAdmin();
  }, []);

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
  };

  if (loading) {
    return <div className="min-h-screen bg-gray-50 flex items-center justify-center text-gray-600">読み込み中...</div>;
  }

  if (accessDenied) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-lg shadow-lg p-8 max-w-md w-full text-center">
          <h1 className="text-xl font-bold text-gray-900 mb-4">アクセスできません</h1>
          <p className="text-gray-700 mb-6">管理者権限またはログイン情報を確認してください。</p>
          <button onClick={handleLogout} className="w-full bg-blue-600 text-white py-2 px-4 rounded-lg hover:bg-blue-700">ログアウト</button>
        </div>
      </div>
    );
  }

  if (!adminUser || !accessToken) {
    return <AdminLoginPage onLoginSuccess={(user, token, owner) => {
      setAdminUser(user);
      setAccessToken(token);
      setIsOwner(owner);
      setAccessDenied(false);
    }} />;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Image src="/images/mirai-ifa-logo.png" alt="みらいIFA" width={50} height={50} />
            <h1 className="text-xl font-bold text-gray-900">管理者画面</h1>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right text-sm text-gray-600">
              <p className="font-semibold text-gray-900">{adminUser.company_name}</p>
              <p>{adminUser.last_name} {adminUser.first_name}</p>
              <p className="text-xs">{adminUser.email}</p>
            </div>
            <button onClick={handleLogout} className="border border-gray-300 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-50 text-sm font-medium">ログアウト</button>
          </div>
        </div>
      </header>
      <nav className="bg-white border-b border-gray-200" aria-label="管理メニュー">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex gap-6 overflow-x-auto">
          {([
            ['applications', '申請一覧'],
            ...(isOwner ? [['admin-management', '管理者管理'] as const] : []),
            ['password', 'パスワード変更'],
          ] as const).map(([tab, label]) => (
            <button key={tab} onClick={() => setCurrentTab(tab)} className={`whitespace-nowrap py-4 border-b-2 font-medium text-sm ${currentTab === tab ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-600 hover:text-gray-900'}`}>{label}</button>
          ))}
        </div>
      </nav>
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {currentTab === 'applications' && <ApplicationWorkspace currentToken={accessToken} />}
        {currentTab === 'admin-management' && isOwner && <AdminManagement currentToken={accessToken} currentAdminEmail={adminUser.email} />}
        {currentTab === 'password' && <PasswordChange />}
      </main>
    </div>
  );
}

function AdminLoginPage({ onLoginSuccess }: {
  onLoginSuccess: (user: AdminUser, token: string, isOwner: boolean) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const supabaseRef = useRef<SupabaseClient | null>(null);

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      if (!supabaseRef.current) {
        const { createClient } = require('@/lib/supabase');
        supabaseRef.current = createClient();
      }
      const { error: authError } = await supabaseRef.current!.auth.signInWithPassword({ email, password });
      if (authError) throw authError;
      const { data: { session } } = await supabaseRef.current!.auth.getSession();
      if (!session) throw new Error('セッション取得に失敗しました');
      const response = await fetch('/api/admin/check', { headers: { Authorization: `Bearer ${session.access_token}` } });
      if (!response.ok) {
        await supabaseRef.current!.auth.signOut();
        throw new Error('管理者として認識されていません');
      }
      const data = await response.json();
      onLoginSuccess(data.data, session.access_token, data.isOwner === true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ログインエラーが発生しました');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg shadow-xl p-8 max-w-md w-full">
        <div className="mb-6 flex justify-center"><Image src="/images/mirai-ifa-logo.png" alt="みらいIFA" width={100} height={100} priority /></div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2 text-center">管理者ログイン</h1>
        <p className="text-gray-600 text-center mb-6">管理者用の認証情報でログインしてください</p>
        <form onSubmit={handleLogin} className="space-y-4">
          <label className="block text-sm font-medium text-gray-700">メールアドレス
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="admin@example.com" className="mt-2 w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" required />
          </label>
          <label className="block text-sm font-medium text-gray-700">パスワード
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" required />
          </label>
          {error && <div role="alert" className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded text-sm">{error}</div>}
          <button type="submit" disabled={loading} className="w-full bg-blue-600 text-white font-bold py-2 px-4 rounded-lg hover:bg-blue-700 disabled:bg-gray-400">{loading ? 'ログイン中...' : 'ログイン'}</button>
        </form>
      </div>
    </div>
  );
}
