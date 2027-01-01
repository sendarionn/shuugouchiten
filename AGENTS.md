# 集合地点ツールの作業規則

## 参照先

関連する作業の前に、対象の規則と現行実装を確認する。

| 判断の対象 | 共通指針 | 固有の参照先 |
| --- | --- | --- |
| 外観・操作・機能設計 | [共通DESIGN.md](https://github.com/sendarionn/agent-tasks/blob/main/docs/DESIGN.md) | [DESIGN.md](DESIGN.md) |
| 文章・用語・UI文言 | [共通WRITING.md](https://github.com/sendarionn/agent-tasks/blob/main/docs/WRITING.md) | 共通指針を適用（固有文書なし） |
| 技術選定・実装・保守 | [共通ENGINEERING.md](https://github.com/sendarionn/agent-tasks/blob/main/docs/ENGINEERING.md) | [ENGINEERING.md](ENGINEERING.md) |
| 開発・承認・公開 | [共通規則](https://github.com/sendarionn/agent-tasks/blob/main/docs/chatgpt/common-rules.md) | [集合地点ツール固有規則](https://github.com/sendarionn/agent-tasks/blob/main/docs/chatgpt/projects/shuugouchiten.md) |
| 現行仕様・構成・制約 | — | [README.md](README.md)、[PROJECT.md](PROJECT.md)、現行実装 |

- 共通指針と中央の規則は、agent-tasksのmainの最新版を参照する
  - 共通指針は該当する判断の前に全文を読む
  - 取得できない場合は該当する判断を進めず報告する
  - 共通指針を複製せず、特定のMacのパスを前提としない
- ユーザーの明示的な指示と固有の規則を共通指針に優先する
  - 中央の固有規則の参照整理が完了するまでは中央の現行固有規則を優先する
  - 権限、安全性、必須検証、承認の規則は上書きしない
- 文書と実装の不一致や仕様の未決事項は報告する

## 開発・公開

- 中央の固有規則にあるWeb完結型開発フローを維持する
  - Mac起動、Claude Code、agent-tasksのimplementを通常開発の条件としない
  - 作業前に最新main、既存PR、対象ファイル、CI、必要な権限を確認する
  - 明示承認後に1タスク1作業ブランチ・1PRで実装する
  - 未完了PRがある場合は通常の後続タスクを開始しない
- mainへの直接コミット・プッシュや自動マージを行わない
  - 履歴の書換え、変更の破棄、無断の権限変更を行わない
- マージ前の必須検証は[verify.yml](.github/workflows/verify.yml)に従う
  - PRの最新HEADとmainを照合し、型検査・ビルドの成功を確認する
  - 検証成功とユーザーの差分確認・マージ承認を別に扱う
  - 失敗・未実行の場合はマージしない
- マージ後は[deploy.yml](.github/workflows/deploy.yml)によるGitHub Pages公開を維持する
  - PRから本番公開しない
  - デプロイ成功と公開URLでの利用確認を区別する
- 追加課金、不要な検証の重複、無断の追加テストを行わない
