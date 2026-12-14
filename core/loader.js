/**
 * Survey Portal 本体の読み込み口（loader.js）
 *
 * 会社ごとのサイトは、config.js（会社ごとの設定）とこのファイルを読み込むだけでよい。
 * 画面の見た目と動き（core/ の中）は、ここからまとめて読み込むので、本体を直せば全社の画面が一度に変わる。
 *
 * 使い方（会社ごとの index.html / admin.html の head の中）：
 *   <script src="config.js"></script>
 *   <script src="https://flapup.github.io/surveyportal/core/loader.js" data-page="answer"></script>  ← 回答する人
 *   <script src="https://flapup.github.io/surveyportal/core/loader.js" data-page="admin"></script>   ← 作る人
 *
 * 本体を直したら、下の CORE_VERSION を上げる（ブラウザに古いファイルが残らないようにするため）。
 */
(function(){
  const CORE_VERSION = "86";
  const me = document.currentScript;
  const BASE = me.src.replace(/[^/]*$/, "");          // core/ のURL
  const PAGE = me.dataset.page === "admin" ? "admin" : "answer";

  // ----- 会社ごとの設定（config.js の SP_CONFIG）に、決まりの値を足す -----
  const c = window.SP_CONFIG || {};
  const colors = Object.assign({ accent: "#d44c47", answerHeader: "#d44c47", adminHeader: "#373530" }, c.colors || {});
  const SP = window.SP = {
    page: PAGE, coreBase: BASE,
    gasUrl: c.gasUrl || window.GAS_URL || "",
    guideUrl: c.guideUrl || window.GUIDE_URL || "",
    appName: c.appName || "Survey Portal",
    answerTitle: c.answerTitle || "アンケート回答状況",
    adminTitle: c.adminTitle || "アンケート管理",
    answerPath: c.answerPath || "./",
    adminPath: c.adminPath || "admin.html",
    colors: colors,
    demo: !!c.demo,   // デモ版（商談用）のときだけ「デモを最初の状態に戻す」を出す
  };
  const hc = PAGE === "admin" ? colors.adminHeader : colors.answerHeader;
  // 本体を直したら、遅くとも10分ほどで全社の画面に届くよう、10分ごとに変わる番号も付ける
  // （このファイル自体もGitHub Pagesに10分ほど覚えられるため、CORE_VERSION を上げ忘れても届くようにする）
  const v = "?v=" + CORE_VERSION + "." + Math.floor(Date.now() / 600000);

  // ----- 見た目（CSS）はすぐに読み込む（読み込み中に崩れた画面が見えないように） -----
  document.write('<link rel="stylesheet" href="' + BASE + 'common.css' + v + '">' +
                 '<link rel="stylesheet" href="' + BASE + PAGE + '.css' + v + '">' +
                 '<style>:root{--red:' + colors.accent + ';--header:' + hc + '}</style>');
  if(!document.title) document.title = PAGE === "admin" ? SP.adminTitle : SP.answerTitle;
  // 回答のフォームで文字を打つと、iPhoneが画面を自動で拡大してしまうので、拡大しない設定にする（指で広げる操作はできる）
  // 【理由】フォームはGoogleの中身（iframe）なので文字の大きさを変えられず、回答していくたびに画面が大きくなって見にくい（ひろみんの指摘）
  let vp = document.querySelector('meta[name="viewport"]');
  if(!vp){ vp = document.createElement("meta"); vp.name = "viewport"; document.head.appendChild(vp); }
  vp.content = "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover";
  let tc = document.querySelector('meta[name="theme-color"]');
  if(!tc){ tc = document.createElement("meta"); tc.name = "theme-color"; document.head.appendChild(tc); }
  tc.content = hc;

  // ----- 画面の骨組み（上の帯・本文・ポップアップ置き場）を作ってから、動き（JS）を順に読み込む -----
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
  const logo = PAGE === "admin" ? `<svg viewBox="11 5 42 52" aria-hidden="true"><rect x="15" y="12" width="34" height="42" rx="5" fill="#fff"/><rect x="24" y="8" width="16" height="9" rx="3" fill="#fff" stroke="${hc}" stroke-width="3"/><rect x="21" y="36" width="6" height="11" rx="1.5" fill="${colors.accent}"/><rect x="29" y="29" width="6" height="18" rx="1.5" fill="${colors.accent}"/><rect x="37" y="23" width="6" height="24" rx="1.5" fill="${colors.accent}"/></svg>` : `<svg viewBox="11 5 42 52" aria-hidden="true"><rect x="15" y="12" width="34" height="42" rx="5" fill="#fff"/><rect x="24" y="8" width="16" height="9" rx="3" fill="#fff" stroke="${hc}" stroke-width="3"/><path d="M22 34 l7 7 l13 -14" fill="none" stroke="${colors.accent}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  function start(){
    // 上の帯（ロゴ・アプリ名・タイトル）を押したら、いまのページを読み込み直してトップに戻る。
    // 行き先のURLを組み立てると、開き方（ホーム画面のアプリ・末尾の .html の有無など）によって404になることがあるため、読み込み直すだけにする
    const here = location.pathname + location.search;
    document.body.insertAdjacentHTML("afterbegin",
      `<header onclick="if(event.target.closest('a:not(.logo)'))return;event.preventDefault();location.reload()" title="押すと最新の情報に更新してトップに戻ります">
        <a class="logo" href="${esc(here)}" title="読み込み直してトップに戻る">${logo}${esc(SP.appName)}</a>
        <div class="center">${esc(PAGE === "admin" ? SP.adminTitle : SP.answerTitle)}</div>
      </header>
      <main id="app"><div class="loading">読み込み中…</div></main>
      <div id="layer"></div>`);
    if(!SP.gasUrl){
      document.getElementById("app").innerHTML = '<div class="empty">config.js に GASのURL（gasUrl）が入っていません。</div>';
      return;
    }
    ["common.js", PAGE + ".js"].forEach(f => {
      const s = document.createElement("script");
      s.src = BASE + f + v; s.async = false;
      document.body.appendChild(s);
    });
  }
  if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
