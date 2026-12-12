# AGENTS.md - なんちゃらアイドル公式サイト開発ガイド

このファイルは、AIエージェント（Claude Code / Codex 等）がこのプロジェクトで作業する際の参考情報をまとめたものです。
Claude Code は `CLAUDE.md` の `@AGENTS.md` 経由でこのファイルを読みます（実体はこのファイル1つ）。

## プロジェクト概要

なんちゃらアイドルのスケジュール管理と情報発信のためのウェブサイト。Astro（静的サイトジェネレーター）で構築されています。

### 技術スタック

- **フレームワーク**: Astro 7.x
- **ホスティング**: Cloudflare Workers（Static Assets、`wrangler.jsonc`）
- **言語**: TypeScript
- **データ形式**: YAML（イベント・リリース情報）
- **スタイリング**: CSS（デフォルト）
- **ツール**: jq, yq, Node.js

## ディレクトリ構造

```
nantyara.com/
├── src/
│   ├── data/
│   │   ├── schedules/          # イベントスケジュール（YAML）
│   │   │   ├── 2026-01.yml     # 月ごとにファイル分割
│   │   │   ├── 2026-02.yml
│   │   │   └── ...
│   │   ├── venues.yml          # 会場マスタ（正名・別名・住所・URL・X）
│   │   └── releases.yml        # 音源リリース情報
│   ├── pages/                  # ルーティング
│   ├── components/             # 再利用可能なコンポーネント
│   └── layouts/                # レイアウトテンプレート
├── public/
│   └── events/                 # イベント画像（静的ファイル）
├── tools/                      # 開発支援ツール
│   ├── schedule-list           # スケジュール一覧表示
│   └── sync-timetree          # TimeTree同期
├── scripts/
│   └── validate-yaml.js        # YAML検証スクリプト
├── package.json
├── astro.config.mjs
└── wrangler.jsonc              # Cloudflare Workers (Static Assets) 設定
```

## データ管理

### スケジュールYAMLファイル

場所: `src/data/schedules/YYYY-MM.yml`

#### フィールド定義

| フィールド | 必須 | 型 | 説明 |
|----------|------|-----|------|
| `id` | ✓ | string | イベントの一意なID（`event-{slug}`形式） |
| `slug` | ✓ | string | URL用のスラッグ（`YYYYMMDD-{venue}`形式） |
| `date` | ✓ | string | 開始日時（`YYYY-MM-DD HH:MM:SS +0900`形式） |
| `end` | | string | 終了日時（オプション） |
| `title` | ✓ | string | イベントタイトル |
| `site` | ✓ | string | 会場名 |
| `labels` | | array | ラベルの配列（例：「マミソロ」「あおはるソロ」）。マミソロ=赤/あおはるソロ=青のアクセントが付く |
| `time_tbd` | | boolean | 開催時刻が未確定なら `true`（表示は「時間未定」、カレンダー登録は終日扱い） |
| `duplicate_ok` | | boolean | 同日・同会場に本当に別イベントが並ぶ場合（昼夜2公演等）に `true`。validate-yaml の重複エラーを抑止する |
| `acts` | | array | 対バン相手（共演アーティスト名）の配列。/acts の対バンDBの元データ。自分自身（なんちゃらアイドル・メンバーソロ名義）は入れない |
| `content` | ✓ | string | イベント詳細（Markdown可） |
| `images` | | array | 画像パスの配列 |

#### 例

```yaml
- id: event-20260212-lamama
  slug: 20260212-lamama
  date: 2026-02-12 19:00:00 +0900
  title: なんちゃらアイドル主催 大人の文化祭～バラエティだよ人生はvol.003～
  site: 渋谷 La.mama
  label: マミソロ
  content: |
    【出演】
    温-たずね-
    マグノリアの雫。
    S.B.Q.アイドル部

    開場/開演　18:30/19:00
    ADV　¥2,500＋1D
  images:
    - /events/20260212-lamama.jpeg
```

### リリース情報

場所: `src/data/releases.yml`

音源のリリース情報を管理。詳細はファイル内の既存エントリを参照。

## 開発ツール

### 1. schedule-list

スケジュールを一覧表示するコマンドラインツール。

**実装**: シェルスクリプト（Bash + yq + date）
**場所**: `tools/schedule-list`
**シンボリックリンク**: `~/bin/schedule-list`

**主な機能**:
- 月ごとのスケジュール表示
- 今後のイベントフィルタリング
- 日付順ソート
- カラー表示

