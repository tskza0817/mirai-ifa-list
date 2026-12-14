# みらいIFA 登録申請・管理画面

Next.js（App Router）+ TypeScript + Tailwind CSS + Supabase連携で構築されたIFA登録申請システムです。

## 機能概要

### 1. IFA登録申請画面（`/`）
- 申請者向けの登録申請フォーム
- 必須項目のバリデーション
- 送信後、受付IDを含む完了画面を表示

### 2. 管理者専用画面（`/admin`）
- 管理者ログイン機能（メール・パスワード認証）
- ログイン後、「パスワード変更」タブから本人のパスワードを変更（8文字以上）
- ステータス別の全件集計と、申請一覧のステータス絞り込み
- 一覧で選択した申請者の詳細表示と管理情報の編集
- 申請全体と各大項目の最終更新日時・更新者を表示
- 有効な管理者は確認のうえ申請情報と紐付くログインアカウントを削除可能
- 管理者と共用、または他の申請にも紐付くアカウントは削除できません
- ステータス変更（委託解除を含む）と管理者メモの保存
- 管理者管理は所有者のみ利用可能

### 3. 申請者マイページ（`/mypage`）
- 新規申請時にログイン用の仮パスワードをメールで送信
- ログイン後、自分の申請内容・進捗の確認、申請内容とパスワードの変更が可能
- 申請内容の連絡先メールアドレスを変更しても、ログインIDは変わりません
- アカウントに紐付いていない過去の申請は、申請者マイページには表示されません
- 同じメールアドレスでの新規申請は受け付けません
- 同じメールアドレスでも、管理者と申請者は別々のアカウント・パスワードを使用します
- 申請者の認証には内部専用IDを使用し、案内メールとログイン画面では実際のメールアドレスを使用します

## ファイル構成

```
mirai_ifa_list/
├── supabase/
│   └── migrations/
│       ├── 001_init_ifa_applications.sql    # DB初期化スクリプト
│       ├── 002_applicant_accounts.sql       # 申請者アカウント
│       └── 003_application_deletion_and_status.sql # 削除・ステータス
├── src/
│   ├── app/
│   │   ├── layout.tsx                       # ルートレイアウト
│   │   ├── page.tsx                         # IFA申請画面
│   │   ├── globals.css                      # グローバルスタイル
│   │   ├── admin/
│   │   │   └── page.tsx                     # 管理画面
│   │   └── api/
│   │       ├── admin/
│   │       │   └── check/route.ts           # 管理者検証API
│   │       └── applications/
│   │           ├── route.ts                 # 申請一覧取得・新規申請POST
│   │           └── [id]/route.ts            # 詳細取得・更新・削除API
│   ├── lib/
│   │   ├── supabase.ts                      # ブラウザ用Supabaseクライアント
│   │   └── supabase-server.ts               # サーバー側Supabaseクライアント
│   └── types/
│       └── application.ts                   # TypeScript型定義
├── public/
│   └── images/
│       └── mirai-ifa-logo.png               # ロゴ画像
├── tsconfig.json
├── tailwind.config.ts
├── postcss.config.js
├── next.config.js
├── package.json
└── .env.example
```

## セットアップ手順

### 1. 環境変数の設定

`.env.local` ファイルを作成し、Supabase プロジェクトの認証情報を設定します：

```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
GMAIL_EMAIL=your_gmail_address
GMAIL_APP_PASSWORD=your_gmail_app_password
NEXT_PUBLIC_APP_URL=https://your-app-url
```

### 2. Supabase データベースの初期化

Supabase コンソールにて、`supabase/migrations/001_init_ifa_applications.sql` のSQLを実行します：

- `admin_users` テーブル作成
- `ifa_applications` テーブル作成
- RLS（Row Level Security）ポリシー設定
- 初期管理者レコード登録（`t-aoki@onefp.co.jp`）

既存環境では、アプリの公開に合わせて `supabase/migrations/002_applicant_accounts.sql` も実行してください。このSQLは旧バージョンの匿名申請を停止するため、適用後は速やかに新バージョンを公開してください。

申請削除と「委託解除」ステータスには `supabase/migrations/003_application_deletion_and_status.sql` の適用が必要です。アプリの公開前に適用してください。申請にアカウントが紐付いていない場合は、申請情報のみ削除します。

更新者の記録には `supabase/migrations/005_application_update_metadata.sql` が必要です。新バージョンを公開する前に適用してください。適用前の更新者・項目別の更新日時は不明として表示します。実際に値が変わった大項目ごとの最終更新のみを記録し、履歴は保持しません。

