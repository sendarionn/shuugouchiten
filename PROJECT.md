# 集合地点ツール

異なる駅から共通の目的駅へ向かう複数人に、途中で合流して一緒に移動できる駅を提案するWebアプリ。

地理的な中間ではなく、移動経路・迂回の負担・共同移動の長さで評価する。

## 対象地域

| 用途 | 範囲 |
| --- | --- |
| 出発駅・目的駅・合流候補 | 東京23区内の駅 |
| 経路探索 | 23区外の周辺路線も含む |

## 構成

TypeScript、React、Vite、Leafletによる静的Webアプリで、DB・認証・バックエンドを持たない。

```mermaid
flowchart LR
  accTitle: 集合地点ツールの構成
  accDescr: 国土数値情報と定義ファイルから生成したネットワークを使い、ブラウザ内で経路探索と候補の評価を行う
  source["国土数値情報"] --> scripts["scripts/"]
  config["config/"] --> scripts
  scripts --> network["public/data/network.json"]
  network --> search["src/lib/graph.ts"]
  search --> meeting["src/lib/meeting.ts"]
  settings["src/config.ts"] --> search
  settings --> meeting
  meeting --> ui["画面"]
```

| パス | 役割 |
| --- | --- |
| `config/` | 対象地域、運行系統、徒歩乗換、直通運転の定義 |
| `scripts/` | 国土数値情報の取得と変換 |
| `public/data/network.json` | 生成済みの探索用ネットワーク |
| `src/config.ts` | 所要時間の仮定値と評価の重み |
| `src/lib/graph.ts` | 経路探索 |
| `src/lib/meeting.ts` | 合流候補の抽出と評価 |
| `.github/workflows/verify.yml` | `main`を対象とするPRの型検査とビルド（公開しない） |
| `.github/workflows/deploy.yml` | `main`へのプッシュ時のビルドと公開 |

GitHub Pages（<https://sendarionn.github.io/shuugouchiten/>）で無料公開し、商用利用は対象外とする。

## 開発・公開方針

- 通常開発はGitHub上の作業ブランチとPRで進める
  - Macローカル実行を通常開発の前提としない
- 型検査・ビルドの成功を確認してから、ユーザーの判断でマージする
- マージ後はGitHub Pagesへ自動公開し、公開URLで実際の動作をユーザーが確認する
- ローカル起動手順は維持する
- 詳細な手順は、`README.md`の「公開」を参照する

## 選定理由

調査日：2026-12-26

| 候補 | 判断 | 理由 |
| --- | --- | --- |
| 国土数値情報 N02 | 採用 | 登録不要・無料、CC BY 4.0で加工と再配布が可能、全事業者を同じ形式で収録 |
| [ODPT](https://www.odpt.org/overview/) | 見送り | 利用には無料のユーザー登録が必要になる。ライセンスは事業者ごとに異なり、都営はCC BY 4.0、東京メトロは基本ライセンス、東武などはチャレンジ限定である。 |
| [Google Routes API](https://developers.google.com/maps/documentation/routes/usage-and-billing) | 見送り | 課金の有効化とAPIキーが必須で、無料枠を超えると従量課金 |
| 地理院タイル | 採用 | リアルタイムの読み込みは出典明示だけで申請不要 |

ODPTの基本ライセンスの保存・再配布条件、登録の審査期間、JR東日本のデータ内容は未確認である。

## MVPの範囲

| 機能 | MVP |
| --- | --- |
| 駅検索、地図からの選択 | 含む |
| 2〜8人の出発駅 | 含む |
| 合流候補の一覧と経路表示 | 含む |
| 直行経路との比較 | 含む |
| URLによる探索条件（出発駅・目的駅）の保存・共有 | 含む |
| GitHub Pagesでの公開 | 含む |
| アカウント | 含まない |
| URL以外での条件保存・サーバー側保存 | 含まない |
| 時刻表に基づく同一列車の案内 | 含まない |

## 未決事項

- 評価の重みと、迂回の上限
- 私鉄の急行・特急の扱い
- 時刻表データの利用（ODPTへの登録が必要）
- 運行系統・乗換・直通定義の公式資料との突き合わせ
- 読みがな検索に使うデータ
- 隣り合う似た候補をまとめるか
- 23区外への拡大範囲
