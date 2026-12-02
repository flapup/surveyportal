# surveyportal（Survey Portal 本体）

アンケート回答状況の見える化システムの画面です。GitHub Pagesで公開し、裏側の処理はGoogle Apps Script（GAS）のウェブアプリが担当します。

このリポジトリは **本体（core）** と、FLAPUPで使う画面（開発・デモ用）の両方を兼ねています。ほかの会社に展開するときは、会社ごとのサイトに **設定（config.js）と薄いHTMLだけ** を置き、画面の見た目と動きはこの本体から読み込みます。本体を直すと、全社の画面が一度に変わります。

## しくみ

```
FLAPUPの本体（このリポジトリ）               会社ごとのサイト（会社のGitHub Pages）
core/loader.js  ← 読み込み口                 index.html   … loader.js を data-page="answer" で読み込む
core/common.css・common.js  ← 共通            admin.html   … loader.js を data-page="admin" で読み込む
core/answer.css・answer.js  ← 回答する人      config.js    … GASのURL・アプリ名・色（会社ごとに違うのはここだけ）
core/admin.css・admin.js    ← 作る人          manifest*.webmanifest・sw.js … ホーム画面に追加するためのファイル
assets/  ← アイコン                           （アイコンは本体の assets/ を使う）
```

- `loader.js` が、上の帯・本文の骨組みを作り、`config.js` の設定（アプリ名・タイトル・色・GASのURL）を当てはめてから、本体のCSS・JSを順に読み込みます。
- 本体を直したら、`core/loader.js` の `CORE_VERSION` を1つ上げます（ブラウザに古いファイルが残らないようにするため）。GitHub Pagesのキャッシュがあるので、全社に届くまで最大10分ほどかかります。

## ファイル

| ファイル | 中身 |
| --- | --- |
| `core/` | 本体。画面の見た目（CSS）と動き（JS）。全社共通 |
| `index.html`・`admin.html` | FLAPUPの画面（開発・デモ用）。本体を `core/loader.js` から読み込む薄いHTML |
| `config.js` | FLAPUPの画面の設定（開発用GASのURLなど） |
| `template/` | 新しい会社に展開するときのひな形一式 |
| `assets/` | ファビコン・アプリのアイコン |

## 新しい会社に展開する

1. 会社のGitHubアカウント（または組織）に、新しい公開（Public）リポジトリを作る（例：`surveyportal`）。
2. このリポジトリの `template/` の中身を、そのリポジトリのいちばん上にそのまま置く。
3. `config.js` を書き換える。
   - `gasUrl`：その会社の管理用Googleアカウントで公開したGASのウェブアプリのURL（`/exec` で終わる）
   - `appName`・`answerTitle`・`adminTitle`：画面に出る名前
   - `colors`：ボタン・見出しの色と、2つの画面の上の帯の色
   - `guideUrl`：その会社のNotionで「Webで公開」したユーザーガイドのURL（なければ空のまま）
4. 必要なら `manifest.webmanifest`・`manifest-admin.webmanifest` の `name`・`short_name`（ホーム画面に出る名前）も書き換える。
5. GitHubの Settings → Pages で、ブランチ `main` のルートを公開する。

会社のサイトには本体のファイルを置かないので、画面を直すのはこの本体だけで済みます。会社ごとに変えたいことが出てきたら、本体に直接書かず、`config.js` の項目として足します。

## GAS

GASの本体は非公開リポジトリ `flapup/surveyportal-gas` にあります。そこの `src/` を直して `main` に上げると、GitHub Actions が全社のGASにコードを配り、ウェブアプリを新しいバージョンに更新します（URLは変わりません）。各社のGASのエディタで直接直さないでください（次に配ったときに消えます）。

## 注意

- このリポジトリは公開されています。合言葉や連携キーなどの秘密は書かないでください（合言葉はNotionの設定ページ、連携キーはGASのスクリプトプロパティにあります）。
- 本体を直すと全社の画面が変わります。大きく変えるときは、FLAPUPの画面で確かめてから `CORE_VERSION` を上げてください。
