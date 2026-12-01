'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase';
import PasswordChange from '@/components/PasswordChange';
import type { ApplicationStatus } from '@/types/application';

interface Application {
  id: string;
  created_at: string;
  full_name: string;
  furigana: string;
  birth_date: string;
  email: string;
  phone: string;
  postal_code: string | null;
  address: string;
  current_affiliation: string | null;
  career_summary: string | null;
  ifa_type: string;
  status: ApplicationStatus;
}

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
}

const statuses: Record<ApplicationStatus, string> = {
  pending: '待機中',
  reviewing: '審査中',
  approved: '承認',
  rejected: '却下',
  on_hold: '保留',
};

const fields: { name: keyof Omit<FormData, 'ifa_type' | 'career_summary'>; label: string; type: string; required: boolean }[] = [
  { name: 'full_name', label: '氏名', type: 'text', required: true },
  { name: 'furigana', label: 'フリガナ', type: 'text', required: true },
  { name: 'birth_date', label: '生年月日', type: 'date', required: true },
  { name: 'email', label: '連絡先メールアドレス', type: 'email', required: true },
  { name: 'phone', label: '電話番号', type: 'tel', required: true },
  { name: 'postal_code', label: '郵便番号', type: 'text', required: false },
  { name: 'address', label: '住所', type: 'text', required: true },
  { name: 'current_affiliation', label: '現在の所属', type: 'text', required: false },
];

