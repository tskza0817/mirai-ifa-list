'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import ApplicantRegistration from '@/components/ApplicantRegistration';
import { createClient } from '@/lib/supabase';
import type { ApplicationStatus, ApplicationUpdate, IFAApplication } from '@/types/application';

const statuses: { value: ApplicationStatus; label: string; badge: string }[] = [
  { value: 'pending', label: '新規受付', badge: 'bg-sky-50 text-sky-800' },
  { value: 'reviewing', label: '確認中', badge: 'bg-indigo-50 text-indigo-800' },
  { value: 'approved', label: '承認済', badge: 'bg-emerald-50 text-emerald-800' },
  { value: 'on_hold', label: '保留・差戻し', badge: 'bg-amber-50 text-amber-800' },
  { value: 'rejected', label: '見送り', badge: 'bg-rose-50 text-rose-800' },
  { value: 'terminated', label: '委託解除', badge: 'bg-gray-100 text-gray-700' },
];

type Counts = Record<ApplicationStatus | 'all', number>;
type ListResponse = { data: IFAApplication[]; total: number; counts: Counts };
const pageSize = 20;

function StatusBadge({ status }: { status: ApplicationStatus }) {
  const item = statuses.find((entry) => entry.value === status);
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${item?.badge ?? 'bg-gray-100 text-gray-700'}`}>{item?.label ?? status}</span>;
}

function formatDate(value: string, time = false) {
  return time
    ? new Date(value).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' })
    : new Date(value).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo' });
}

function DetailField({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-gray-500 mb-1">{label}</dt>
      <dd className="text-sm text-gray-900 whitespace-pre-wrap break-words">{value || '—'}</dd>
    </div>
  );
}

function updateActor(update: ApplicationUpdate) {
  if (update.role === 'applicant') return `申請者本人（${update.name}）`;
  if (update.role === 'admin') return `管理者（${update.name}）`;
  return '不明';
}

function SectionHeading({ title, update }: { title: string; update?: ApplicationUpdate }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 className="font-semibold text-gray-900">{title}</h3>
      <p className="text-xs text-gray-500">
        {update ? `最終更新: ${formatDate(update.at, true)} / ${updateActor(update)}` : '更新記録なし'}
      </p>
    </div>
  );
}

export default function ApplicationWorkspace({ currentToken }: { currentToken: string }) {
  const [applications, setApplications] = useState<IFAApplication[]>([]);
  const [selected, setSelected] = useState<IFAApplication | null>(null);
  const [status, setStatus] = useState<ApplicationStatus | ''>('');
  const [memo, setMemo] = useState('');
  const [filter, setFilter] = useState<ApplicationStatus | ''>('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const requestRef = useRef(0);
  const clientRef = useRef<ReturnType<typeof createClient> | null>(null);

  const getToken = useCallback(async () => {
    if (!clientRef.current) clientRef.current = createClient();
    const { data: { session }, error: sessionError } = await clientRef.current.auth.getSession();
    if (sessionError || !session) throw new Error('ログイン情報を確認できませんでした。再度ログインしてください。');
    return session.access_token;
  }, []);

  const fetchApplications = useCallback(async () => {
    const requestId = ++requestRef.current;
    setLoading(true);
    setError('');
    try {
      const token = await getToken();
      const params = new URLSearchParams({ page: String(page) });
      if (filter) params.set('status', filter);
      const response = await fetch(`/api/applications?${params}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error('申請一覧と集計を取得できませんでした。');
      const result: ListResponse = await response.json();
      if (requestId === requestRef.current) {
        setApplications(result.data);
        setTotal(result.total);
        setCounts(result.counts);
      }
    } catch (err) {
      console.error('Fetch applications error:', err);
      if (requestId === requestRef.current) setError(err instanceof Error ? err.message : '申請一覧を取得できませんでした。');
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [filter, getToken, page]);

  useEffect(() => {
    const request = requestRef;
    void fetchApplications();
    return () => { request.current++; };
  }, [fetchApplications]);

  const changeFilter = (value: ApplicationStatus | '') => {
    setFilter(value);
    setPage(1);
  };

  const selectApplication = (application: IFAApplication) => {
    setSelected(application);
    setStatus(application.status);
    setMemo(application.admin_memo || '');
    setSaveMessage('');
  };

  const save = async () => {
    if (!selected || !status || saving) return;
    setSaving(true);
    setSaveMessage('');
    try {
      const token = await getToken();
      const response = await fetch(`/api/applications/${selected.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status, admin_memo: memo }),
      });
      if (!response.ok) throw new Error('申請情報を保存できませんでした。');
      const result: { data: IFAApplication } = await response.json();
      requestRef.current++;
      setSelected(result.data);
      setStatus(result.data.status);
      setMemo(result.data.admin_memo || '');
      setApplications((previous) => previous.flatMap((item) =>
        item.id === result.data.id ? (filter && filter !== result.data.status ? [] : [result.data]) : [item]
      ));
      if (filter && filter === selected.status && filter !== result.data.status) setTotal((previous) => previous - 1);
      if (selected.status !== result.data.status) {
        setCounts((previous) => previous && ({
          ...previous,
          [selected.status]: previous[selected.status] - 1,
          [result.data.status]: previous[result.data.status] + 1,
        }));
      }
      setSaveMessage('保存しました。');
      if (filter && filter !== result.data.status && page > 1 && applications.length === 1) setPage(page - 1);
      else await fetchApplications();
    } catch (err) {
      console.error('Update application error:', err);
      setSaveMessage(err instanceof Error ? err.message : '保存に失敗しました。');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!selected || deleting) return;
    if (!window.confirm(`${selected.full_name}さんの申請情報と紐付くログインアカウントを削除しますか？\nこの操作は取り消せません。`)) return;
    setDeleting(true);
    try {
      const token = await getToken();
      const response = await fetch(`/api/applications/${selected.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '申請情報を削除できませんでした。');
      requestRef.current++;
      setSelected(null);
      setApplications((previous) => previous.filter((item) => item.id !== selected.id));
      setTotal((previous) => Math.max(0, previous - 1));
      setCounts((previous) => previous && ({ ...previous, all: previous.all - 1, [selected.status]: previous[selected.status] - 1 }));
      alert('申請情報を削除しました。紐付くログインアカウントがある場合は、併せて削除しました。');
      if (page > 1 && applications.length === 1) setPage(page - 1);
      else await fetchApplications();
    } catch (err) {
      console.error('Delete application error:', err);
      alert(err instanceof Error ? err.message : '申請情報を削除できませんでした。');
    } finally {
      setDeleting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <>
      <ApplicantRegistration currentToken={currentToken} onCreated={fetchApplications} />
      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white px-5 py-4">
        <label className="flex items-center gap-3 text-sm font-semibold text-gray-700">
          ステータス
          <select value={filter} disabled={saving || deleting} onChange={(event) => changeFilter(event.target.value as ApplicationStatus | '')} className="rounded-lg border border-gray-300 bg-white px-3 py-2 font-normal text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500">
            <option value="">すべて</option>
            {statuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <p className="text-sm text-gray-500 sm:ml-auto">該当 {total.toLocaleString()}件</p>
      </div>
      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,28fr)_minmax(0,72fr)] items-start">
        <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm" aria-label="申請一覧">
          <div className="bg-blue-800 px-5 py-4 text-white">
            <h2 className="font-semibold">一覧</h2>
            <p className="mt-1 text-xs text-blue-100">申請者を選択して詳細を確認</p>
          </div>
          <div className="divide-y divide-gray-100">
            {loading ? <p className="p-6 text-sm text-gray-500">読み込み中...</p>
              : error ? <p className="p-6 text-sm text-gray-500">一覧を表示できません。</p>
              : applications.length === 0 ? <p className="p-6 text-sm text-gray-500">該当する申請がありません</p>
              : applications.map((app) => (
                <button type="button" key={app.id} disabled={saving || deleting} onClick={() => selectApplication(app)} aria-pressed={selected?.id === app.id} className={`w-full border-l-4 px-4 py-4 text-left transition-colors ${selected?.id === app.id ? 'border-blue-600 bg-yellow-50' : 'border-transparent hover:bg-gray-50'}`}>
                  <span className="block font-semibold text-gray-900 break-words">{app.full_name}</span>
                  <span className="mt-1 block text-xs text-gray-500">{app.furigana}</span>
                  <span className="mt-3 flex flex-wrap items-center justify-between gap-2"><StatusBadge status={app.status} /><span className="text-xs text-gray-500">{formatDate(app.created_at)}</span></span>
                </button>
              ))}
          </div>
          {totalPages > 1 && <div className="flex items-center justify-between gap-2 border-t border-gray-200 px-4 py-3 text-sm">
            <button type="button" onClick={() => setPage(page - 1)} disabled={page <= 1 || loading || saving || deleting} className="text-blue-700 disabled:text-gray-400">前へ</button>
            <span className="text-gray-500">{page} / {totalPages}</span>
            <button type="button" onClick={() => setPage(page + 1)} disabled={page >= totalPages || loading || saving || deleting} className="text-blue-700 disabled:text-gray-400">次へ</button>
          </div>}
        </section>
        <section className="min-w-0 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8">
          {!selected ? (
            <>
              <p className="text-xs font-semibold tracking-wider text-blue-700">APPLICATION OVERVIEW</p>
              <h2 className="mt-2 text-xl font-bold text-gray-900">ステータス別集計</h2>
              <p className="mt-2 text-sm text-gray-500">すべての申請を集計しています。カードを選択すると一覧を絞り込めます。</p>
              {counts ? <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {[{ value: '' as const, label: '全申請数', badge: 'bg-blue-50 text-blue-800' }, ...statuses].map((item) => (
                  <button type="button" key={item.value} onClick={() => changeFilter(item.value)} className={`rounded-xl border p-5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40 ${filter === item.value ? 'border-blue-400 bg-blue-50/30' : 'border-gray-200'}`}>
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${item.badge}`}>{item.label}</span>
                    <span className="mt-5 block text-3xl font-bold text-gray-900">{counts[item.value || 'all'].toLocaleString()}<span className="ml-1 text-sm font-normal text-gray-500">名</span></span>
                  </button>
                ))}
              </div> : <p className="mt-6 text-sm text-gray-500">{error ? '集計を表示できません。' : '集計を読み込み中...'}</p>}
            </>
          ) : (
            <>
              <button type="button" disabled={saving || deleting} onClick={() => setSelected(null)} className="text-sm font-medium text-blue-700 hover:text-blue-900 disabled:opacity-50">← ステータス別集計に戻る（選択解除）</button>
              <div className="mt-6 flex flex-wrap items-start justify-between gap-4 border-b border-gray-200 pb-6">
                <div><p className="text-sm text-gray-500">{selected.furigana}</p><h2 className="mt-1 text-2xl font-bold text-gray-900">{selected.full_name}</h2><p className="mt-2 text-xs text-gray-500 break-all">受付ID: {selected.id}</p></div>
                <StatusBadge status={selected.status} />
              </div>
              <div className="space-y-7 py-6">
                <div><SectionHeading title="基本情報" update={selected.update_metadata?.basic} /><dl className="grid gap-5 sm:grid-cols-2">
                  <DetailField label="氏名" value={selected.full_name} /><DetailField label="フリガナ" value={selected.furigana} />
                  <DetailField label="生年月日" value={selected.birth_date} /><DetailField label="IFAタイプ" value={selected.ifa_type === 'general' ? '一般IFA' : selected.ifa_type === 'specialist' ? '専門IFA' : selected.ifa_type} />
                  <DetailField label="コンプライアンスへの同意" value={selected.compliance_agreed ? '同意済み' : '未同意'} />
                </dl></div>
                <div><SectionHeading title="連絡先" update={selected.update_metadata?.contact} /><dl className="grid gap-5 sm:grid-cols-2">
                  <DetailField label="メールアドレス" value={selected.email} /><DetailField label="電話番号" value={selected.phone} />
                  <DetailField label="郵便番号" value={selected.postal_code} /><DetailField label="住所" value={selected.address} />
                </dl></div>
                <div><SectionHeading title="経歴・所属" update={selected.update_metadata?.career} /><dl className="grid gap-5">
                  <DetailField label="現在の所属" value={selected.current_affiliation} /><DetailField label="経歴サマリー" value={selected.career_summary} />
                </dl></div>
                <div className="rounded-xl bg-gray-50 p-5">
                  <SectionHeading title="管理情報" update={selected.update_metadata?.management} />
                  <div className="space-y-4">
                    <label className="block text-sm font-medium text-gray-700">ステータス
                      <select value={status} onChange={(event) => setStatus(event.target.value as ApplicationStatus)} disabled={saving || deleting} className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500">
                        {statuses.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                      </select>
                    </label>
                    <label className="block text-sm font-medium text-gray-700">管理者メモ
                      <textarea value={memo} onChange={(event) => setMemo(event.target.value)} disabled={saving || deleting} rows={4} className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="管理者向けメモ" />
                    </label>
                    <p className="text-xs leading-6 text-gray-500">
                      申請日時: {formatDate(selected.created_at, true)}<br />
                      更新日時: {formatDate(selected.update_metadata?.overall?.at ?? selected.updated_at, true)}<br />
                      更新者: {selected.update_metadata?.overall ? updateActor(selected.update_metadata.overall) : '不明（更新記録なし）'}
                    </p>
                    {saveMessage && <p role="status" className={`text-sm ${saveMessage === '保存しました。' ? 'text-emerald-700' : 'text-red-700'}`}>{saveMessage}</p>}
                    <div className="flex flex-wrap justify-between gap-3">
                      <button type="button" onClick={remove} disabled={saving || deleting} className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">{deleting ? '削除中...' : '申請を削除'}</button>
                      <button type="button" onClick={save} disabled={saving || deleting} className="rounded-lg bg-blue-700 px-6 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">{saving ? '保存中...' : '保存'}</button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