**使用例**:
```bash
schedule-list                # 全イベント表示
schedule-list 2026-02        # 2026年2月のみ
schedule-list --upcoming     # 今後のイベントのみ
```

### 2. sync-timetree

TimeTree公開カレンダーからイベントをインポートするツール。

**実装**: シェルスクリプト（Bash + jq + yq + curl）
**場所**: `tools/sync-timetree`

**主な機能**:
- TimeTree APIからイベント取得
- 重複チェック（タイトル + 日付）
- ラベル情報の自動反映
- 月ごとのYAMLファイルへの自動追加
- 既存イベントの保護（上書きしない）

**使用例**:
```bash
sync-timetree                  # 12ヶ月分インポート
sync-timetree --months 6       # 6ヶ月分
sync-timetree --dry-run        # ドライラン
```

**重要な仕様**:
- 既存イベントは全月の `timetree_id` で照合する。19桁のIDは数値に変換せず文字列で比較する。
- 同期時に日本時間の開始日時を `timetree_synced_date` に、本文の `cksum`（CRCとバイト数）を
  `timetree_synced_content` に記録する。手で日時や本文を直すときはこの2項目を変更しない。
- 自動取り込み後に日時と本文が変わっていなければ、詳細付きでも延期に追従する。
  月をまたいでも slug・ID・画像は維持するので、slug の日付と開催日は異なる場合がある。
- 同期履歴のない旧データは、日時が一致して本文が同じか TBD のときに比較用の値を記録する。
  日時の食い違い、手動編集、終了日時指定などで自動移動できない場合は `manual review` が出る。
- **養子縁組**: `timetree_id` を持たない同日・同会場（正規化比較）のエントリが既にある場合
  （sync-x や手動で先に追加されたケース）、新規作成せずそのエントリに `timetree_id` を
  書き足して紐づける。候補が複数あるときは曖昧なのでスキップして警告（手動解決）
  - ⚠️ 正規化は空白除去＋小文字化のみなので、**カタカナ⇔英字の表記違いは縁組できない**
    （2026-07-17 実例: TimeTree「四谷アウトブレイク」⇔ 既存 site「四谷OUTBREAK」、
    「小岩ジョニーエンジェル」⇔「小岩JOHNNY ANGEL」）。dry-run で「+ 新規」と出ても
    同日の既存エントリが無いか目視確認し、同一イベントなら既存側に `timetree_id` を
    手で書き足してから本実行する（そのまま実行すると二重登録になる。validate-yaml の
    同日同会場チェックも表記が違うためすり抜ける）
- 手動編集済みの既存イベントは上書きしない
- **content が `TBD`（または `TBD` + 詳細リンク）のままの「未編集インポートイベント」に限り、TimeTree側の変更を追従更新する**:
  - content（note・link_url の追加）
  - 画像（`images` 未設定ならダウンロードして追加）
  - ラベル（`labels` 未設定なら追加）
  - タイトル（title と site が同値＝プレースホルダのままの場合のみ。title/site 両方を更新）
- yq への値の受け渡しは `strenv()` を使用（noteに引用符等が含まれても安全）
- ⚠️ **画像取り込みは JPEG 限定＋2MiB 上限**（`validate_image_file` が `image/jpeg` の mime を要求）。
  TimeTree の cover が PNG だと「⚠ Rejected image」で弾かれ、YAML への `images` 追記もされない
  （2026-08-03 実例: 8/18 渋谷La.mama の PNG 1.6MB）。リカバリ手順: API から
  `images.cover[0].url` を取得 → ダウンロード → `sips -s format jpeg -s formatOptions 85`
  で JPEG 化して `public/events/<slug>.jpg` に置き、yq で `images` を手動追記
- TimeTreeのラベル（`public_calendar_label.name`）を自動的にYAMLの`labels`フィールドに反映
- イベントのslugは `YYYYMMDD-timetree-{ID末尾8桁}` 形式で生成

### 定期自動実行（launchd）

- `~/Library/LaunchAgents/com.yancya.nantyara-timetree-sync.plist` が毎朝9:00に
  `~/.claude/scripts/nantyara-sync.sh` を起動（リポジトリ外・このMac固有）
- `/sync-timetree` は毎回、`/sync-x` は `.claude/sync-x-last-run` が3日以上前のときだけ `claude -p` で実行
- 追跡ファイルに未コミット変更がある／main以外にいる場合は丸ごとスキップ（人間の作業を邪魔しない）
- ログ: `~/.local/log/nantyara-timetree-sync.log`。停止: `touch ~/.config/nantyara-sync/disabled`
  （sync-x だけ止めるなら `sync-x-disabled`）

