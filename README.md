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
- 申請一覧のテーブル表示
- ステータス絞り込み機能
- キーワード検索（氏名・フリガナ・メール・電話・住所）
- 申請詳細の表示・編集
- ステータス変更と管理者メモの保存
- 管理者管理は所有者のみ利用可能

### 3. 申請者マイページ（`/mypage`）
- 新規申請時にログイン用の仮パスワードをメールで送信
- ログイン後、自分の申請内容・進捗の確認、申請内容とパスワードの変更が可能
- 申請内容の連絡先メールアドレスを変更しても、ログインIDは変わりません
- 既存申請者は「以前に申請した方の利用開始はこちら」から案内を請求し、ログイン後にメールの確認コードを入力すると、同じメールアドレスの過去の申請をすべて紐付けられます
- 同じメールアドレスでの新規申請は受け付けません

## ファイル構成

```
mirai_ifa_list/
├── supabase/
│   └── migrations/
│       └── 001_init_ifa_applications.sql    # DB初期化スクリプト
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
│   │           └── [id]/route.ts            # 詳細取得・更新API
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

既存環境では、アプリの公開に合わせて `supabase/migrations/002_applicant_accounts.sql` も実行してください。このSQLは旧バージョンの匿名申請を停止するため、適用後は速やかに新バージョンを公開してください。Supabase Authのリダイレクト許可URLに `https://your-app-url/mypage` を追加してください。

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
- `status`: ステータスフィルタ（pending, reviewing, approved, rejected, on_hold）
- `search`: キーワード検索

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