認証分離の公開時は、登録やパスワード変更を停止したメンテナンス時間を設け、次の順で作業してください。申請者は公開後に再ログインする必要があります。

1. Node.js 24で `node scripts/migrate-applicant-auth.cjs` を実行し、移行対象とエラーの有無を確認します。これは変更を行いません。
2. `003_application_deletion_and_status.sql` を適用します。
3. `node scripts/migrate-applicant-auth.cjs --apply` を実行し、既存の申請者アカウントのログインIDを内部用IDに変更します。パスワードは変更されません。
4. 新しいアプリを公開し、ログインを確認してメンテナンスを解除します。

スクリプトは、既存の管理者と共用されているアカウントや内部用IDの重複を検出すると、変更前に停止します。途中でエラーが起きた場合は内容を解消したうえで再実行できます。移行中に登録やパスワード変更を行うと安全性を確保できないため、必ず停止してください。スクリプトは対象環境のSupabase URLとService Role Keyを使用します。

`@applicant.invalid` は内部認証専用のため、実際の申請者・管理者のメールアドレスとして登録できません。Supabase標準のメール認証・パスワード再設定を内部ID宛に送ることはできません。

申請時の案内メール送信にはGmailのアプリパスワードが必要です。送信できない場合、申請を取り消し、画面にエラーを表示します。

### 3. 初期管理者のパスワード設定

Supabase コンソールの Auth セクションで、初期管理者メールアドレス（`t-aoki@onefp.co.jp`）のユーザーを作成し、パスワードを設定します。

### 4. 依存パッケージのインストール

```bash
npm install
```

### 5. 開発サーバーの起動

```bash
npm run dev
```

http://localhost:3000 にアクセスしてください。

## API エンドポイント

### POST `/api/applications`
新規IFA申請を登録します。認証不要（Anonymous アクセス許可）

**Request Body:**
```json
{
  "full_name": "山田太郎",
  "furigana": "ヤマダタロウ",
  "birth_date": "1990-01-01",
  "email": "example@example.com",
  "phone": "090-1234-5678",
  "postal_code": "123-4567",
  "address": "東京都千代田区...",
  "current_affiliation": "会社名",
  "career_summary": "経歴サマリー",
  "ifa_type": "general",
  "compliance_agreed": true
}
```

### GET `/api/applications`
申請一覧を取得します（管理者のみ）

**Query Parameters:**
- `page`: ページ番号（デフォルト: 1）
- `status`: ステータスフィルタ（pending, reviewing, approved, rejected, on_hold, terminated）
- `search`: キーワード検索
- `full_name`, `furigana`, `email`, `phone`, `address`: 各項目の部分一致フィルタ（複数指定時はすべてに一致）
- `application_date`: 申請日（`YYYY-MM-DD`、日本時間）

**Headers:**
```
Authorization: Bearer <admin_access_token>
```

### GET `/api/applications/[id]`
申請詳細を取得します（管理者のみ）

**Headers:**
```
Authorization: Bearer <admin_access_token>
```

### PATCH `/api/applications/[id]`
申請のステータスと管理者メモを更新します（管理者のみ）

**Request Body:**
```json
{
  "status": "reviewing",
  "admin_memo": "確認中..."
}
```

**Headers:**
```
Authorization: Bearer <admin_access_token>
```

### DELETE `/api/applications/[id]`
申請と紐付くアカウントを削除します（有効な管理者のみ）。管理者と共用、または複数の申請に紐付くアカウントの場合は削除せず、409を返します。

### GET `/api/admin/check`
ログインユーザーの管理者情報を取得します（認証必須）

**Headers:**
```
Authorization: Bearer <access_token>
```

## ステータス種別

| ステータス | 説明 |
|----------|------|
| `pending` | 待機中（初期状態） |
| `reviewing` | 審査中 |
| `approved` | 承認 |
| `rejected` | 却下 |
| `on_hold` | 保留 |
| `terminated` | 委託解除 |

## セキュリティ

- **RLS（Row Level Security）**: Supabase RLSで行レベルのアクセス制御を実装
- **認証トークン検証**: サーバー側APIで `Authorization: Bearer` トークンを検証
- **Service Role Key の隠蔽**: `SUPABASE_SERVICE_ROLE_KEY` はサーバー側環境変数のみで管理
- **個人情報の保護**: APIレスポンスやログに個人情報を直接出力しない

## 開発・ビルド

```bash
# 開発サーバー起動
npm run dev

# ビルド
npm run build

# プロダクション環境で起動
npm start

# リント実行
npm run lint
```

## ブラウザ互換性

- Chrome（最新版）
- Firefox（最新版）
- Safari（最新版）
- Edge（最新版）

## ライセンス

MIT