## TimeTree API仕様

### エンドポイント

```
GET https://timetreeapp.com/api/v2/public_calendars/{calendar_id}/public_events
```

### パラメータ

| パラメータ | 型 | 説明 |
|----------|-----|------|
| `from` | integer | 開始日時（UNIXタイムスタンプ、ミリ秒） |
| `to` | integer | 終了日時（UNIXタイムスタンプ、ミリ秒） |
| `utc_offset` | integer | UTCオフセット（秒、日本時間は32400） |

### リクエストヘッダー

```
X-Timetreea: web/2.1.0/en
Accept: application/json
```

### レスポンス構造

```json
{
  "paging": {
    "next_cursor": "...",
    "next": false
  },
  "public_events": [
    {
      "id": "...",
      "public_calendar_id": 1000186001,
      "public_calendar_label": {
        "label_id": 6,
        "name": "マミソロ",
        "color": 15153979
      },
      "title": "新宿drunken shrimp",
      "note": "イベント詳細...",
      "link_url": "https://...",
      "start_at": 1770714000000,
      "end_at": 1770714000000,
      "images": {
        "cover": [
          {
            "url": "https://...",
            "thumbnail_url": "https://..."
          }
        ]
      }
    }
  ]
}
```

## よくあるタスク

### イベント情報の追加

**手動追加の場合**:

1. 該当する月のYAMLファイルを開く（例：`src/data/schedules/2026-02.yml`）
2. 既存のエントリを参考に新しいイベントを追加
3. 画像がある場合は `public/events/` に配置
4. `npm run validate-yaml` で検証
5. コミット

**TimeTreeから自動インポートの場合**:

```bash
# ドライランで確認
sync-timetree --dry-run --months 3

# 実際にインポート
sync-timetree --months 3

# 結果を確認
git status
git diff src/data/schedules/

# コミット
git add src/data/schedules/
git commit -m "TimeTreeからイベントをインポート"
```

### イベント画像の追加

1. 画像を `public/events/` に配置
2. ファイル名は `YYYYMMDD-{slug}.jpeg` 形式を推奨
3. ⚠️ **2MiB 以上の画像を置くと `astro build` が PWA precache 上限エラーで失敗し、
   Cloudflare Workers のデプロイが止まる**（2026-07-06 に 2.5MB の PNG で実害）。
   でかい画像は `sips -s format jpeg -s formatOptions 85 in.png --out out.jpeg` 等で
   JPEG 圧縮してから置くこと。コミット前に `npm run build` が通るか確認すると確実
4. YAMLファイルの `images` フィールドに追加:
   ```yaml
   images:
     - /events/20260212-lamama.jpeg
   ```

### スケジュールの確認

```bash
# 全イベントを確認
schedule-list

# 今後のイベントのみ
schedule-list --upcoming

# 特定の月
schedule-list 2026-02
```

### YAML検証

```bash
npm run validate-yaml
```

以下をチェック:
- YAML構文エラー
- 必須フィールドの欠落
- ID/Slugの重複
- **同日・同会場の重複**（会場名は空白除去+小文字化で正規化して比較。取り込み経路が
  複数ある[TimeTree/X/手動]ため、同一イベントの二重登録をコミット時に堰き止める。
  昼夜2公演など正当な重複は `duplicate_ok: true` で明示的に通す）
- 日付フォーマット

## Git運用

### コミット時の自動検証

pre-commitフックでYAML検証が自動実行されます。エラーがある場合はコミットできません。

### コミットメッセージの例

```
2月12日イベント情報を詳細に更新

```

## トラブルシューティング

### YAML検証エラー

```bash
# エラー内容を確認
npm run validate-yaml

# 該当ファイルを確認
cat src/data/schedules/YYYY-MM.yml
```

よくあるエラー:
- インデントミス（YAMLはスペース2つでインデント）
- 日付フォーマットエラー（`YYYY-MM-DD HH:MM:SS +0900`形式を使用）
- ID/Slugの重複

### sync-timetreeが動かない

1. 依存ツールの確認:
   ```bash
   which jq    # /opt/homebrew/bin/jq
   which yq    # /opt/homebrew/bin/yq
   which curl  # /usr/bin/curl
   ```

2. API接続確認:
   ```bash
   curl -H "X-Timetreea: web/2.1.0/en" \
        "https://timetreeapp.com/api/v2/public_calendars/yokuwakan_nai/public_events?from=1769353200000&to=1772377200000&utc_offset=32400"
   ```