export default function MyPage() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [password, setPassword] = useState('');
  const [setupMode, setSetupMode] = useState(false);
  const [tab, setTab] = useState<'applications' | 'password'>('applications');
  const [applications, setApplications] = useState<Application[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormData | null>(null);
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimCode, setClaimCode] = useState('');
  const [message, setMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const loadApplications = async () => {
    const { data: { session }, error } = await createClient().auth.getSession();
    if (error || !session) throw new Error('ログイン情報を確認できませんでした。');
    const response = await fetch('/api/mypage/applications', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '申請情報を取得できませんでした。');
    setApplications(result.data);
  };

  useEffect(() => {
    const initialize = async () => {
      try {
        const hash = new URLSearchParams(window.location.hash.slice(1));
        const accessToken = hash.get('access_token');
        const refreshToken = hash.get('refresh_token');
        const recovery = hash.get('type') === 'recovery';
        if (accessToken && refreshToken && recovery) {
          window.history.replaceState(null, '', window.location.pathname);
          const { error } = await createClient().auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error) throw error;
          setTab('password');
          setMessage({ type: 'success', text: '新しいパスワードを設定してください。' });
        } else if (hash.has('error')) {
          window.history.replaceState(null, '', window.location.pathname);
          throw new Error('リンクを確認できませんでした。利用開始を再度お申し込みください。');
        }
        const { data: { session }, error } = await createClient().auth.getSession();
        if (error) throw error;
        if (session) {
          setSignedIn(true);
          setLoginEmail(session.user.email || '');
          await loadApplications();
        }
      } catch (error) {
        setMessage({ type: 'error', text: error instanceof Error ? error.message : '読み込みに失敗しました。' });
      } finally {
        setLoading(false);
      }
    };
    initialize();
  }, []);

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      if (setupMode) {
        const response = await fetch('/api/mypage/setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: loginEmail }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || '利用開始を申し込めませんでした。');
        setMessage({ type: 'success', text: '対象の申請がある場合、利用開始の案内をメールでお送りします。' });
      } else {
        const { data, error } = await createClient().auth.signInWithPassword({ email: loginEmail, password });
        if (error) throw error;
        setSignedIn(true);
        setLoginEmail(data.user.email || loginEmail);
        setPassword('');
        await loadApplications();
      }
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : '処理に失敗しました。' });
    } finally {
      setBusy(false);
    }
  };

  const edit = (app: Application) => {
    setEditingId(app.id);
    setForm({
      full_name: app.full_name,
      furigana: app.furigana,
      birth_date: app.birth_date,
      email: app.email,
      phone: app.phone,
      postal_code: app.postal_code || '',
      address: app.address,
      current_affiliation: app.current_affiliation || '',
      career_summary: app.career_summary || '',
      ifa_type: app.ifa_type,
    });
    setMessage(null);
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form || !editingId) return;
    setBusy(true);
    setMessage(null);
    try {
      const { data: { session }, error } = await createClient().auth.getSession();
      if (error || !session) throw new Error('ログイン情報を確認できませんでした。');
      const response = await fetch(`/api/mypage/applications/${editingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify(form),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '申請情報を更新できませんでした。');
      setApplications((previous) => previous.map((app) => app.id === editingId ? result.data : app));
      setEditingId(null);
      setForm(null);
      setMessage({ type: 'success', text: '申請内容を更新しました。' });
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : '更新に失敗しました。' });
    } finally {
      setBusy(false);
    }
  };

  const claim = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const { data: { session }, error } = await createClient().auth.getSession();
      if (error || !session) throw new Error('ログイン情報を確認できませんでした。');
      const response = await fetch('/api/mypage/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ code: claimCode }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '申請を紐付けできませんでした。');
      await loadApplications();
      setClaimCode('');
      setClaimOpen(false);
      setMessage({ type: 'success', text: '申請をマイページに紐付けました。' });
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : '申請を紐付けできませんでした。' });
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    const { error } = await createClient().auth.signOut();
    if (error) {
      setMessage({ type: 'error', text: 'ログアウトできませんでした。再度お試しください。' });
      return;
    }
    setSignedIn(false);
    setApplications([]);
    setEditingId(null);
    setForm(null);
    setClaimOpen(false);
    setClaimCode('');
    setMessage(null);
    setTab('applications');
  };

  if (loading) return <div className="p-8 text-center">読み込み中...</div>;

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow">
        <div className="max-w-4xl mx-auto p-6 flex justify-between items-center gap-4">
          <h1 className="text-2xl font-bold text-gray-900">申請者マイページ</h1>
          {signedIn && <button onClick={logout} className="text-red-700 underline">ログアウト</button>}
        </div>
      </header>
      <main className="max-w-4xl mx-auto p-6 space-y-6">
        {message && (
          <div role={message.type === 'error' ? 'alert' : 'status'} className={`p-4 rounded-lg ${message.type === 'error' ? 'bg-red-50 text-red-800' : 'bg-green-50 text-green-800'}`}>
            {message.text}
          </div>
        )}
        {!signedIn ? (
          <div className="bg-white rounded-lg shadow p-6 max-w-lg">
            <h2 className="text-xl font-bold mb-4">{setupMode ? '既存申請者の利用開始' : 'ログイン'}</h2>
            <form onSubmit={handleLogin} className="space-y-4">
              <label className="block text-sm font-medium">メールアドレス
                <input type="email" autoComplete="email" required value={loginEmail} onChange={(event) => setLoginEmail(event.target.value)} className="block w-full mt-2 p-2 border rounded" />
              </label>
              {!setupMode && <label className="block text-sm font-medium">パスワード
                <input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className="block w-full mt-2 p-2 border rounded" />
              </label>}
              <button disabled={busy} className="bg-blue-600 text-white px-5 py-2 rounded disabled:bg-gray-400">
                {busy ? '処理中...' : setupMode ? '利用開始を申し込む' : 'ログイン'}
              </button>
            </form>
            <button type="button" onClick={() => { setSetupMode(!setupMode); setMessage(null); }} className="block mt-4 text-blue-700 underline">
              {setupMode ? 'ログイン画面へ' : '以前に申請した方の利用開始はこちら'}
            </button>
            <a href="/" className="block mt-4 text-blue-700 underline">新規申請はこちら</a>
          </div>
        ) : (
          <>
            <p className="text-sm text-gray-600">ログインID: {loginEmail}</p>
            <nav className="flex gap-6 border-b">
              <button onClick={() => { setTab('applications'); setMessage(null); }} className={`py-2 ${tab === 'applications' ? 'border-b-2 border-blue-600 text-blue-700' : ''}`}>申請内容</button>
              <button onClick={() => { setTab('password'); setMessage(null); }} className={`py-2 ${tab === 'password' ? 'border-b-2 border-blue-600 text-blue-700' : ''}`}>パスワード変更</button>
            </nav>
            {tab === 'password' ? <PasswordChange /> : (
              <>
                <div className="bg-white rounded-lg shadow p-6">
                  <button type="button" onClick={() => setClaimOpen(!claimOpen)} className="text-blue-700 underline">
                    以前の申請を紐付ける
                  </button>
                  {claimOpen && (
                    <form onSubmit={claim} className="mt-4 space-y-3">
                      <p className="text-sm text-gray-600">利用開始の案内メールに記載された8桁の確認コードを入力してください。コードをお持ちでない場合は、ログアウト後に利用開始をお申し込みください。</p>
                      <label className="block text-sm font-medium">確認コード
                        <input required inputMode="numeric" pattern="[0-9]{8}" maxLength={8} value={claimCode} onChange={(event) => setClaimCode(event.target.value)} className="block w-full max-w-xs mt-2 p-2 border rounded" />
                      </label>
                      <button disabled={busy} className="bg-blue-600 text-white px-5 py-2 rounded disabled:bg-gray-400">{busy ? '確認中...' : '申請を紐付ける'}</button>
                    </form>
                  )}
                </div>
                {applications.length === 0 && <p>表示できる申請はありません。</p>}
                {applications.map((app) => (
                  <section key={app.id} className="bg-white rounded-lg shadow p-6 space-y-4">
                    <h2 className="text-lg font-bold">申請ID: {app.id}</h2>
                    <p>申請状況: {statuses[app.status] || app.status}</p>
                    {editingId === app.id && form ? (
                      <form onSubmit={save} className="space-y-4">
                        {fields.map((field) => (
                          <label key={field.name} className="block text-sm font-medium">
                            {field.label}
                            <input type={field.type} required={field.required} value={form[field.name]} onChange={(event) => setForm({ ...form, [field.name]: event.target.value })} className="block w-full mt-2 p-2 border rounded" />
                          </label>
                        ))}
                        <p className="text-sm text-gray-600">連絡先を変更してもログインIDは変わりません。</p>
                        <label className="block text-sm font-medium">IFAタイプ
                          <select value={form.ifa_type} onChange={(event) => setForm({ ...form, ifa_type: event.target.value })} className="block w-full mt-2 p-2 border rounded">
                            <option value="general">一般IFA</option>
                            <option value="specialist">専門IFA</option>
                          </select>
                        </label>
                        <label className="block text-sm font-medium">経歴サマリー
                          <textarea value={form.career_summary} onChange={(event) => setForm({ ...form, career_summary: event.target.value })} rows={4} className="block w-full mt-2 p-2 border rounded" />
                        </label>
                        <div className="flex gap-4">
                          <button disabled={busy} className="bg-blue-600 text-white px-5 py-2 rounded disabled:bg-gray-400">{busy ? '保存中...' : '保存'}</button>
                          <button type="button" disabled={busy} onClick={() => { setEditingId(null); setForm(null); }} className="px-5 py-2 border rounded">キャンセル</button>
                        </div>
                      </form>
                    ) : (
                      <>
                        <dl className="grid gap-3 sm:grid-cols-2">
                          {fields.map((field) => <div key={field.name}><dt className="text-sm text-gray-500">{field.label}</dt><dd className="whitespace-pre-wrap break-words">{app[field.name] || '未入力'}</dd></div>)}
                          <div><dt className="text-sm text-gray-500">IFAタイプ</dt><dd>{app.ifa_type === 'specialist' ? '専門IFA' : '一般IFA'}</dd></div>
                          <div><dt className="text-sm text-gray-500">経歴サマリー</dt><dd className="whitespace-pre-wrap break-words">{app.career_summary || '未入力'}</dd></div>
                        </dl>
                        <button onClick={() => edit(app)} className="bg-blue-600 text-white px-5 py-2 rounded">申請内容を編集</button>
                      </>
                    )}
                  </section>
                ))}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
