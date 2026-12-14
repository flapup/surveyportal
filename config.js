// ===== この会社のアンケートアプリの設定 =====
// 画面の見た目と動きは、FLAPUPの本体（core/）からまとめて読み込みます。
// 会社ごとに違うのは、このファイルの中身だけです。

window.SP_CONFIG = {
  // GASのウェブアプリのURL（/exec で終わるもの）。この会社の管理用Googleアカウントで公開したもの
  gasUrl: "https://script.google.com/macros/s/AKfycbxlobX-nDmRB6U_7RGvdbz6PvJIVp-ag2uqHIioYiuJhmhlKwpX1jTQMxeca5s2-HGq/exec",

  // 作る人の画面の「設定」→「使い方ガイドを開く」で開くページ（Notionのユーザーガイドを「Webで公開」したURL）。空ならメニューに出ない
  guideUrl: "https://flapup-asanpo.notion.site/41be2fd7d79b81028c9fde9b720f44d0",

  // 上の帯に出るアプリ名と、画面のタイトル
  appName: "Survey Portal",
  answerTitle: "アンケート回答状況",
  adminTitle: "アンケート管理",

  // 色（accent＝ボタンや見出しの色、answerHeader／adminHeader＝それぞれの画面の上の帯の色）
  // デモ版（商談用）。true にすると、設定メニューに「デモを最初の状態に戻す」が出る（FLAPUP版だけ）
  demo: true,

  colors: { accent: "#d44c47", answerHeader: "#d44c47", adminHeader: "#373530" },
};