3. ドライランで詳細確認:
   ```bash
   sync-timetree --dry-run
   ```

### npm: command not found（非対話シェル・pre-commitフック）

node/npm は nodebrew 管理で、非対話シェルでは PATH に乗っていないことがある。
`npm run validate-yaml` や `git commit`（pre-commit フックが npm を呼ぶ）が
`npm: command not found` で落ちたら、先頭に PATH を足して実行する:

```bash
export PATH="$HOME/.nodebrew/current/bin:$PATH"
```

### 開発サーバーが起動しない

```bash
# ポートが使われていないか確認
lsof -i :3000

# node_modulesを再インストール
rm -rf node_modules package-lock.json
npm install

# 再起動
npm run dev
```

## ベストプラクティス

### イベント追加時

1. **既存イベントをチェック**: 重複を避けるため、同じ日時のイベントがないか確認
2. **slugは一意に**: `YYYYMMDD-{venue-or-identifier}` 形式で重複しないようにする
3. **画像パスは相対パス**: `/events/` から始まる相対パスを使用
4. **contentは詳細に**: 出演者、タイムテーブル、料金など、ユーザーに有用な情報を記載
5. **ラベルは統一**: 既存のラベル名を使用する（例：「マミソロ」「あおはるソロ」）

### ツール開発時

1. **jq/yqを優先**: Python依存関係を増やさず、jq/yqで実装
2. **エラーハンドリング**: 適切なエラーメッセージを表示
3. **ドライランモード**: 破壊的操作の前に確認できるようにする
4. **シンボリックリンク解決**: `~/bin/` にリンクを貼る場合は、正しくパス解決できるようにする

### データ管理

1. **月ごとにファイル分割**: スケジュールは `YYYY-MM.yml` 形式で月ごとに管理
2. **日付順にソート**: イベントは常に日付順（昇順）にソート
3. **過去のデータも保持**: 過去のイベントも削除せず、履歴として保持
4. **バリデーション実行**: コミット前に必ず `npm run validate-yaml` を実行

## 開発履歴メモ

### 2026-02-08: TimeTree連携機能の実装

**実装内容**:
1. TimeTree APIエンドポイントの調査・発見
2. `sync-timetree` ツールの作成（jq/yqのみで実装）
3. ラベル情報の自動反映機能
4. 重複チェック機能（タイトル + 日付）
5. `schedule-list` ツールの作成

**学習したこと**:
- TimeTree公式APIは2023年12月に廃止されている
- 公開カレンダーは v2 APIで取得可能（`/api/v2/public_calendars/{id}/public_events`）
- ラベル情報は `public_calendar_label.name` に格納されている
- タイムスタンプはミリ秒単位のUNIXタイムスタンプ
- yqで配列を結合する場合は `yq eval-all '[.[]]' file1.yml file2.yml` を使用

**課題**:
- 画像URLは外部URL（TimeTreeのCDN）なので、ローカルにダウンロードする機能は未実装
- TimeTreeのイベント詳細（note）が空の場合、「TimeTreeからインポート」という汎用メッセージになる

### 2026-07-03: iOS Safari で古いスケジュールが表示され続けるバグの修正

**症状**: iPhone Safari で7月の予定が出ない（8月の TBD プレースホルダは出る）が、ホーム画面 PWA は正常。

**原因**:
- 旧 PWA 設定は HTML まで precache する「ガチガチキャッシュ」で、表示の鮮度が SW 更新に完全依存だった
- iOS Safari は SW の自動更新チェックをサボることがあり、2〜5月時代の SW+precache が7週間以上居座った
- iOS では Safari とホーム画面 PWA は **SW ストレージが別インスタンス**なので、PWA だけ正常という非対称が起きる

**対策**（再発防止の設計変更）:
1. `globPatterns` から `html` を除外（HTML を precache しない）
2. ナビゲーションは `NetworkFirst`（`networkTimeoutSeconds: 3`、オフライン時のみ `pages-cache` にフォールバック）
3. `/events/` の CacheFirst ルールは画像拡張子限定に（イベント詳細ページの HTML を巻き込まない）
4. Layout.astro の SW 登録で、ロード時と `visibilitychange`（タブ復帰）時に `reg.update()` を明示的に実行

**注意**: すでに古い SW を抱えてる端末は、新 sw.js を取得するまで直らない。手動レスキューは iOS の 設定 > Safari > 詳細 > Webサイトデータ > nantyara.com を削除。

### 2026-12-04: Cloudflare Pages から Cloudflare Workers（Static Assets）へ移管

- 配信基盤を Cloudflare Pages から Cloudflare Workers（Static Assets、`nantyara-com`）へ移行
- Worker スクリプト無しの [wrangler.jsonc](wrangler.jsonc)（`assets.directory: "./dist"`、`html_handling: "auto-trailing-slash"`、`not_found_handling: "404-page"`、`routes` に `nantyara.com` の `custom_domain: true`）で配信
- `www.nantyara.com` は Cloudflare DNS の Proxied `AAAA 100::` レコード + ゾーン Redirect Rule（`http_request_dynamic_redirect`）で `https://nantyara.com` へ 301 リダイレクト
- 自動デプロイは Cloudflare Workers Builds（GitHub 連携：`main` push で `npm run build` → `npx wrangler deploy`、非本番ブランチで `npx wrangler versions upload`）

## venues / acts（会場・対バンDB）の運用

### 会場マスタ（src/data/venues.yml）

- schedules の `site`（自由記述）は **ビルド時に venues.yml へ解決**される（`src/utils/venues.ts` の `resolveVenue`）。
  比較は「空白除去＋小文字化」の正規化後なので、空白・大文字小文字の表記ゆれは吸収される。
  綴り違い・別表現だけ `aliases` に書く
- `/venues` に会場一覧（出演回数順）、`/venues/{id}` に会場詳細（住所・公式リンク・出演履歴）が生成される
- **新しい会場が schedules に入ると validate-yaml が警告を出す**ので、その都度 venues.yml に追記する
  （id と name だけの最小エントリでも OK。住所・URL・X は分かったときに埋める）
- 正規化ロジックは `scripts/validate-yaml.js` と `src/utils/venues.ts` の2箇所にある。変えるときは両方同時に

### 対バンDB（schedules の acts フィールド）

- 各イベントの `acts:` 配列が対バンDBの元データ。ビルド時に `src/utils/acts.ts` の `collectActs` が集計し、
  `/acts`（共演回数順一覧）と `/acts/{名前}`（共演履歴・初共演）を生成する
- 名前のグルーピングも空白除去＋小文字化の正規化。表記ゆれ（例: `SBQアイドル部` → `S.B.Q.アイドル部`）は
  **データ側を正しい表記に直す**方針（acts.yml のようなマスタはまだ無い。必要になったら導入を検討）
- イベント追加時（/sync-x 含む）は、フライヤーや告知本文から出演者が読めるなら `acts:` も埋める
- 2026年分の過去イベントは content からの一括抽出でバックフィル済み（2026-07-05）。
  content が TBD のイベントは acts なし。詳細が判明したら content と一緒に acts も追記する

## gallery / history のコンテンツ運用

### gallery（ライブ写真ギャラリー）

- 写真は `public/gallery/` に置き、`src/data/gallery.yml` にエントリを追加（書式はファイル内コメント参照）
- 写真が1枚も無い間は「準備中」表示。写真が入ったら `src/data/nav.ts` のコメントを外してメニューに復帰させる

### history（沿革）

- `/history` は `src/data/history.yml`（手動マイルストーン）と `src/data/releases.yml`（自動マージ）から年表を生成
- `history.yml` の書式はファイル内コメント参照（date は YYYY / YYYY-MM / YYYY-MM-DD、`approx: true` で「頃」表記）
- **ネタ元**: なんちゃラジオ全456回超の文字起こしが `~/.ghq/github.com/nantyara/podcast.nantyara.com/transcripts/` にある
  - 生成: `transcripts/transcribe-all.sh`（whisper-cli + large-v3-turbo、レジューム可能）
  - ここから活動のマイルストーン（初ワンマン、メンバー加入、レコ発等）を発掘して history.yml に追記していく
  - 第001回の証言: 結成は新宿JAM（閉店済み）由来、2018年1月時点で「もう4年」→ 結成2014年頃

## 参考リンク

- [Astro Documentation](https://docs.astro.build/)
- [YAML Specification](https://yaml.org/spec/)
- [jq Manual](https://stedolan.github.io/jq/manual/)
- [yq Documentation](https://mikefarah.gitbook.io/yq/)
- TimeTree API: `https://timetreeapp.com/api/v2/` (非公式)

## 連絡先

プロジェクトに関する質問は、なんちゃらアイドル公式チャンネルへ。


## Claude -> Codex handoff (2026-09-11)

（ローカル専用・gitignore 済みのファイルを指す）Astra-generated repository context is in `.codex/claude-context-summary.md`; the full static extraction remains in `.codex/claude-context.md`. Read the summary before substantial work; it was generated without a new Claude request.
