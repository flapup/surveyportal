// ===== 作る人の画面 =====
const PASS_KEY = "surveyPass", AUTHOR_KEY = "surveyAuthor", EDITOR_KEY = "surveyEditorEmail", LIST_KEY = "surveyAdminList", ROLES_KEY = "surveyRoles", TAB_KEY = "surveyRoleTab", REMIND_KEY = "surveyRemind";
const store = {
  get(k){ try { return JSON.parse(localStorage.getItem(k) || "null"); } catch(e){ return null; } },
  set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} },
};
const REMIND_DEFAULT = "【リマインド】「{タイトル}」が未回答です（締め切り：{締め切り}）。\n{名前}\nお手すきの際にご回答をお願いします！";
let REMIND = store.get(REMIND_KEY) || REMIND_DEFAULT;

// ----- 期（4月1日と10月1日で1つ上がる。2026年10月1日〜が29期） -----
function kiOfDate(v){
  let d = v ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? v + "T00:00:00" : v) : new Date();
  if(isNaN(d)) d = new Date();
  const y = d.getFullYear(), m = d.getMonth() + 1;
  const idx = m >= 10 ? y * 2 + 1 : m >= 4 ? y * 2 : (y - 1) * 2 + 1;
  return 29 + idx - (2026 * 2 + 1);
}
const CUR_KI = kiOfDate(null);
let kiView = CUR_KI;
const kiOf = s => Number(s.ki) || kiOfDate(s.createdAt || s.deadline);

let updating = false;
const pass = () => sessionStorage.getItem(PASS_KEY) || "";
let DATA = [];
let ROLES = store.get(ROLES_KEY) || [];
let tab = store.get(TAB_KEY) || "all";
let view = null;
let showClosed = false;
const CREATE_KEY = "surveyCreateOpen";
const SEC_KEY = "surveySec";
let sec = store.get(SEC_KEY) || "dash"; // PCの左のメニューで選んでいる画面（dash・open・closed）
const PC_MQ = matchMedia("(min-width:1000px)");
const isPC = () => PC_MQ.matches;
PC_MQ.addEventListener("change", () => { if(!view && DATA) { closeActMenu(); render(); } });
function setSec(k){ sec = k; store.set(SEC_KEY, k); render(); window.scrollTo(0, 0); }
/** PCの左のメニューの下：表示する期・役職 */
function sideFiltersHtml(){
  const kis = {};
  DATA.forEach(s => { kis[kiOf(s)] = true; });
  kis[CUR_KI] = true;
  const list = Object.keys(kis).map(Number).sort((a, b) => b - a);
  return `<label>表示する期</label><select onchange="setKiView(this.value)">
      ${list.map(k => `<option value="${k}" ${kiView === k ? "selected" : ""}>${k}期${k === CUR_KI ? "（今期）" : ""}</option>`).join("")}
      <option value="all" ${kiView === "all" ? "selected" : ""}>すべての期</option></select>
    ${ROLES.length ? `<label>表示する役職</label>${tabsHtml().replace(/^<label[^>]*>[^<]*<\/label>/, "")}` : ""}`;
}
/** PC：新しいアンケートの作成をポップアップで開く（共通ルール：新規作成はポップアップ） */
function openCreate(){
  closeActMenu();
  sheetOpen(1, `${ic("plus")}新しいアンケートを作る`, createFormHtml(false),
    `<button class="btn" id="createBtn" onclick="createSurvey()" disabled>作成する</button>`);
  checkReady();
  setTimeout(() => { const el = document.getElementById("ttl"); if(el) el.focus(); }, 80);
}
/** PCは上の帯の右に「設定」を置く（FLAPUP Boardと同じ位置） */
(function(){
  const h = document.querySelector("header");
  if(h && !h.querySelector(".hdr-set")) h.insertAdjacentHTML("beforeend",
    `<button type="button" class="hdr-set" onclick="openSettingsMenu(event)" title="設定">${ic("gear")}<span>設定</span></button>`);
})();
const OPENLIST_KEY = "surveyOpenListOpen";
let showOpenList = store.get(OPENLIST_KEY) !== false; // 「受付中・公開待ち」を開いているか（最初は開いておく）
const DASH_KEY = "surveyDashOpen";
let showDash = store.get(DASH_KEY) !== false; // 「メンバー回答状況」を開いているか（最初は開いておく）
let showCreate = store.get(CREATE_KEY) === true; // 「新しいアンケートを作る」を開いているか（最初は閉じておく）
// 一覧ごとの検索・絞り込み・並び替え（受付中・公開待ち＝open、締め切り済み＝closed）
const L0 = () => ({ open: { kw: "", rt: "", dl: "", sort: "deadline", dir: "asc" }, closed: { kw: "", rt: "", dl: "", sort: "created", dir: "desc" } });
let L = L0();
const SORT_LABEL = { created: "作成日", deadline: "締め切り", title: "アンケート名", rate: "回答状況" };
const rate = s => s.total ? Math.round(s.answered / s.total * 100) : 0;
const isClosed = s => s.status === "締め切り";
const roleName = id => (ROLES.find(r => r.id === id) || {}).name || "";
const activeRoles = () => ROLES.filter(r => r.active);
/** 役職を「まとまり」ごとに並べる [{ r: 親, kids: [子] }]。まとまりは1段だけ（例：ビジホスの中にグリーターなど） */
const roleTree = list => { const ids = new Set(list.map(r => r.id)); return list.filter(r => !r.parentId || !ids.has(r.parentId)).map(p => ({ r: p, kids: list.filter(c => c.parentId === p.id) })); };
const roleFlat = list => roleTree(list).flatMap(g => [g.r].concat(g.kids));
const createdOf = s => String(s.createdAt || s.deadline || "");
function monthOf(s){
  const v = createdOf(s);
  if(!v) return "日付なし";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + "T00:00:00") : new Date(v);
  return isNaN(d) ? "日付なし" : `${d.getFullYear()}年${d.getMonth() + 1}月`;
}
const inTab = s => tab === "all" ? true : tab === "none" ? !s.roleId || !roleName(s.roleId) : s.roleId === tab;
const inKi = s => kiView === "all" || kiOf(s) === Number(kiView);
const shown = () => DATA.filter(s => inTab(s) && inKi(s));

// ----- 入口（合言葉） -----
function renderLogin(msg){
  document.getElementById("app").innerHTML = `<div class="hello">${esc(SP.adminTitle)}<small>合言葉を入れてください。</small></div>
    <div class="panel"><input id="pw" type="password" placeholder="合言葉" onkeydown="if(event.key==='Enter'&&!event.isComposing&&event.keyCode!==229)login()">
    ${msg ? `<p style="color:var(--red)">${esc(msg)}</p>` : ""}<button class="btn" id="loginBtn" onclick="login()">入る</button></div>`;
  document.getElementById("pw").focus();
}
async function login(){
  const pw = document.getElementById("pw").value;
  if(!pw){ toast("合言葉を入れてください"); return; }
  btnBusy(document.getElementById("loginBtn"), "確かめています…");
  const r = await call("apiLogin", pw).catch(() => ({ ok: false }));
  if(!r.ok) return renderLogin("合言葉が違います");
  sessionStorage.setItem(PASS_KEY, pw);
  if(document.activeElement) document.activeElement.blur(); // スマホで入力欄に寄った拡大を戻す
  load();
}
async function api(fn){
  const args = Array.prototype.slice.call(arguments, 1);
  try { return await call.apply(null, [fn, pass()].concat(args)); }
  catch(e){ if(/合言葉/.test(errMsg(e))){ sessionStorage.removeItem(PASS_KEY); renderLogin("合言葉を入れ直してください"); } throw e; }
}

// ----- 通信が途中で切れたときに、済んだかどうかを確かめる -----
// 【理由】スマホでは、登録や変更は裏で済んでいるのに返事だけが届かないことがある（Load failed）。
//  そのまま「失敗しました」と出すと、同じ役職やアンケートをもう一度作ってしまう。
//  最新を読み直して、済んでいたら成功として扱い、まだなら「見つからない」と伝える。
//  フォームの作成は30秒ほどかかり、通信が切れたあとも裏で続いていることがあるので、少しずつ間をあけて何回か確かめる。
async function netVerify(check, what){
  const waits = [1500, 4000, 8000, 15000];
  for(let i = 0; i < waits.length; i++){
    modal(`<div class="loading">通信が途中で切れました。${esc(what)}できたか確かめています…（${i + 1}/${waits.length}）</div>`);
    await new Promise(r => setTimeout(r, waits[i]));
    try { if(await check()) return true; } catch(_){}
  }
  return false;
}
function netNotFoundHtml(what){
  return `<p>通信が途中で切れたため、${esc(what)}できたか確かめましたが、まだ見つかりません。</p>
    <p class="muted">裏でまだ処理が続いていることがあります。1分ほど待ってから上の帯を押して画面を最新にし、なければもう一度お試しください。</p>`;
}
const normName = t => String(t || "").replace(/[\s　]/g, "");
/** アンケートの一覧を読み直して、前になかったアンケートのうち、タイトルが同じものを探す */
async function findNewSurvey(beforeIds, title){
  const list = await api("apiAdminList");
  DATA = list; store.set(LIST_KEY, DATA);
  // 「生成中」はまだ裏で作っている途中なので、できあがる（公開待ち・受付中・エラーになる）まで待つ
  return list.find(s => !beforeIds.has(s.id) && normName(s.title) === normName(title) && s.status !== "生成中") || null;
}

// ----- 初期設定（新しい会社で、Notionを手で触らずに使い始める） -----
// GASの初期設定が終わっていないときだけ、合言葉の画面の代わりに出す。歯車メニューからやり直すこともできる。
const SETUP_OK_KEY = "spSetupOk";
let SU = null; // 初期設定の画面の状態
async function needSetup(){
  if(sessionStorage.getItem(SETUP_OK_KEY)) return false;
  const st = await call("apiSetupStatus").catch(() => null); // 古いGASには無いので、そのときは普通に進む
  if(st && !st.done){ renderSetup(st, false); return true; }
  sessionStorage.setItem(SETUP_OK_KEY, "1");
  return false;
}
function setupKey(){ return SU.redo ? { pass: pass() } : { scriptId: SU.scriptId }; }
let SU_ST = null; // 最後に確かめた初期設定の状態（ポップアップを閉じたあと開き直すため）
/** 初期設定をポップアップで開く（共通ルールのポップアップ）。初回は後ろに案内だけを出しておく */
function renderSetup(st, redo){
  closeModal(); closeActMenu();
  SU_ST = st || SU_ST;
  SU = { redo: !!redo, hasToken: !!(SU_ST && SU_ST.hasToken), scriptId: (SU && SU.scriptId) || "", conn: null, props: null, member: {}, busy: false };
  if(!redo){
    view = "setup";
    document.getElementById("app").innerHTML = `<div class="hello">初期設定<small>Notionとつないで、アンケートに使うデータベースを用意します。</small></div>
      <div class="empty">初期設定がまだ終わっていません。<br><br><button class="btn" onclick="renderSetup(null, false)">初期設定を開く</button></div>`;
  }
  sheetOpen(1, `${ic("gear")}初期設定`, `
    <p class="muted" style="margin-top:0">Notionとつないで、アンケートに使うデータベースを用意します。Notionを手で作り込む必要はありません。</p>
    <div class="setup">
      <h3>${ic("list")}1. Notionで準備すること</h3>
      <ol class="setup-ol">
        <li><a href="https://www.notion.so/profile/integrations" target="_blank" rel="noopener">Notionのインテグレーションの画面</a>で「新しいインテグレーション」を作り、「内部インテグレーションシークレット」（連携キー）をコピーする</li>
        <li>メンバーのデータベースと、データベースを作る場所にするページ（例：「アンケート見える化」という空のページ）を開き、右上の「…」→「接続」から、そのインテグレーションを追加する</li>
      </ol>
      <h3>${ic("lock")}2. Notionとつなぐ</h3>
      ${redo ? "" : `<label>スクリプトID（GASのエディタの「プロジェクトの設定」にあります）</label><input id="suSid" value="${esc(SU.scriptId)}" autocomplete="off">`}
      <label>Notionの連携キー</label><input id="suTok" type="password" autocomplete="off" placeholder="${SU.hasToken ? "登録済み（変えるときだけ入れる）" : "ntn_ で始まる文字"}">
      <p id="suErr1" class="su-err"></p>
      <div id="suStep2"></div>
    </div>`,
    `<button class="btn" id="suConn" onclick="setupConnect()">つなぐ</button>`);
}
/** 初期設定のポップアップの下の帯（ボタン）を入れ替える */
function setupFoot(html){
  const f = document.querySelector("#sheet1 .sh-foot"); if(!f) return;
  f.innerHTML = html; f.style.display = html ? "" : "none";
}
async function setupConnect(){
  if(SU.busy) return;
  const sid = document.getElementById("suSid"), tok = document.getElementById("suTok").value.trim();
  if(sid) SU.scriptId = sid.value.trim();
  const err = document.getElementById("suErr1"); err.textContent = "";
  if(!SU.redo && !SU.scriptId){ err.textContent = "スクリプトIDを入れてください"; return; }
  if(!tok && !SU.hasToken){ err.textContent = "Notionの連携キーを入れてください"; return; }
  SU.busy = true; document.getElementById("suConn").textContent = "つないでいます…";
  try {
    SU.conn = await call("apiSetupConnect", setupKey(), tok);
    SU.hasToken = true;
    document.getElementById("suTok").value = "";
    // つないだあとは「もう一度読み込む」を控えめな灰色にし、次に押す「この内容で作る」を並べる
    setupFoot(`<button class="btn sub" id="suConn" onclick="setupConnect()">もう一度読み込む</button> <button class="btn" id="suRun" onclick="setupRun()">この内容で作る</button>`);
    renderSetupStep2();
  } catch(e){ err.textContent = errMsg(e); document.getElementById("suConn").textContent = "つなぐ"; }
  SU.busy = false;
}
function suOpts(list, sel, empty){
  return (empty ? `<option value="">${esc(empty)}</option>` : `<option value="">選んでください</option>`)
    + list.map(o => `<option value="${esc(o.id)}" ${o.id === sel ? "selected" : ""}>${esc(o.title)}</option>`).join("");
}
function renderSetupStep2(){
  const c = SU.conn, cur = c.current || {};
  const settingsMade = (cur.made || []).indexOf("SETTINGS_PAGE_ID") >= 0;
  const noDb = !c.databases.length, noPage = !c.pages.length;
  document.getElementById("suStep2").innerHTML = `
    <h3>${ic("users")}3. メンバーのデータベースを選ぶ</h3>
    ${noDb ? `<p class="su-err">つないであるデータベースが見つかりません。1の2をしてから「もう一度読み込む」を押してください。</p>` : ""}
    <select id="suDb" onchange="setupPickDb(this.value)">${suOpts(c.databases, cur.memberDb ? c.databases.filter(d => d.id.replace(/-/g, "") === cur.memberDb.replace(/-/g, "")).map(d => d.id)[0] : "")}</select>
    <div id="suMap"></div>
    <h3>${ic("book")}4. データベースを作る場所と、作る人の合言葉</h3>
    ${noPage ? `<p class="su-err">つないであるページが見つかりません。1の2をしてから「もう一度読み込む」を押してください。</p>` : ""}
    <label>作る場所（Notionのページ）</label><select id="suPage">${suOpts(c.pages, "")}</select>
    <p class="muted">このページの中に、区分・班・役職・アンケート管理・回答のデータベースと、設定ページを作ります。${(cur.made || []).length ? "すでに作ったものは作り直しません。" : ""}</p>
    ${settingsMade ? `<p class="muted">合言葉とエラー通知先は、Notionの設定ページで変えられます。</p>` : `
    <label>作る人の合言葉</label><input id="suPw" autocomplete="off" placeholder="作る人の画面に入るときの合言葉">
    <label>エラーが起きたときの連絡先（メール）</label><input id="suMail" type="email" value="${esc(c.me || "")}">`}
    <p id="suErr2" class="su-err"></p>`;
  const db = document.getElementById("suDb").value;
  if(db) setupPickDb(db);
}
async function setupPickDb(id){
  const box = document.getElementById("suMap");
  SU.props = null;
  if(!id){ box.innerHTML = ""; return; }
  box.innerHTML = `<div class="loading">項目を読み込み中…</div>`;
  try { SU.props = await call("apiSetupMemberProps", setupKey(), id); }
  catch(e){ box.innerHTML = `<p class="su-err">${esc(errMsg(e))}</p>`; return; }
  const prev = (SU.conn.current || {}).member || {};
  const of = types => SU.props.filter(p => types.indexOf(p.type) >= 0);
  const guess = (list, names, keep) => (keep && list.some(p => p.name === keep)) ? keep : ((list.find(p => names.some(n => p.name.indexOf(n) >= 0)) || {}).name || "");
  const textT = ["title", "rich_text", "formula"], statT = ["select", "status", "checkbox", "multi_select"];
  const nameL = of(textT), kanaL = of(textT), statL = of(statT);
  const nm = guess(nameL, ["名前", "氏名", "Name"], prev.NAME) || ((nameL.find(p => p.type === "title") || {}).name || "");
  const kn = guess(kanaL, ["ふりがな", "フリガナ", "よみ", "カナ"], prev.KANA);
  const stt = guess(statL, ["在籍", "ステータス", "状況", "状態"], prev.STATUS);
  const o = (list, sel, empty) => (empty !== undefined ? `<option value="">${esc(empty)}</option>` : "") + list.map(p => `<option value="${esc(p.name)}" ${p.name === sel ? "selected" : ""}>${esc(p.name)}</option>`).join("");
  box.innerHTML = `<div class="su-map">
      <div class="inl inl-sel"><span class="inl-lb">名前</span><select id="suName">${o(nameL, nm)}</select></div>
      <div class="inl inl-sel"><span class="inl-lb">ふりがな</span><select id="suKana">${o(kanaL, kn, "なし")}</select></div>
      <div class="inl inl-sel"><span class="inl-lb">在籍状況</span><select id="suStat" onchange="setupStatChange()">${o(statL, stt, "なし（全員を在籍中にする）")}</select></div>
      <div class="inl inl-sel" id="suActRow"><span class="inl-lb">在籍中の値</span><span id="suActBox"></span></div>
    </div>`;
  setupStatChange(prev.ACTIVE_VALUE);
}
function setupStatChange(keep){
  const name = document.getElementById("suStat").value;
  const p = SU.props.find(x => x.name === name);
  const row = document.getElementById("suActRow"), box = document.getElementById("suActBox");
  if(!p){ row.style.display = "none"; return; }
  row.style.display = "";
  if(p.type === "checkbox"){ box.innerHTML = `<span class="muted">チェックが入っている人を在籍中にします</span>`; return; }
  const act = (typeof keep === "string" && p.options.indexOf(keep) >= 0) ? keep : (p.options.find(v => /在籍|在会|有効|現役|Active/i.test(v)) || "");
  box.innerHTML = `<select id="suAct"><option value="">選んでください</option>${p.options.map(v => `<option ${v === act ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>`;
}
async function setupRun(){
  if(SU.busy) return;
  const err = document.getElementById("suErr2"); err.textContent = "";
  const v = id => { const e = document.getElementById(id); return e ? e.value.trim() : ""; };
  const stat = v("suStat"), sp = SU.props && SU.props.find(x => x.name === stat);
  const cfg = {
    memberDb: v("suDb"), parentPage: v("suPage"), password: v("suPw"), errorMail: v("suMail"),
    member: { NAME: v("suName"), KANA: v("suKana"), STATUS: stat, STATUS_TYPE: sp ? sp.type : "", ACTIVE_VALUE: v("suAct") },
  };
  const settingsMade = ((SU.conn.current || {}).made || []).indexOf("SETTINGS_PAGE_ID") >= 0;
  const miss = [];
  if(!cfg.memberDb) miss.push("メンバーのデータベース");
  if(cfg.memberDb && !cfg.member.NAME) miss.push("名前の項目");
  if(sp && sp.type !== "checkbox" && !cfg.member.ACTIVE_VALUE) miss.push("在籍中の値");
  if(!cfg.parentPage) miss.push("作る場所");
  if(!settingsMade && !cfg.password) miss.push("合言葉");
  if(miss.length){ err.textContent = "まだ選んでいない項目があります：" + miss.join("・"); return; }
  SU.busy = true;
  const btn = document.getElementById("suRun"); btn.textContent = "作っています…（1分ほどかかります）"; btn.disabled = true;
  try {
    const r = await call("apiSetupRun", setupKey(), cfg);
    sessionStorage.setItem(SETUP_OK_KEY, "1");
    if(cfg.password) sessionStorage.setItem(PASS_KEY, cfg.password);
    sheetOpen(1, `${ic("check")}初期設定が終わりました`, `
      <p class="muted" style="margin-top:0">Notionとドライブに、次のものを用意しました。</p>
      <ul class="su-done">${r.made.map(m => `<li>${ic("check")}${m.url ? `<a href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.label)}</a>` : esc(m.label)}</li>`).join("") || "<li>新しく作るものはありませんでした（メンバーDBのつなぎ直しだけ行いました）</li>"}</ul>
      <p class="muted">作ったフォームは、ドライブの<a href="${esc(r.folderUrl)}" target="_blank" rel="noopener">「アンケートフォルダ」</a>に入ります。役職は、作る人の画面の歯車 →「役職の管理」から足せます。</p>`,
      `<button class="btn" onclick="setupDone()">作る人の画面に進む</button>`, () => { view = null; load(); }); // ×で閉じても作る人の画面に進む
  } catch(e){
    err.textContent = errMsg(e);
    btn.textContent = "もう一度押す（続きから作ります）"; btn.disabled = false;
  }
  SU.busy = false;
}
function openSetup(){ renderSetup({ hasToken: true }, true); }
/** 初期設定を終えて、作る人の画面に進む */
function setupDone(){ sheetClose(1, false); } // 閉じると作る人の画面を読み込む（上の onClose）

// ----- 一覧 -----
async function load(){
  if(await needSetup()) return;
  if(!pass()) return renderLogin();
  if(!DATA.length){ const c = store.get(LIST_KEY); if(c) DATA = c; }
  updating = true;
  if(DATA.length){ if(!view) render(); } else document.getElementById("app").innerHTML = `<div class="loading">読み込み中…</div>`;
  api("apiRemindTemplate").then(t => { if(t){ REMIND = t; store.set(REMIND_KEY, t); } }).catch(() => {});
  api("apiSeriesList").then(r => { SERIES = (r || []).map(x => x.name); }).catch(() => {});
  try {
    const res = await Promise.all([api("apiAdminList"), api("apiRoles")]);
    DATA = res[0]; ROLES = res[1];
    store.set(LIST_KEY, DATA); store.set(ROLES_KEY, ROLES);
    if(tab !== "all" && tab !== "none" && !ROLES.some(r => r.id === tab)) setTab("all", true);
    updating = false;
    if(!view) render();
  } catch(e){
    updating = false;
    if(!pass()) return;
    if(DATA.length){ if(!view) render(); toast("最新の一覧を読み込めませんでした。少し待ってから上の帯を押してください"); }
    else document.getElementById("app").innerHTML = `<div class="empty">読み込みに失敗しました：${esc(errMsg(e))}<br><br><button class="btn" onclick="load()">もう一度読み込む</button></div>`;
  }
}
function setTab(t, silent){
  tab = t; store.set(TAB_KEY, t);
  const el = document.getElementById("role");
  if(el) el.value = (t !== "all" && t !== "none") ? t : "";
  if(!silent) render();
}
function setKiView(v){ kiView = v === "all" ? "all" : Number(v); render(); }
async function reloadMaster(){
  modal(`<div class="loading">Notionからメンバー・班・役職を読み直しています…</div>`);
  try {
    const r = await api("apiReloadMaster");
    closeModal();
    toast(`読み直しました（在籍中 ${r.members}名・班 ${r.hans}件・役職 ${r.roles}件）`);
    load();
  } catch(e){ modal(`<p>読み直しに失敗しました：${esc(errMsg(e))}</p><button class="btn gray" onclick="closeModal()">閉じる</button>`); }
}
function keepInputs(){
  const v = {};
  ["ttl", "dl", "pub", "unit", "author", "role", "kiSel", "series", "seriesNew"].forEach(k => { const el = document.getElementById(k); if(el) v[k] = el.value; });
  return v;
}
function restoreInputs(v){
  Object.keys(v).forEach(k => { const el = document.getElementById(k); if(el && v[k] !== undefined && v[k] !== "") el.value = v[k]; });
  if(document.getElementById("series")) onSeriesChange("series");
}
/** 新しいアンケートの作成欄。withBtn＝欄の中に「作成する」を置く（スマホ）。PCのポップアップでは下の帯に置く */
// ----- 項目名の右の「？」で開く説明・文字が切れないプルダウン -----
// 【理由】説明文がいつも出ていると作成欄がごちゃごちゃして見えるため、項目名の右の小さなボタンを押したときだけ出す（2026/12/30 ひろみんの指定）
//  id＝欄のid。説明は同じ id で helpNote に書き、欄の下に置く
function helpLabel(id, icon, name, req){
  return `<div class="lb-h"><label>${icon ? ic(icon) : ""}${name}${req ? ' <span class="req">必須</span>' : ""}</label><button type="button" class="help-btn" title="説明を見る" aria-label="${name}の説明" aria-expanded="false" aria-controls="${id}Note" onclick="helpToggle(this)">${ic("help")}</button></div>`;
}
const helpNote = (id, text) => `<p class="field-note help-note" id="${id}Note" hidden>${text}</p>`;
function helpToggle(b){
  const n = document.getElementById(b.getAttribute("aria-controls")); if(!n) return;
  n.hidden = !n.hidden;
  b.setAttribute("aria-expanded", String(!n.hidden));
}
/** 選んだ文字が長くても切れずに折り返すプルダウン。opts＝[{ v: 値, t: 文字 }]
 *  【理由】ふつうのプルダウンは1行しか出せず、欄より長い文字が切れる。選んだ文字は下の .wsel-tx に出し、
 *  本物のプルダウンは透明にして上に重ねる（選ぶ操作・キーボード・読み上げは本物のまま） */
function wrapSelect(id, name, onch, opts, cur){
  const sel = opts.find(o => o.v === cur) || opts[0];
  return `<div class="wsel"><select id="${id}" aria-label="${name}" onchange="${onch}">
      ${opts.map(o => `<option value="${esc(o.v)}"${o === sel ? " selected" : ""}>${esc(o.t)}</option>`).join("")}
    </select><span class="wsel-tx" aria-hidden="true">${esc(sel.t)}</span></div>`;
}
function wselSync(el){
  const tx = el && el.closest(".wsel") && el.closest(".wsel").querySelector(".wsel-tx"), o = el && el.options[el.selectedIndex];
  if(tx) tx.textContent = o ? o.textContent : "";
}
// 選び直したとき（change）と、書きかけを戻したとき（restoreDraft が出す input）に、見えている文字をそろえる
["change", "input"].forEach(t => document.addEventListener(t, e => { if(e.target.matches && e.target.matches(".wsel select")) wselSync(e.target); }));
// ----- 質問を編集する人（フォームの編集者） -----
// 【理由】Googleフォームの質問を足すには、編集の許可をもらったGoogleアカウントが要る。フォームの持ち主は管理用アカウントなので、
//  作る人が開くと「編集権限をリクエスト」になっていた。作る人のGoogleアカウントを入れてもらい、GASが編集者に足す。
// 必須（2026/12/09 ひろみんの指定）：入れ忘れると、作った人が質問を足せずに止まるため
function editorFieldHtml(id, val, onin){
  const v = val !== undefined ? val : (localStorage.getItem(EDITOR_KEY) || "");
  return `${helpLabel(id, "pencil", "質問を編集する人のGoogleアカウント", true)}
    <input id="${id}" type="email" inputmode="email" autocomplete="email" placeholder="例：yamada@gmail.com（2人以上はカンマで区切る）" value="${esc(v)}"${onin ? ` oninput="${onin}"` : ` oninput="this.classList.toggle('blank',!this.value.trim())"`} class="${v.trim() ? "" : "blank"}">
    ${helpNote(id, "入れた人が、自分のGoogleアカウントでフォームの質問を足したり直したりできるようになります。Googleアカウントは、Gmail以外のメールアドレスでも作れます。")}`;
}
/** 編集者を足した結果を、完了の画面の一言にする */
function editorsNote(ed){
  if(!ed) return "";
  const ok = ed.added && ed.added.length ? `${ed.added.join("、")} がフォームの質問を編集できるようになりました。` : "";
  const ng = ed.failed && ed.failed.length ? `${ed.failed.map(f => `${f.email}（${f.reason}）`).join("、")} は編集者に足せませんでした。` : "";
  return ok + ng;
}
function addEditorModal(id){
  const s = find(id);
  modal(`<h3 style="margin-top:0">${ic("pencil")}質問を編集できる人を足す</h3><p>${esc(s.title)}</p>
    ${editorFieldHtml("ae")}
    <p class="muted">足した人は、フォームの編集画面で届いた回答も見られます。回答を非表示にしているアンケートでは、足す人を絞ってください。</p>
    <button class="btn" onclick="doAddEditor('${id}')">足す</button> <button class="btn gray" onclick="closeModal()">キャンセル</button>`);
}
async function doAddEditor(id){
  const v = document.getElementById("ae").value.trim();
  if(!v){ toast("Googleアカウントのメールアドレスを入れてください"); return; }
  localStorage.setItem(EDITOR_KEY, v);
  modal(`<div class="loading">編集できる人を足しています…</div>`);
  try {
    const r = await api("apiAddFormEditor", id, v);
    modal(`<h3 style="margin-top:0">${ic("pencil")}編集できる人</h3><p>${esc(editorsNote(r))}</p><button class="btn gray" onclick="closeModal()">閉じる</button>`);
  } catch(e){
    modal(`<p>足せませんでした：${esc(errMsg(e))}</p><button class="btn gray" onclick="addEditorModal('${id}')">戻る</button>`);
  }
}
// ----- 回答のスプレッドシートのまとめ先（シリーズ） -----
// 【理由】基本は1つのアンケートに1つのスプレッドシート。毎月の振り返りなど同じシリーズのアンケートだけは、
//  1つのスプレッドシートにタブを足してまとめたい（2026/12/28 ひろみんの指定）。作るとき・複製するとき・編集で選べる
let SERIES = [];
function seriesNames(){
  const set = new Set(SERIES);
  DATA.forEach(s => { if(s.series) set.add(s.series); });
  return Array.from(set);
}
/** move＝作ったあとの編集で使う（いまとちがうまとめ先を選んだら、元のシートがどうなるかを下に出す） */
function seriesSelect(id, cur, move){
  const names = seriesNames();
  if(cur && names.indexOf(cur) < 0) names.unshift(cur);
  const opts = [{ v: "", t: "このアンケートだけのスプレッドシートを作る（いつもの）" }]
    .concat(names.map(n => ({ v: n, t: `「${n}」のスプレッドシートにタブを足す` })), [{ v: "__new", t: "＋ 新しいまとめを作る（シリーズ名を入れる）" }]);
  return `${helpLabel(id, "sheet", "回答のスプレッドシート")}${wrapSelect(id, "回答のスプレッドシート", `onSeriesChange('${id}')`, opts, cur)}
    <div id="${id}NewWrap" hidden><input id="${id}New" placeholder="例：定例会の振り返り（毎月）"></div>
    ${helpNote(id, "同じシリーズのアンケートを1つのスプレッドシートにまとめるときに選びます。複製すると、元と同じまとめ先を引き継ぎます。")}${move ? `<p class="field-note series-move" id="${id}Move" data-cur="${esc(cur || "")}" hidden></p>` : ""}`;
}
function onSeriesChange(id){
  const w = document.getElementById(id + "NewWrap");
  const v = document.getElementById(id).value;
  if(w) w.hidden = v !== "__new";
  const mv = document.getElementById(id + "Move");
  if(mv){
    mv.hidden = v === mv.dataset.cur;
    mv.textContent = "保存すると、これまでの回答もまとめて移ります。元のスプレッドシートは消えませんが、更新は止まり、タブ名の頭に「旧｜」が付きます。" + (v ? "まとめ先のスプレッドシートを開ける人は、この回答も見られるようになります。" : "");
  }
  wselSync(document.getElementById(id)); // 画面を描き直して値を戻したときは change が出ないため
}
/** 選んだまとめ先（シリーズ名）。null＝新しいまとめなのに名前が空 */
function seriesValue(id){
  const el = document.getElementById(id);
  if(!el) return "";
  if(el.value !== "__new") return el.value;
  const v = (document.getElementById(id + "New").value || "").trim();
  return v || null;
}
function createFormHtml(withBtn){
  return `
      <div class="form-meter">${openMeterHtml()}</div>
      <div class="form-grid">
        <div class="g-all"><label>タイトル <span class="req">必須</span></label><input id="ttl" placeholder="例：11月 定例会の満足度アンケート" oninput="checkReady()"></div>
        <div class="g-2">${pubModeSelect("pubMode", "onPubMode('pubMode','pubWrap')")}
          <div id="pubWrap" hidden><label class="lb-row"><span>公開日時 <span class="req">必須</span></span></label><input id="pub" type="datetime-local" onfocus="fillPubNow()" onclick="fillPubNow()" onchange="checkReady()" oninput="checkReady()"></div></div>
        <div><label>締め切り <span class="req">必須</span></label><input id="dl" type="date" min="${todayStr()}" onchange="checkReady()" oninput="checkReady()"></div>
      </div>
      <div class="form-grid">
        <div><label>役職（どの役職が出すアンケートか）${ROLES.length ? ' <span class="req">必須</span>' : ""}</label>${roleSelect("role", tab !== "all" && tab !== "none" ? tab : "", "onRoleChange(this)", true)}</div>
        <div><label>回答の単位 <span class="req">必須</span></label><select id="unit" onchange="checkReady()"><option value="">…</option><option value="人ごと">人ごと（1人1回答）</option><option value="班ごと">班ごと（1班1回答）</option></select></div>
      </div>
      <div class="form-grid">
        <div><label>作成者 <span class="req">必須</span></label><div class="au-combo"><input id="author" placeholder="お名前（選ぶか、入力）" autocomplete="off" value="${esc(localStorage.getItem(AUTHOR_KEY) || "")}" oninput="checkReady();authorList(this,true)" onfocus="authorList(this,false)" onblur="authorClose(this)"><button type="button" class="au-tg" tabindex="-1" onmousedown="event.preventDefault()" onclick="authorToggle(this)" aria-label="担当から選ぶ">${ic("down")}</button><div class="au-dd" hidden></div></div></div>
      </div>
      <div class="form-grid">
        <div>${editorFieldHtml("editorEmail", undefined, "checkReady()")}</div>
      </div>
      <div class="form-grid">
        <div class="g-2">${seriesSelect("series", "")}</div>
      </div>
      <div class="form-grid">
        <div class="inl"><span class="inl-lb">${ic("userplus")}リスト外の回答</span><label class="chk"><input type="checkbox" id="guest"> 名簿にない人も回答できるようにする</label></div>
      </div>
      <div class="form-grid">
        <div class="inl"><span class="inl-lb">${ic("lock")}回答の表示</span><label class="chk"><input type="checkbox" id="secret"> 回答を非表示にする（管理者だけ確認可能）</label></div>
      </div>
      <div class="form-grid">
        <div class="inl"><span class="inl-lb">${ic("users")}回答の任意</span><label class="chk"><input type="checkbox" id="optional"> 回答は任意（全員が答えなくてよい）</label></div>
      </div>
      <div class="form-grid">
        <div class="inl inl-top"><span class="inl-lb">${ic("users")}対象者</span>${targetPickHtml("ct", [], true)}</div>
      </div>
      <div class="form-grid">
        <div class="inl inl-sel"><span class="inl-lb">${ic("calendar")}期</span>${kiSelect("kiSel", CUR_KI)}</div>
      </div>
      <p id="needMsg" class="need">必要事項をすべて入力してください</p>
      ${withBtn ? `<button class="btn" id="createBtn" onclick="createSurvey()" disabled>作成する</button>` : ""}
      <p class="muted">作成すると、名前のプルダウン入りのGoogleフォームができます。完了の画面に出るリンクから、聞きたい質問を足してください。公開日時を入れた場合は、その時刻まで「公開待ち」になります（最大15分遅れます）。期は今期が最初から入っています。次の期のアンケートを先に作るときは切り替えてください。</p>`;
}
function render(){
  if(view) return; // 初期設定の画面を出しているあいだは一覧を描かない
  const kept = keepInputs();
  renderList();
  restoreInputs(kept);
  checkReady();
}
function missingItems(){
  const v = k => (document.getElementById(k) || {}).value || "";
  const miss = [];
  if(!v("ttl").trim()) miss.push("タイトル");
  if(!v("dl")) miss.push("締め切り");
  if(!v("unit")) miss.push("回答の単位");
  if(ROLES.length && !v("role")) miss.push("役職");
  if(!v("author").trim()) miss.push("作成者");
  if(v("pubMode") === "at" && !v("pub")) miss.push("公開日時");
  if(document.getElementById("editorEmail") && !v("editorEmail").trim()) miss.push("質問を編集する人");
  return miss;
}
function checkReady(){
  const btn = document.getElementById("createBtn"), msg = document.getElementById("needMsg");
  if(!btn) return;
  authorPick(); // 作成欄を描いたとき、選んでいる役職の担当を候補に出す
  const miss = missingItems();
  const names = { ttl: "タイトル", dl: "締め切り", unit: "回答の単位", role: "役職", author: "作成者", editorEmail: "質問を編集する人", pub: "公開日時" };
  Object.keys(names).forEach(k => { const el = document.getElementById(k); if(el) el.classList.toggle("blank", miss.includes(names[k])); });
  const pub = document.getElementById("pub");
  if(pub) pub.classList.toggle("blank", !pub.value); // 「日時を決めて公開」のときは必須
  btn.disabled = miss.length > 0;
  if(msg){ msg.style.display = miss.length ? "" : "none"; msg.textContent = "必要事項をすべて入力してください（未入力：" + miss.join("・") + "）"; }
}
// ----- 公開のしかた -----
// 【理由】公開日時が空だと作ったとたんに公開され、質問を作っている途中なのに回答する人の画面に出てしまっていた（くらわんかっ！の要望）。
//  初期値を「あとで手で公開する」にして、質問を作り終えてから「今すぐ公開」を押す流れにした。
function pubModeSelect(id, onch){
  return `${helpLabel(id, "", "公開のしかた")}${wrapSelect(id, "公開のしかた", onch, [
      { v: "manual", t: "質問を作ってから、手で公開する（おすすめ）" },
      { v: "at", t: "日時を決めて、自動で公開する" },
      { v: "now", t: "作ったら、すぐ公開する" }], "manual")}
    ${helpNote(id, "「公開待ち」で作ります。質問を足し終わったら、一覧の「今すぐ公開」を押してください。")}`;
}
function onPubMode(selId, wrapId){
  const m = (document.getElementById(selId) || {}).value, w = document.getElementById(wrapId), n = document.getElementById(selId + "Note");
  if(w) w.hidden = m !== "at";
  if(n) n.textContent = m === "manual" ? "「公開待ち」で作ります。質問を足し終わったら、一覧の「今すぐ公開」を押してください。"
    : m === "at" ? "決めた日時になると、自動で公開します（15分ほど遅れることがあります）。" : "作ったとたんに公開され、回答する人の画面に出ます。質問をあとから足すときは気をつけてください。";
  checkReady();
}
/** 公開日時の欄を開いたとき、空なら今の日時を入れておく（そこから選び直せる） */
function fillPubNow(){
  const el = document.getElementById("pub");
  if(!el || el.value) return;
  const d = new Date(), p = n => String(n).padStart(2, "0");
  el.value = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  checkReady();
}
/** 公開日時を空に戻す（空ならすぐ公開） */
function clearPub(){
  const el = document.getElementById("pub");
  if(el){ el.value = ""; checkReady(); }
}
// ----- 役職の担当（期ごと）：だれがどの役職かを期ごとに見る・次の期に写す -----
// 【理由】役職は期ごとに替わる。次の期の担当を先に登録でき、あとから「29期の運営はだれだったか」も見返せるようにする。
//  担当のつなぎ直しはNotionの「役職の担当」DBで行う（ひろみんが選んだ場所）。画面では確かめることと、前の期を写すことだけをする。
let RA = null, RA_KI = 0, RA_OPEN = false;
async function roleAssign(){
  sheetOpen(1, `${ic("users")}役職の担当の管理`, `<div class="loading sh-loading">読み込んでいます…</div>`);
  try { RA = await api("apiRoleAssign"); } catch(e){ sheetOpen(1, "役職の担当", `<div class="empty">読み込めませんでした：${esc(errMsg(e))}</div>`); return; }
  RA_KI = RA_KI || RA.ki; roleAssignRender();
}
function roleAssignRender(){
  const kis = [...new Set(RA.rows.map(r => r.ki).concat([RA.ki - 1, RA.ki, RA.ki + 1]))].filter(Boolean).sort((a, b) => a - b);
  const rows = RA.rows.filter(r => r.ki === RA_KI);
  const rs = roleFlat(ROLES.filter(r => r.active || rows.some(x => x.roleId === r.id)));
  const nm = id => { const m = RA.members[id]; return m ? (m.active ? esc(m.name) : `<span class="muted">${esc(m.name)}（退会）</span>`) : '<span class="muted">（不明）</span>'; };
  const prev = RA.rows.filter(r => r.ki === RA_KI - 1).length;
  const body = `<div class="ra-bar"><label>期</label><select onchange="RA_KI=Number(this.value);roleAssignRender()">${kis.map(k => `<option value="${k}" ${k === RA_KI ? "selected" : ""}>${k}期${k === RA.ki ? "（今期）" : k === RA.ki + 1 ? "（次の期）" : ""}</option>`).join("")}</select>
      <span class="ra-links"><a href="#" onclick="roleAssignReload();return false;">${ic("refresh")}Notionから読み直す</a>${RA.dbUrl ? `<a href="${esc(RA.dbUrl)}" target="_blank" rel="noopener">${ic("link")}Notionで開く</a>` : ""}</span></div>
    <p class="muted">${RA_KI}期に、だれがどの役職かの一覧です。「担当を選ぶ」でメンバーを選ぶと、すぐに保存され、Notionの「役職の担当」DBにも1分ほどで書き写します。役職でしぼったアンケートは、そのアンケートの期の担当で対象者が決まります。</p>
    <div class="ra-tools"><button class="mini gray ra-rm" onclick="roleManager()">${ic("list")}役職を編集（追加・名前・まとまり・削除）</button><a href="#" onclick="raFoldAll(true);return false;">すべて開く</a><a href="#" onclick="raFoldAll(false);return false;">すべて閉じる</a></div>
    <div class="ra-list">${raListHtml(rs, rows, nm)}</div>
    ${prev ? `<div class="ra-copy"><p class="muted">${RA_KI - 1}期の担当をそのまま${RA_KI}期に写せます。${RA_KI}期にすでにある役職はそのままにします。写したあと、替わった人だけNotionで直してください。</p>
      <button class="btn gray" id="raCopy" onclick="roleAssignCopy(${RA_KI - 1}, ${RA_KI})">${ic("copy")}${RA_KI - 1}期の担当を${RA_KI}期に写す</button></div>` : ""}`;
  RA_OPEN = true;
  sheetOpen(1, `${ic("users")}役職の担当の管理`, body, `<button class="btn gray" onclick="sheetClose(1)">閉じる</button>`, () => { RA_OPEN = false; });
}
/**
 * 役職の担当の一覧。役職ごとに開け閉めできる（見出しに人数と名前の一部を出す）。まとまりは、開くと中の役職が並ぶ。
 * 開いた役職はその端末に覚えておく。最初は閉じておく。
 * 【理由】役職が増えると一覧が長くなり、目当ての役職を探しにくい（ひろみんの指摘）。
 */
const RA_OPEN_KEY = "spRaOpen";
const raOpenSet = () => { try { return new Set(JSON.parse(localStorage.getItem(RA_OPEN_KEY) || "[]")); } catch(e){ return new Set(); } };
function raFoldSet(id, open){ const st = raOpenSet(); if(open) st.add(id); else st.delete(id); try { localStorage.setItem(RA_OPEN_KEY, JSON.stringify([...st])); } catch(e){} }
function raFoldAll(open){ document.querySelectorAll(".ra-fold").forEach(d => { d.open = open; raFoldSet(d.dataset.id, open); }); }
function raListHtml(rs, rows, nm){
  const st = raOpenSet();
  const idsOf = id => rows.filter(x => x.roleId === id).flatMap(x => x.memberIds);
  const peek = ids => ids.length ? ids.slice(0, 3).map(id => (RA.members[id] || {}).name || "").join("・") + (ids.length > 3 ? ` ほか${ids.length - 3}名` : "") : "担当なし";
  const one = (r, kid) => { const ids = idsOf(r.id);
    return `<details class="ra-fold${kid ? " ra-kid" : ""}" data-id="${r.id}" ${st.has(r.id) ? "open" : ""} ontoggle="raFoldSet('${r.id}', this.open)">
      <summary><span class="ra-sn">${esc(r.name)}</span><span class="ra-sc">${ids.length}名</span><span class="ra-sp${ids.length ? "" : " none"}">${esc(peek(ids))}</span></summary>
      <div class="ra-fb"><div class="ra-mem">${ids.length ? ids.map(id => `<span class="hw-chip">${nm(id)}</span>`).join("") : `<span class="muted">${RA_KI}期の担当がまだありません</span>`}</div>
        <button class="mini gray ra-edit" onclick="raPick('${r.id}')">${ic("pencil")}担当を選ぶ</button></div></details>`; };
  return roleTree(rs).map(g => {
    if(!g.kids.length) return one(g.r, false);
    const own = idsOf(g.r.id), all = new Set(own.concat(g.kids.flatMap(k => idsOf(k.id))));
    return `<details class="ra-fold ra-grp" data-id="${g.r.id}" ${st.has(g.r.id) ? "open" : ""} ontoggle="raFoldSet('${g.r.id}', this.open)">
      <summary><span class="ra-sn">${esc(g.r.name)}</span><span class="ra-sc">中の役職 ${g.kids.length}つ・${all.size}名</span><span class="ra-sp">${esc(g.kids.map(k => `${k.name} ${idsOf(k.id).length}`).join("／"))}</span></summary>
      <div class="ra-fb ra-gb"><button class="mini ra-edit" onclick="raPickGroup('${g.r.id}')">${ic("pencil")}中の役職の担当をまとめて選ぶ</button>
        ${own.length ? `<div class="ra-own"><small class="muted">${esc(g.r.name)}自身の担当：</small>${own.map(id => `<span class="hw-chip">${nm(id)}</span>`).join("")}</div>` : ""}
        <div class="ra-kids">${g.kids.map(k => one(k, true)).join("")}</div></div></details>`;
  }).join("") || '<div class="empty">役職がまだありません</div>';
}
/** 担当を選ぶ（メンバーにチェックを付けて保存。Notionの「役職の担当」DBにも書く） */
let RA_SEL = null;
function raPick(roleId){
  const cur = RA.rows.filter(x => x.ki === RA_KI && x.roleId === roleId).flatMap(x => x.memberIds);
  RA_SEL = { roleId, ids: new Set(cur) };
  const ms = Object.entries(RA.members).filter(([id, m]) => m.active || RA_SEL.ids.has(id))
    .sort((a, b) => (RA_SEL.ids.has(b[0]) - RA_SEL.ids.has(a[0])) || String(a[1].kana || a[1].name).localeCompare(String(b[1].kana || b[1].name), "ja"));
  modal(`<h3>${ic("users")}${RA_KI}期 ${esc(roleName(roleId))}の担当</h3>
    <p class="muted">担当する人にチェックを付けて「保存する」を押してください。いま <b id="raN">${RA_SEL.ids.size}</b>名を選んでいます。</p>
    ${ms.length > 8 ? `<input class="ra-q" placeholder="名前・ふりがなでしぼりこむ" oninput="raFilter(this.value)">` : ""}
    <div class="ra-pick">${ms.map(([id, m]) => `<label class="ra-opt" data-k="${esc(hwKey(m.name) + " " + hwHira(m.kana || ""))}"><input type="checkbox" value="${id}" ${RA_SEL.ids.has(id) ? "checked" : ""} onchange="raToggle(this)"><span>${esc(m.name)}${m.active ? "" : '<small class="muted">（退会）</small>'}</span></label>`).join("") || '<div class="empty">在籍中のメンバーがいません</div>'}</div>
    <p class="ra-gap"></p>
    <button class="btn" id="raSave" onclick="raSave()">保存する</button> <button class="btn gray" onclick="closeModal()">やめる</button>`);
}
/**
 * まとまり（例：ビジホス）を開いて、中の役職ごとの担当を1つの画面で選ぶ。上のタブで役職を切り替え、下のメンバーにチェックを付ける。
 * 【理由】ビジホスを選んだら、その中でコーディネーター・オープンネットワーカーなどの担当をまとめて決められるようにする（ひろみんの希望）。
 */
let RG = null;
function raPickGroup(gid){
  const kids = roleFlat(ROLES).filter(r => r.parentId === gid && (r.active || RA.rows.some(x => x.ki === RA_KI && x.roleId === r.id)));
  if(!kids.length) return raPick(gid);
  RG = { gid, kids: kids.map(r => r.id), cur: kids[0].id, sel: {}, q: "" };
  kids.forEach(r => { RG.sel[r.id] = new Set(RA.rows.filter(x => x.ki === RA_KI && x.roleId === r.id).flatMap(x => x.memberIds)); });
  raGroupRender();
}
function raGroupRender(){
  const set = RG.sel[RG.cur];
  const taken = id => RG.kids.filter(k => k !== RG.cur && RG.sel[k].has(id)).map(k => roleName(k));
  const ms = Object.entries(RA.members).filter(([id, m]) => m.active || set.has(id))
    .sort((a, b) => (set.has(b[0]) - set.has(a[0])) || String(a[1].kana || a[1].name).localeCompare(String(b[1].kana || b[1].name), "ja"));
  const k = hwKey(RG.q), h = hwHira(RG.q);
  modal(`<h3>${ic("users")}${RA_KI}期 ${esc(roleName(RG.gid))}の担当</h3>
    <p class="muted">上で役職を選び、その担当にチェックを付けます。全部の役職を選び終えたら「まとめて保存する」を押してください。</p>
    <div class="rg-tabs">${RG.kids.map(id => `<button type="button" class="rg-tab${id === RG.cur ? " on" : ""}" onclick="RG.cur='${id}';raGroupRender()">${esc(roleName(id))}<small>${RG.sel[id].size}名</small></button>`).join("")}</div>
    <div class="rg-now">${ic("pencil")}<b>${esc(roleName(RG.cur))}</b> の担当を選んでいます（${set.size}名）</div>
    ${ms.length > 8 ? `<input class="ra-q" placeholder="名前・ふりがなでしぼりこむ" value="${esc(RG.q)}" oninput="RG.q=this.value;raFilter(this.value)">` : ""}
    <div class="ra-pick">${ms.map(([id, m]) => { const t = taken(id); const d = hwKey(m.name) + " " + hwHira(m.kana || "");
      return `<label class="ra-opt" data-k="${esc(d)}" ${k && !(d.includes(k) || (h && d.includes(h))) ? 'style="display:none"' : ""}><input type="checkbox" value="${id}" ${set.has(id) ? "checked" : ""} onchange="raGroupToggle(this)"><span>${esc(m.name)}${m.active ? "" : '<small class="muted">（退会）</small>'}${t.length ? `<small class="rg-also">${esc(t.join("・"))}も担当</small>` : ""}</span></label>`; }).join("") || '<div class="empty">在籍中のメンバーがいません</div>'}</div>
    <p class="ra-gap"></p>
    <button class="btn" id="rgSave" onclick="raGroupSave()">まとめて保存する</button> <button class="btn gray" onclick="closeModal()">やめる</button>`);
}
function raGroupToggle(el){
  const set = RG.sel[RG.cur];
  if(el.checked) set.add(el.value); else set.delete(el.value);
  const tab = [...document.querySelectorAll(".rg-tab")].find(b => b.classList.contains("on")); if(tab) tab.querySelector("small").textContent = set.size + "名";
  const now = document.querySelector(".rg-now"); if(now) now.innerHTML = `${ic("pencil")}<b>${esc(roleName(RG.cur))}</b> の担当を選んでいます（${set.size}名）`;
}
async function raGroupSave(){
  btnBusy(document.getElementById("rgSave"), "保存しています…");
  try {
    RA = await api("apiSetRoleAssignMany", RA_KI, RG.kids.map(id => ({ roleId: id, memberIds: [...RG.sel[id]] })));
    closeModal(); toast(`${RA_KI}期 ${roleName(RG.gid)}の担当を保存しました`);
    if(RA.roles){ ROLES = RA.roles; store.set(ROLES_KEY, ROLES); }
    roleAssignRender();
  } catch(e){ toast("保存できませんでした：" + errMsg(e)); const b = document.getElementById("rgSave"); if(b){ b.disabled = false; b.classList.remove("busy"); b.textContent = "まとめて保存する"; } }
}
function raToggle(el){ if(el.checked) RA_SEL.ids.add(el.value); else RA_SEL.ids.delete(el.value); const n = document.getElementById("raN"); if(n) n.textContent = RA_SEL.ids.size; }
/** しぼりこみは打つたびに作り直さず、表示だけ切り替える（日本語の変換が途切れないように） */
function raFilter(v){ const k = hwKey(v), h = hwHira(v); document.querySelectorAll(".ra-opt").forEach(el => { const d = el.dataset.k; el.style.display = !k || d.includes(k) || (h && d.includes(h)) ? "" : "none"; }); }
async function raSave(){
  btnBusy(document.getElementById("raSave"), "保存しています…");
  try {
    RA = await api("apiSetRoleAssign", RA_KI, RA_SEL.roleId, [...RA_SEL.ids]);
    closeModal(); toast(`${RA_KI}期 ${roleName(RA_SEL.roleId)}の担当を${RA_SEL.ids.size}名にしました`);
    if(RA.roles){ ROLES = RA.roles; store.set(ROLES_KEY, ROLES); }
    roleAssignRender();
  } catch(e){ toast("保存できませんでした：" + errMsg(e)); const b = document.getElementById("raSave"); if(b){ b.disabled = false; b.textContent = "保存する"; } }
}
/** Notionで直接つなぎ直したときに、Notionから読み直す（ふだんはシートだけを読むので速い） */
async function roleAssignReload(){
  sheetOpen(1, `${ic("users")}役職の担当の管理`, `<div class="loading sh-loading">Notionから読み直しています…</div>`);
  try { const r = await api("apiRoleAssignReload"); RA = r.data; ROLES = r.roles; store.set(ROLES_KEY, ROLES); toast("Notionから読み直しました"); }
  catch(e){ toast("読み直せませんでした：" + errMsg(e)); }
  roleAssignRender();
}
async function roleAssignCopy(from, to){
  btnBusy(document.getElementById("raCopy"), "写しています…");
  try {
    const r = await api("apiCopyRoleAssign", from, to);
    toast(r.copied ? `${from}期の担当を${to}期に${r.copied}件写しました` : `${to}期にはもう担当があるため、写すものはありませんでした`);
    const [a, b] = await Promise.all([api("apiRoleAssign"), api("apiRoles")]); RA = a; ROLES = b; store.set(ROLES_KEY, ROLES); roleAssignRender();
  } catch(e){ toast("写せませんでした：" + errMsg(e)); roleAssignRender(); }
}
// ----- 対象の役職（答える人を役職でしぼる） -----
// 【理由】役員だけ・委員会だけに聞きたいアンケートで、関係のない人が未回答に並ばないようにする。役職の一覧はアンケートを出す役職と同じ。
//  だれがどの役職かは、Notionの役職DBの「メンバー」で手でつなぐ。公開したときに、その時点のつながりで対象者が決まる。
function targetPickHtml(pfx, ids, enabled, ki){
  ids = ids || []; ki = Number(ki) || CUR_KI;
  const rs = activeRoles();
  const on = ids.length > 0;
  if(!rs.length) return `<p class="muted">役職がまだありません。「設定」→「役職の管理」で追加してください。</p>`;
  return `<div class="tgt-pick" id="${pfx}Box">
    <label class="chk"><input type="radio" name="${pfx}Mode" value="all" ${on ? "" : "checked"} ${enabled ? "" : "disabled"} onchange="tgtMode('${pfx}')"> メンバー全員</label>
    <label class="chk"><input type="radio" name="${pfx}Mode" value="role" ${on ? "checked" : ""} ${enabled ? "" : "disabled"} onchange="tgtMode('${pfx}')"> 役職でしぼる</label>
    <div class="tgt-roles" id="${pfx}Roles" ${on ? "" : "hidden"}>
      ${roleTree(rs).map(g => g.kids.length ? `<div class="tgt-grp">${tgtRoleHtml(g.r, ids, enabled, ki, true)}<div class="tgt-kids">${g.kids.map(k => tgtRoleHtml(k, ids.includes(g.r.id) ? ids.concat([k.id]) : ids, enabled, ki, false, g.r.id)).join("")}</div></div>` : tgtRoleHtml(g.r, ids, enabled, ki)).join("")}
      <p class="field-note" id="${pfx}Note">だれがどの役職かは、Notionの「役職の担当」DBで期ごとにつなぎます（「設定」→「役職の担当の管理」で確かめられます）。このアンケートの期（<b>${ki}期</b>）の担当で、公開したときに対象者が決まります。</p>
    </div></div>`;
}
const roleCount = (r, ki) => Number(((r.membersByKi || {})[ki]) || 0);
function tgtRoleHtml(r, ids, enabled, ki, isGrp, parentId){
  const n = roleCount(r, ki);
  const chg = isGrp ? ` onchange="tgtGrp(this)"` : parentId ? ` data-parent="${parentId}" onchange="tgtKid(this)"` : "";
  return `<label class="tgt-role${n ? "" : " none"}${isGrp ? " grp" : ""}" data-role="${r.id}"><input type="checkbox" value="${r.id}" ${ids.includes(r.id) ? "checked" : ""} ${enabled ? "" : "disabled"}${chg}><span>${esc(r.name)}</span><small>${n ? n + "名" : ki + "期の担当なし"}</small></label>`;
}
/** まとまりにチェックを付けたら、中の役職にもまとめて付ける（外したら、まとめて外す） */
function tgtGrp(el){ el.closest(".tgt-grp").querySelectorAll(".tgt-kids input").forEach(x => { x.checked = el.checked; }); }
/** 中の役職を1つでも外したら、まとまりのチェックは外す（全部付けたら付ける） */
function tgtKid(el){
  const g = el.closest(".tgt-grp"), kids = [...g.querySelectorAll(".tgt-kids input")];
  g.querySelector(":scope > .tgt-role input").checked = kids.every(x => x.checked);
}
/** 期を切り替えたら、役職の横の人数と説明を、その期のものに変える */
function tgtSetKi(pfx, ki){
  ki = Number(ki) || CUR_KI;
  document.querySelectorAll(`#${pfx}Roles .tgt-role`).forEach(el => {
    const r = ROLES.find(x => x.id === el.dataset.role); if(!r) return;
    const n = roleCount(r, ki);
    el.classList.toggle("none", !n); el.querySelector("small").textContent = n ? n + "名" : ki + "期の担当なし";
  });
  const note = document.querySelector(`#${pfx}Note b`); if(note) note.textContent = ki + "期";
}
document.addEventListener("change", e => {
  if(e.target.id === "kiSel"){ tgtSetKi("ct", e.target.value); authorPick(); }
  if(e.target.id === "ek") tgtSetKi("et", e.target.value);
});
function tgtMode(pfx){
  const role = (document.querySelector(`input[name="${pfx}Mode"]:checked`) || {}).value === "role";
  const box = document.getElementById(pfx + "Roles"); if(box) box.hidden = !role;
}
/** 選んだ対象の役職ID。「メンバー全員」なら空の配列。役職でしぼるのに1つも選んでいなければ null */
function tgtValue(pfx){
  const m = document.querySelector(`input[name="${pfx}Mode"]:checked`);
  if(!m || m.value !== "role") return [];
  const ids = [...document.querySelectorAll(`#${pfx}Roles input:checked`)].map(x => x.value);
  return ids.length ? ids : null;
}
/** 対象の役職の表示。まとまりを選んでいるときは、中の役職は書かずにまとまりの名前だけにする */
const targetLabel = s => { const ids = s.targetRoleIds || []; if(!ids.length) return "";
  return ids.filter(id => { const r = ROLES.find(x => x.id === id); return !(r && r.parentId && ids.includes(r.parentId)); }).map(id => roleName(id) || "（不明な役職）").join("・"); };
function roleSelect(id, selected, onchg, allowAdd){
  return `<select id="${id}" data-prev="${esc(selected || "")}"${onchg ? ` onchange="${onchg}"` : ""}><option value="">（役職を選ばない）</option>` +
    roleFlat(activeRoles()).map(r => `<option value="${r.id}" ${r.id === selected ? "selected" : ""}>${r.parentId && activeRoles().some(p => p.id === r.parentId) ? "　└ " : ""}${esc(r.name)}</option>`).join("") +
    (allowAdd ? `<option value="__new">＋ 新しい役職を追加…</option>` : "") + `</select>`;
}
/** 作成欄の役職を選んだとき。「＋ 新しい役職を追加…」なら、元の選択に戻して追加の画面を開く */
function onRoleChange(el){
  if(el.value === "__new"){ el.value = el.dataset.prev || ""; addRoleModal(el.id); return; }
  el.dataset.prev = el.value;
  checkReady(); authorPick();
}
/**
 * 作成者の候補：選んだ役職（まとまりなら中の役職も）の、その期の担当を、作成者の欄の下に出す。押すと作成者に入る。
 * 【理由】「定例会向上委員会」を選んだら、その委員の中から作成者を選べるようにする（ひろみんの希望）。打ち間違いも減る。
 */
function authorNames(){
  const rid = (document.getElementById("role") || {}).value || "", ki = Number((document.getElementById("kiSel") || {}).value) || CUR_KI;
  const r = ROLES.find(x => x.id === rid);
  return { r, ki, names: r ? ((r.namesByKi || {})[ki] || []).slice().sort((a, b) => a.localeCompare(b, "ja")) : [] };
}
/* 作成者欄：ボックスの中のプルダウンで役職の担当を選べる。候補にない名前もそのまま入力できる（ひろみんの希望）。 */
function authorPick(){ document.querySelectorAll(".au-combo").forEach(c => { const { names } = authorNames(); c.classList.toggle("has", names.length > 0); const dd = c.querySelector(".au-dd"); if(dd && !dd.hidden) authorList(c.querySelector("input"), false); }); }
function authorList(el, typed){
  const c = el.closest(".au-combo"), dd = c.querySelector(".au-dd"), { r, ki, names } = authorNames();
  c.classList.toggle("has", names.length > 0);
  if(!names.length){ dd.hidden = true; return; }
  const v = el.value.trim();
  const list = typed && v ? names.filter(n => n.includes(v)) : names;
  if(!list.length){ dd.hidden = true; return; }
  dd.innerHTML = `<div class="au-hd">${esc(r.name)}（${ki}期）の担当</div>` + list.map(n => `<button type="button" class="au-op${n === v ? " on" : ""}" data-n="${esc(n)}" onmousedown="event.preventDefault()" onclick="authorSet(this)">${esc(n)}</button>`).join("");
  dd.hidden = false;
}
function authorToggle(b){ const c = b.closest(".au-combo"), dd = c.querySelector(".au-dd"), el = c.querySelector("input"); if(document.activeElement !== el){ el.focus(); authorList(el, false); return; } if(!dd.hidden){ dd.hidden = true; return; } authorList(el, false); }
function authorClose(el){ setTimeout(() => { const dd = el.closest(".au-combo").querySelector(".au-dd"); if(dd) dd.hidden = true; }, 150); }
function authorSet(b){ const c = b.closest(".au-combo"), el = c.querySelector("input"); el.value = b.dataset.n; c.querySelector(".au-dd").hidden = true; el.blur(); checkReady(); }
function authorPickMark(){}

// ----- 役職の追加・管理（消さずに「使わない」にして休ませる） -----
/** 役職を追加する画面。from は追加したあとに選ぶプルダウンのID（"role"）か、管理画面から開いたときは "manage" */
function addRoleModal(from){
  const by = ((document.getElementById("author") || {}).value || localStorage.getItem(AUTHOR_KEY) || "").trim();
  modal(`<h3 style="margin-top:0">${ic("plus")}新しい役職を追加</h3>
    <label>役職名 <span class="req">必須</span></label><input id="nrName" placeholder="例：実行委員" maxlength="40">
    <label>まとまり</label><select id="nrParent"><option value="">（まとまりに入れない）</option>${ROLES.filter(r => r.active && !r.parentId).map(r => `<option value="${r.id}">${esc(r.name)}の中</option>`).join("")}</select>
    <p class="field-note">例：「ビジホス」の中に「グリーター」。まとまりを対象に選ぶと、中の役職の人がまとめて対象になります。</p>
    <label>登録する人</label><input id="nrBy" placeholder="お名前" value="${esc(by)}">
    <p class="field-note">だれがこの役職を足したかの記録です。Notionの役職DBの「登録した人」に残ります。空でも追加でき、アンケートの対象者や回答には関係しません。</p>
    <p class="muted">同じ名前の役職がすでにあるときは、追加せずにお知らせします。「使わない」にしている役職と同じ名前なら、その役職を「使う」に戻します。使い終わった役職は、上の歯車 →「役職の管理」で「使わない」にできます。</p>
    ${activeRoles().length ? `<p class="muted">いまある役職：${activeRoles().map(r => esc(r.name)).join("、")}</p>` : ""}
    <button class="btn" onclick="doAddRole('${from}')">追加する</button> <button class="btn gray" onclick="${from === "manage" ? "roleManager()" : "closeModal()"}">キャンセル</button>`);
  setTimeout(() => { const el = document.getElementById("nrName"); if(el) el.focus(); }, 50);
}
async function doAddRole(from){
  const name = document.getElementById("nrName").value.trim(), by = document.getElementById("nrBy").value.trim();
  if(!name){ toast("役職名を入れてください"); return; }
  const pv = (document.getElementById("nrParent") || {}).value || "";
  modal(`<div class="loading">追加しています…</div>`);
  try {
    const r = await api("apiAddRole", name, by, pv);
    ROLES = r.roles; store.set(ROLES_KEY, ROLES);
    render();
    if(from === "role"){
      const el = document.getElementById("role");
      if(el){ el.value = r.role.id; el.dataset.prev = r.role.id; checkReady(); }
    }
    toast(r.revived ? `「${r.role.name}」を「使う」に戻しました` : `「${r.role.name}」を追加しました`);
    if(from === "manage") roleManager(); else closeModal();
  } catch(e){
    if(e.netLost){
      let found = null;
      const ok = await netVerify(async () => {
        const roles = await api("apiRoles");
        found = roles.find(x => x.active && normName(x.name) === normName(name));
        if(found){ ROLES = roles; store.set(ROLES_KEY, ROLES); }
        return !!found;
      }, "追加");
      if(ok){
        render();
        if(from === "role"){ const el = document.getElementById("role"); if(el){ el.value = found.id; el.dataset.prev = found.id; checkReady(); } }
        toast(`通信が切れましたが、「${found.name}」は追加できていました`);
        if(from === "manage") roleManager(); else closeModal();
        return;
      }
      modal(`${netNotFoundHtml("追加")}<button class="btn gray" onclick="addRoleModal('${from}')">戻る</button>`);
      return;
    }
    modal(`<p>追加できませんでした：${esc(errMsg(e))}</p><button class="btn gray" onclick="addRoleModal('${from}')">戻る</button>`);
  }
}
/** 役職の管理画面：使う／使わない、名前の変更、並び順 */
function roleManager(){
  const kidsOf = id => ROLES.filter(x => x.parentId === id).length;
  const rows = roleFlat(ROLES).map(r => { const i = ROLES.indexOf(r); const kid = r.parentId && ROLES.some(p => p.id === r.parentId); return `<div class="rm-row${r.active ? "" : " off"}${kid ? " rm-kid" : ""}${kidsOf(r.id) ? " rm-grp" : ""}">
      <div class="rm-move"><button class="mini gray" title="上へ" ${i === 0 ? "disabled" : ""} onclick="moveRole('${r.id}',-1)">${ic("up")}</button><button class="mini gray" title="下へ" ${i === ROLES.length - 1 ? "disabled" : ""} onclick="moveRole('${r.id}',1)">${ic("down")}</button></div>
      <div class="rm-name">${kid ? '<span class="rm-l">└</span>' : ""}${esc(r.name)}${kidsOf(r.id) ? `<span class="rm-g">まとまり・${kidsOf(r.id)}</span>` : ""}${r.active ? "" : '<span class="rm-off">使わない</span>'}</div>
      <div class="rm-acts"><button class="mini gray" onclick="renameRoleModal('${r.id}')">${ic("pencil")}名前を変える</button>${kid ? `<button class="mini gray" onclick="parentRoleModal('${r.id}')">${ic("users")}まとまり</button>` : `<button class="mini gray" onclick="kidsRoleModal('${r.id}')">${ic("users")}中の役職を選ぶ</button>`}<button class="mini${r.active ? " gray" : ""}" onclick="setRoleActive('${r.id}', ${!r.active})">${r.active ? "使わないにする" : "使うに戻す"}</button><button class="mini gray danger" onclick="deleteRoleModal('${r.id}')">${ic("trash")}削除</button></div>
    </div>`; }).join("");
  modal(`<h3 style="margin-top:0">${ic("users")}役職の管理</h3>
    <p class="muted">「まとまり」で、役職を別の役職の中に入れられます（例：「ビジホス」の中に「グリーター」）。アンケートの対象にまとまりを選ぶと、中の役職の人がまとめて対象になります。「使わない」にした役職は、作成欄と「表示する役職」に出なくなります。過去のアンケートには役職名が残り、「使うに戻す」でいつでも戻せます。上下の矢印で、プルダウンに並ぶ順番を変えられます。</p>
    <div class="rm-list">${rows || '<div class="empty">役職はまだありません</div>'}</div>
    <button class="btn" onclick="addRoleModal('manage')">${ic("plus")}新しい役職を追加</button> <button class="btn gray" onclick="closeModal()">閉じる</button>`);
}
async function roleAction(fn, args, msg){
  modal(`<div class="loading">保存しています…</div>`);
  try {
    ROLES = await api.apply(null, [fn].concat(args)); store.set(ROLES_KEY, ROLES);
    if(tab !== "all" && tab !== "none" && !activeRoles().some(r => r.id === tab)) setTab("all", true);
    render(); roleManager(); if(msg) toast(msg);
    if(RA_OPEN && SH[1] && SH[1].ov && SH[1].ov.isConnected && String(SH[1].title).includes("役職の担当")) roleAssignRender(); // 役職の担当の画面から開いたときは、下の画面も新しくする
  } catch(e){
    modal(`<p>保存できませんでした：${esc(errMsg(e))}</p><button class="btn gray" onclick="roleManager()">戻る</button>`);
  }
}
function setRoleActive(id, on){
  const r = ROLES.find(x => x.id === id) || {};
  roleAction("apiUpdateRole", [id, { active: on }], on ? `「${r.name}」を使うに戻しました` : `「${r.name}」を使わないにしました`);
}
function moveRole(id, dir){ roleAction("apiMoveRole", [id, dir]); }
/**
 * 役職をすっかり削除する。アンケートで使った役職は消せないので、「使わない」をすすめる（過去のアンケートに名前を残すため）。
 * 【理由】作り間違えた役職や、試しに作った役職を一覧から消せるようにする（ひろみんの希望）。
 */
function deleteRoleModal(id){
  const r = ROLES.find(x => x.id === id) || {};
  const used = DATA.filter(s => s.roleId === id || (s.targetRoleIds || []).includes(id)).length;
  const kids = ROLES.filter(x => x.parentId === id);
  if(used) return modal(`<h3 style="margin-top:0">${ic("trash")}「${esc(r.name)}」は削除できません</h3>
    <p>${used}件のアンケートで使っています。過去のアンケートに役職名を残すため、削除の代わりに「使わないにする」にしてください。作成欄やプルダウンには出なくなります。</p>
    <button class="btn" onclick="roleAction('apiUpdateRole', ['${id}', { active: false }], '「${esc(r.name).replace(/'/g, "")}」を使わないにしました')">使わないにする</button> <button class="btn gray" onclick="roleManager()">戻る</button>`);
  modal(`<h3 style="margin-top:0">${ic("trash")}「${esc(r.name)}」を削除しますか</h3>
    <p>役職の一覧から消えます。この役職の担当（全部の期）も一緒に消えます。${kids.length ? `中にある役職（${kids.map(k => esc(k.name)).join("・")}）は、まとまりの外に出ます。` : ""}</p>
    <p class="muted">Notionの役職DBでは、1分ほどでゴミ箱に移ります（30日以内なら、Notionのゴミ箱から戻せます）。</p>
    <button class="btn danger" onclick="roleAction('apiDeleteRole', ['${id}'], '「${esc(r.name).replace(/'/g, "")}」を削除しました')">削除する</button> <button class="btn gray" onclick="roleManager()">やめる</button>`);
}
/** まとまりの中に入れる役職を、チェックでまとめて選ぶ */
function kidsRoleModal(id){
  const r = ROLES.find(x => x.id === id) || {};
  const cand = roleFlat(ROLES.filter(x => x.id !== id && x.active && !ROLES.some(c => c.parentId === x.id)));
  modal(`<h3 style="margin-top:0">${ic("users")}「${esc(r.name)}」の中の役職</h3>
    <p class="muted">中に入れる役職にチェックを付けて「保存する」を押してください。チェックを外した役職は、まとまりの外に出ます。ほかのまとまりに入っている役職を選ぶと、こちらに移ります。</p>
    <div class="ra-pick">${cand.map(x => { const other = x.parentId && x.parentId !== id ? roleName(x.parentId) : "";
      return `<label class="ra-opt"><input type="checkbox" value="${x.id}" ${x.parentId === id ? "checked" : ""}><span>${esc(x.name)}${other ? `<small class="muted">（いま：${esc(other)}）</small>` : ""}</span></label>`; }).join("") || '<div class="empty">入れられる役職がありません。先に「新しい役職を追加」で作ってください。</div>'}</div>
    <p class="ra-gap"></p>
    <button class="btn" onclick="roleAction('apiSetRoleKids', ['${id}', [...document.querySelectorAll('.ra-pick input:checked')].map(x => x.value)], '「${esc(r.name).replace(/'/g, "")}」の中の役職を選び直しました')">保存する</button> <button class="btn gray" onclick="roleManager()">戻る</button>`);
}
/** まとまり（どの役職の中に入れるか）を選ぶ */
function parentRoleModal(id){
  const r = ROLES.find(x => x.id === id) || {};
  const opts = ROLES.filter(x => x.id !== id && x.active && !x.parentId);
  modal(`<h3 style="margin-top:0">${ic("users")}「${esc(r.name)}」のまとまり</h3>
    <label>どのまとまりの中に入れますか</label>
    <select id="prSel"><option value="">（まとまりに入れない）</option>${opts.map(x => `<option value="${x.id}" ${x.id === r.parentId ? "selected" : ""}>${esc(x.name)}の中</option>`).join("")}</select>
    <p class="muted">例：「ビジホス」の中に「グリーター」。まとまりは1段だけです（まとまりの中の役職を、さらにまとまりにはできません）。まとまりにする役職がないときは、先に「新しい役職を追加」で作ってください。</p>
    <button class="btn" onclick="roleAction('apiUpdateRole', ['${id}', { parentId: document.getElementById('prSel').value }], 'まとまりを変えました')">保存する</button> <button class="btn gray" onclick="roleManager()">戻る</button>`);
}
function renameRoleModal(id){
  const r = ROLES.find(x => x.id === id) || {};
  modal(`<h3 style="margin-top:0">${ic("pencil")}役職の名前を変える</h3>
    <label>新しい名前</label><input id="rnName" value="${esc(r.name || "")}" maxlength="40">
    <p class="muted">名前を変えると、この役職が付いた過去のアンケートの表示も、新しい名前に変わります。</p>
    <button class="btn" onclick="doRenameRole('${id}')">変更する</button> <button class="btn gray" onclick="roleManager()">戻る</button>`);
}
function doRenameRole(id){
  const name = document.getElementById("rnName").value.trim();
  if(!name){ toast("名前を入れてください"); return; }
  roleAction("apiUpdateRole", [id, { name: name }], `名前を「${name}」に変えました`);
}
function kiSelect(id, selected){
  const sel = Number(selected) || CUR_KI;
  const opts = [CUR_KI - 1, CUR_KI, CUR_KI + 1];
  if(opts.indexOf(sel) < 0) opts.push(sel);
  return `<select id="${id}">` + opts.sort((a, b) => a - b).map(k =>
    `<option value="${k}" ${k === sel ? "selected" : ""}>${k}期${k === CUR_KI ? "（今期）" : k === CUR_KI + 1 ? "（次の期）" : k === CUR_KI - 1 ? "（前の期）" : ""}</option>`).join("") + `</select>`;
}
function kiBarHtml(){
  const kis = {};
  DATA.forEach(s => { kis[kiOf(s)] = true; });
  kis[CUR_KI] = true;
  const list = Object.keys(kis).map(Number).sort((a, b) => b - a);
  return `<div class="kibar"><label class="kilb" style="margin:0">表示する期</label>
    <select onchange="setKiView(this.value)">
      ${list.map(k => `<option value="${k}" ${kiView === k ? "selected" : ""}>${k}期${k === CUR_KI ? "（今期）" : ""}</option>`).join("")}
      <option value="all" ${kiView === "all" ? "selected" : ""}>すべての期</option>
    </select><span class="now">今期は${CUR_KI}期です</span>${tabsHtml()}<button class="btn gray sm setbtn" onclick="openSettingsMenu(event)" title="設定">${ic("gear")}<span class="wide">設定</span>${ic("down")}</button></div>`;
}
function tabsHtml(){
  if(!ROLES.length) return "";
  const cnt = f => DATA.filter(s => inKi(s) && !isClosed(s) && f(s)).length;
  // 役職はプルダウンで選ぶ（かっこの中は受付中・公開待ちの件数）
  const o = (t, label, n) => `<option value="${t}" ${tab === t ? "selected" : ""}>${esc(label)}（${n}）</option>`;
  let h = `<label class="rolelb">表示する役職</label><select class="rolesel" onchange="setTab(this.value)">` + o("all", "すべての役職", cnt(() => true));
  activeRoles().forEach(r => { h += o(r.id, r.name, cnt(s => s.roleId === r.id)); });
  const none = cnt(s => !s.roleId || !roleName(s.roleId));
  if(none || tab === "none") h += o("none", "役職が未設定", none);
  return h + `</select>`;
}
function renderList(){
  const list = shown();
  const closedN = list.filter(isClosed).length;
  const cur = DATA.filter(s => inTab(s) && kiOf(s) === CUR_KI);
  const curOpen = DATA.filter(s => inTab(s) && s.status === "受付中");
  const curClosedN = cur.filter(isClosed).length;
  const notAll = curOpen.filter(s => !s.optional && s.total > 0 && s.answered < s.total).length;
  const o = (v, t, c) => `<option value="${v}" ${c === v ? "selected" : ""}>${t}</option>`;
  const tabName = tab === "all" ? "" : tab === "none" ? "役職が未設定の" : roleName(tab) + "の";
  const kiName = kiView === "all" ? "すべての期" : kiView + "期";
  const pc = isPC();
  const openN = list.filter(s => !isClosed(s)).length;
  const secName = { dash: "回答状況", open: "受付中・公開待ち", closed: "締め切り済み" }[sec];
  const isOn = k => pc ? (k === sec || (sec === "dash" && k === "open")) : true; // PCは選んだ画面だけ出す（回答状況には受付中の一覧も出す）
  const side = pc ? `<aside class="adm-side">
      <button class="btn side-new" onclick="openCreate()">${ic("plus")}新しいアンケートを作る</button>
      <nav class="side-nav">
        ${[["dash", "chart", "回答状況", ""], ["open", "inbox", "受付中・公開待ち", openN], ["closed", "lock", "締め切り済み", closedN]].map(x =>
          `<button class="side-item${sec === x[0] ? " on" : ""}" onclick="setSec('${x[0]}')">${ic(x[1])}<span>${x[2]}</span>${x[3] !== "" ? `<small>${x[3]}</small>` : ""}</button>`).join("")}
      </nav>
      <div class="side-filters">${sideFiltersHtml()}</div>
    </aside>` : "";
  document.getElementById("app").innerHTML = `${pc ? `<div class="adm-wrap">${side}<div class="adm-main">` : ""}<div class="hello">${pc ? esc(secName) : esc(SP.adminTitle)}<small>対象者は公開した時点で「在籍中」のメンバーに固定されます。${updating ? '　<span class="muted">最新の情報を確認中…</span>' : ""}</small></div>
    ${pc ? "" : kiBarHtml()}
    ${pc ? "" : `<div class="panel fold"><details ${showCreate ? "open" : ""} ontoggle="showCreate=this.open;store.set(CREATE_KEY,this.open)"><summary><span class="sl">${ic("plus")}新しいアンケートを作る</span></summary><div class="in">
${createFormHtml(true)}</div></details></div>`}
    ${isOn("dash") ? `<div class="panel fold dashfold"><details ${showDash || pc ? "open" : ""} ontoggle="showDash=this.open;store.set(DASH_KEY,this.open)"><summary><span class="sl">${ic("chart")}メンバー回答状況${tab === "all" ? "" : `<span class="cnt">（${tab === "none" ? "役職が未設定" : esc(roleName(tab))}）</span>`}</span></summary><div class="in">
      <div class="dash" style="margin-bottom:0">
        <div class="tile tap" role="button" tabindex="0" onclick="openTileList('open')" onkeydown="if(event.key==='Enter')openTileList('open')"><div class="lb">${ic("inbox")}受付中<span class="tile-go">一覧を見る${ic("forward")}</span></div><div class="num">${curOpen.length}<small>件</small></div><div class="sub">今期（${CUR_KI}期）の締め切り済み ${curClosedN}件</div></div>
        <div class="tile tap" role="button" tabindex="0" onclick="openTileList('notall')" onkeydown="if(event.key==='Enter')openTileList('notall')"><div class="lb">${ic("clock")}未回答者あり<span class="tile-go">一覧を見る${ic("forward")}</span></div><div class="num">${notAll}<small>件</small></div><div class="sub">受付中 ${curOpen.length}件のうち</div></div>
      </div>
      <div class="dash-meter">${openMeterHtml()}</div>
    </div></details></div>` : ""}
    ${isOn("open") ? `<div class="panel fold"><details ${showOpenList || pc ? "open" : ""} ontoggle="showOpenList=this.open;store.set(OPENLIST_KEY,this.open)"><summary><span class="sl">${ic("inbox")}受付中・公開待ちのアンケート<span class="cnt">（${kiName}・${list.filter(s => !isClosed(s)).length}件）</span></span></summary><div class="in">
${toolHtml("open")}
      <div id="list_open">${listHtml("open")}</div></div></details></div>` : ""}
    ${isOn("closed") ? `<div class="panel past"><details ${showClosed || pc ? "open" : ""} ontoggle="showClosed=this.open"><summary><span>${ic("lock")}締め切り済みのアンケート<span class="cnt">（${kiName}・${closedN}件）</span></span></summary>
      <div class="in">${toolHtml("closed")}<div id="list_closed">${listHtml("closed")}</div></div></details></div>` : ""}
${pc ? "</div></div>" : ""}`;
  document.body.classList.toggle("pc-layout", pc);
  const hd = document.querySelector("header"); if(hd) document.documentElement.style.setProperty("--hdr-h", hd.offsetHeight + "px");
}
function listRows(kind){
  let rows = shown().filter(s => kind === "open" ? !isClosed(s) : isClosed(s));
  const f = L[kind], kw = f.kw.trim();
  if(kw) rows = rows.filter(s => s.title.includes(kw));
  if(f.rt) rows = rows.filter(s => { const r = rate(s); return f.rt === "lo" ? r < 50 : f.rt === "mid" ? (r >= 50 && r < 80) : r >= 80; });
  if(kind === "open" && f.dl) rows = rows.filter(s => { const n = daysLeft(s.deadline); return n >= 0 && n <= Number(f.dl); });
  const by = {
    created: (a, b) => createdOf(a).localeCompare(createdOf(b)) || a.title.localeCompare(b.title, "ja", { numeric: true }),
    deadline: (a, b) => String(a.deadline).localeCompare(String(b.deadline)) || a.title.localeCompare(b.title, "ja", { numeric: true }),
    title: (a, b) => a.title.localeCompare(b.title, "ja", { numeric: true }),
    rate: (a, b) => rate(a) - rate(b) || a.answered - b.answered,
  };
  rows.sort(by[L[kind].sort] || by.deadline);
  if(L[kind].dir === "desc") rows.reverse();
  return rows;
}
/** 回答の単位のタグの中身：人ごと＝人のアイコン、班ごと＝複数人のアイコン */
const unitLabel = u => u === "班ごと" ? ic("users") + "班ごと" : ic("user") + "人ごと";
function tagHtml(s){
  return { "受付中": '<span class="tag open">受付中</span>', "公開待ち": '<span class="tag wait">公開待ち</span>', "生成中": '<span class="tag gen">作成中…</span>',
    "エラー": '<span class="tag err">エラー</span>', "締め切り": '<span class="tag closed">締め切り</span>' }[s.status] || esc(s.status);
}
/** 各行のボタン。よく使うボタンを1つだけ出し、ほかは「その他 ▾」のメニューにまとめる */
/** カードの右上のメニューボタン（≡）。押すと「その他」の中身を出す */
function actsHtml(s){
  return `<button type="button" class="cardmenu" aria-label="メニュー" title="メニュー" onclick="openActMenu(event,'${s.id}')">${ic("menu")}</button>`;
}
/** カードを押したら回答一覧を開く（中のボタンを押したときは、そのボタンの動きだけ） */
function cardOpen(ev, id){
  if(ev.target.closest("button, a, input, select, label")) return;
  TILE_BACK = ev.target.closest(".tile-pop") ? TILE_KIND : null; // 一覧のポップアップから開いたら、閉じたときにその一覧へ戻る
  const s = find(id); if(!s) return;
  if(s.status === "生成中"){ toast("フォームを作成中です。少し待ってから上の帯を押してください"); return; }
  if(s.status === "エラー"){ toast("作成に失敗したアンケートです。メニューから削除して作り直してください"); return; }
  openDetail(id);
}
/** 「その他」メニューの中身（状態ごと） */
function actMenuItems(s){
  const it = (fn, label, cls) => ({ fn: fn, label: label, cls: cls || "" });
  const items = [];
  if(s.status === "生成中" || s.status === "エラー") return [it("removeSurvey", ic("trash") + "削除", "danger")];
  if(s.status === "公開待ち") items.push(it("publishNow", ic("send") + "今すぐ公開"));
  if(s.status === "受付中" && !s.optional) items.push(it("copyRemind", ic("bell") + "リマインド文"));
  if((s.status === "受付中" || s.status === "公開待ち") && s.formUrl) items.push(it("formLinkModal", ic("link") + "フォームのURLをコピー"));
  if(s.status === "締め切り") items.push(it("reopen", ic("undo") + "受付を再開"));
  if(s.status === "受付中") items.push(it("unpublish", ic("undo") + "公開待ちに戻す"));
  items.push(it("editSurvey", ic("pencil") + "編集"));
  items.push(it("toggleSecret", s.secret ? ic("unlock") + "回答を表示に戻す" : ic("lock") + "回答を非表示にする"));
  if(s.status !== "締め切り" && s.editUrl) items.push(it("editQuestions", ic("file") + "質問を編集"));
  if(s.status !== "締め切り" && s.editUrl) items.push(it("addEditorModal", ic("pencil") + "質問を編集できる人を足す"));
  if((s.status === "受付中" || s.status === "公開待ち") && s.editUrl) items.push(it("restoreKeyQ", ic("undo") + "消してはいけない設問を戻す"));
  items.push(it("duplicate", ic("copy") + "複製"));
  items.push("hr");
  items.push(it("removeSurvey", ic("trash") + "削除", "danger"));
  return items;
}
/** 「その他 ▾」を押したとき、ボタンの下にメニューを開く（もう一度押すと閉じる） */
function openActMenu(ev, id){
  ev.stopPropagation();
  const cur = document.getElementById("actMenu");
  const same = cur && cur.dataset.id === id;
  closeActMenu();
  if(same) return;
  const s = find(id);
  if(!s) return;
  const m = document.createElement("div");
  m.id = "actMenu"; m.className = "actmenu"; m.dataset.id = id;
  m.innerHTML = actMenuItems(s).map(x => x === "hr" ? "<hr>"
    : `<button class="${x.cls}" onclick="closeActMenu();${x.fn}('${id}')">${x.label}</button>`).join("");
  m.addEventListener("click", e => e.stopPropagation());
  document.body.appendChild(m);
  const r = ev.currentTarget.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  let left = Math.min(r.right - w, window.innerWidth - w - 8); if(left < 8) left = 8;
  let top = r.bottom + 4; if(top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 4);
  m.style.left = left + "px"; m.style.top = top + "px";
}
/** 画面上の「設定」メニュー：役職の管理・Notionから読み直す・回答用URLのコピー・使い方ガイド */
function openSettingsMenu(ev){
  ev.stopPropagation();
  const cur = document.getElementById("actMenu");
  const same = cur && cur.dataset.id === "__settings";
  closeActMenu();
  if(same) return;
  const m = document.createElement("div");
  m.id = "actMenu"; m.className = "actmenu setmenu"; m.dataset.id = "__settings";
  const item = (fn, icon, label, note) => `<button onclick="closeActMenu();${fn}()">${ic(icon)}${label}${note ? `<small>${note}</small>` : ""}</button>`;
  m.innerHTML = !pass() ? item("copyAnswerUrl", "link", "回答する人の画面のURLをコピー", "メッセンジャーに流すURL")
      + (SP.guideUrl ? item("openGuide", "book", "使い方ガイドを開く", "") : "")
      + `<p class="muted" style="margin:6px 14px 8px;font-size:12px">ほかの設定は、合言葉を入れて入ったあとに使えます</p>`
    : item("roleManager", "list", "役職の管理", "追加・名前の変更・使う／使わない・並び順")
    + item("roleAssign", "users", "役職の担当の管理", "期ごとに、だれがどの役職かを見る・次の期に写す")
    + item("hanImport", "users", "班わけの管理", "区分ごとの班わけの一覧・作る・直す・CSV・削除")
    + item("passwordModal", "lock", "合言葉の管理", "作る人の画面に入るときの合言葉を変える")
    + item("openSetup", "gear", "Notionとのつなぎ（初期設定）", "メンバーDBの項目を選び直す・連携キーを変える")
    + "<hr>"
    + item("copyAnswerUrl", "link", "回答する人の画面のURLをコピー", "メッセンジャーに流すURL")
    + item("reloadMaster", "refresh", "メンバー・班・役職をNotionから読み直す", "Notionで入会・退会・班替えをしたあとに（ふだんは1日1回、自動）")
    + (SP.guideUrl ? item("openGuide", "book", "使い方ガイドを開く", "") : "")
    + (SP.demo ? "<hr>" + item("demoResetModal", "refresh", "デモを最初の状態に戻す", "アンケートを全部消して、見せる用の4件を作り直す") : "");
  m.addEventListener("click", e => e.stopPropagation());
  document.body.appendChild(m);
  const r = ev.currentTarget.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  let left = Math.min(r.right - w, window.innerWidth - w - 8); if(left < 8) left = 8;
  let top = r.bottom + 4; if(top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 4);
  m.style.left = left + "px"; m.style.top = top + "px";
}
/** 合言葉の管理：いまの合言葉を確かめてから、新しい合言葉に変える（Notionの設定ページの行を書き換える） */
function passwordModal(){
  modal(`<h3>${ic("lock")}合言葉の管理</h3>
    <p class="muted" style="margin-top:0">作る人の画面に入るときの合言葉を変えます。変えたら、作る人みんなに新しい合言葉を伝えてください。</p>
    <label>いまの合言葉</label><input id="pwCur" type="password" autocomplete="current-password">
    <label>新しい合言葉 <span class="req">4文字以上</span></label><input id="pwNew" type="text" autocomplete="off">
    <label>新しい合言葉（確認のため、もう一度）</label><input id="pwNew2" type="text" autocomplete="off">
    <p id="pwErr" class="su-err"></p>
    <button class="btn" id="pwBtn" onclick="doChangePassword()">変える</button> <button class="btn gray" onclick="closeModal()">やめる</button>`);
}
async function doChangePassword(){
  const v = id => document.getElementById(id).value.trim();
  const cur = v("pwCur"), nx = v("pwNew"), nx2 = v("pwNew2"), err = document.getElementById("pwErr");
  err.textContent = "";
  if(!cur){ err.textContent = "いまの合言葉を入れてください"; return; }
  if(nx.length < 4){ err.textContent = "新しい合言葉は4文字以上にしてください"; return; }
  if(nx !== nx2){ err.textContent = "新しい合言葉が、確認の欄と合っていません"; return; }
  btnBusy(document.getElementById("pwBtn"), "変えています…");
  try {
    await call("apiChangePassword", cur, nx);
    sessionStorage.setItem(PASS_KEY, nx);
    closeModal();
    toast("合言葉を変えました。作る人みんなに伝えてください");
  } catch(e){
    err.textContent = errMsg(e);
    const b = document.getElementById("pwBtn"); if(b){ b.disabled = false; b.classList.remove("busy"); b.textContent = "変える"; }
  }
}
/** 回答する人の画面（この画面と同じ場所の index）のURL */
const answerUrl = () => new URL(SP.answerPath, location.href).href;
function copyAnswerUrl(){
  const v = answerUrl();
  const show = () => modal(`<h3 style="margin-top:0">${ic("link")}回答する人の画面のURL</h3>
    <p class="muted">メッセンジャーには、このURLを流してください。</p>
    <input id="ansUrl" value="${esc(v)}" readonly onclick="this.select()">
    <button class="btn" onclick="document.getElementById('ansUrl').select();document.execCommand('copy');toast('コピーしました')">コピーする</button> <button class="btn gray" onclick="closeModal()">閉じる</button>`);
  if(navigator.clipboard) navigator.clipboard.writeText(v).then(() => toast("回答する人の画面のURLをコピーしました")).catch(show); else show();
}
function openGuide(){ window.open(SP.guideUrl, "_blank", "noopener"); }
function closeActMenu(){ const m = document.getElementById("actMenu"); if(m) m.remove(); }
document.addEventListener("click", closeActMenu);
document.addEventListener("keydown", e => { if(e.key === "Escape") closeActMenu(); });
window.addEventListener("scroll", closeActMenu, true);
window.addEventListener("resize", closeActMenu);
/** 質問を編集（フォームの編集画面を小さいウィンドウで開く） */
function openSheet(id){ const s = find(id); if(s && s.sheetUrl) window.open(s.sheetUrl, "_blank", "noopener"); }
function editQuestions(id){ const s = find(id); if(s && s.editUrl) openFormWin(s.editUrl); }
/** カードの2行目（回答率の右）に出す「スプレッドシート」ボタン。
 *  メニューの中ではなく外に出す（ひろみんの指定）。右上の≡の横に置くとタイトルに重なるので、2行目に置く */
function sheetMini(s){
  // 文字は出さず、表のアイコンだけにする（ひろみんの指定）。押すと何が開くかは、マウスを乗せると出る説明で分かるようにする
  return s.sheetUrl ? `<a class="mini gray sheetbtn" href="${esc(s.sheetUrl)}" target="_blank" rel="noopener" title="回答のスプレッドシートを開く" aria-label="回答のスプレッドシートを開く">${ic("sheet")}</a>` : "";
}
function rowHtml(s){
  const kiTag = kiView === "all" || kiOf(s) !== CUR_KI ? `<span class="ki">${kiOf(s)}期</span>` : "";
  return `<div class="li c adm ${isClosed(s) ? "closed" : ""}" role="button" tabindex="0" onclick="cardOpen(event,'${s.id}')" onkeydown="if(event.key==='Enter')cardOpen(event,'${s.id}')">
      <div class="tg">${tagHtml(s)}</div>
      <div class="t">${esc(s.title)}<small>${kiTag}${tab === "all" && roleName(s.roleId) ? `<span class="role">${esc(roleName(s.roleId))}</span>` : ""}<span class="unit">${unitLabel(s.unit)}</span>${s.allowGuest ? '<span class="guest">リスト外も受付</span>' : ""}${s.secret ? `<span class="secret">${ic("lock")}回答非表示</span>` : ""}${s.optional ? '<span class="opt">回答は任意</span>' : ""}${targetLabel(s) ? `<span class="tgtr">${ic("users")}対象：${esc(targetLabel(s))}</span>` : ""}${s.status === "公開待ち" && s.publishAt ? `<span class="meta">公開 ${fmt(s.publishAt)}</span>` : ""}${s.author ? `<span class="meta">作成 ${esc(s.author)}</span>` : ""}</small></div>
      <div class="prog">${s.status === "公開待ち" || s.status === "生成中" ? '<span class="muted">公開前</span>' : s.optional ? `<span class="opt-n">${ic("users")}回答 <b>${s.answered + (s.guest || 0)}</b>${s.unit === "班ごと" ? "班" : "名"}</span><small>任意のアンケート（回答率は出しません）</small>` : `<span class="bar"><span style="width:${rate(s)}%"></span></span><b>${rate(s)}%</b><small>${s.answered} / ${s.total}${s.unit === "班ごと" ? "班" : "名"}${s.guest ? `＋リスト外${s.guest}` : ""}</small>`}${sheetMini(s)}</div>
      <div class="dl">${fmtDl(s.deadline)}${s.status === "受付中" ? leftHtml(s.deadline) : ""}</div>
      <div class="acts">${actsHtml(s)}</div></div>`;
}
function listHtml(kind){
  const rows = listRows(kind), st = L[kind], all = shown().filter(s => kind === "open" ? !isClosed(s) : isClosed(s)).length;
  const o = (v, t, cur) => `<option value="${v}" ${cur === v ? "selected" : ""}>${t}</option>`;
  let h = `<p class="hit">該当 <b>${rows.length}</b> / ${all}件</p>`;
  if(!all) return `<div class="empty">${kind === "open" ? "受付中のアンケートはありません" : "締め切り済みのアンケートはまだありません"}</div>`;
  if(!rows.length) return h + `<div class="empty">条件に合うアンケートはありません</div>`;
  if(st.sort === "created"){
    const groups = [];
    rows.forEach(s => { const m = monthOf(s); const g = groups[groups.length - 1]; if(g && g.m === m) g.rows.push(s); else groups.push({ m: m, rows: [s] }); });
    return h + groups.map(g => `<div class="month">${esc(g.m)}<small>${g.rows.length}件</small></div><div class="list">${g.rows.map(rowHtml).join("")}</div>`).join("");
  }
  return h + `<div class="list">` + rows.map(rowHtml).join("") + `</div>`;
}
// ----- 検索・絞り込み・並び替え（一覧ごと。kind は "open" か "closed"） -----
const showFilt = { open: false, closed: false };
/** 検索ボックスと「絞り込み・並び替え」ボタン、開いたときの欄 */
function toolHtml(kind){
  return `<div class="tool">
        <div class="search">${ic("search")}<input placeholder="アンケート名で検索" value="${esc(L[kind].kw)}" oninput="L.${kind}.kw=this.value;updateList();updateTool('${kind}')"></div>
        <button id="filtBtn_${kind}" class="btn gray sm filtbtn${showFilt[kind] ? " on" : ""}" onclick="showFilt.${kind}=!showFilt.${kind};updateTool('${kind}')">${filtBtnLabel(kind)}</button>
      </div>
      <div id="filtBox_${kind}">${filtBoxHtml(kind)}</div>`;
}
/** 初期値から変えている条件の数（回答状況・締め切りまで・並び順） */
function filtCount(kind){
  const f = L[kind], d = L0()[kind];
  return (f.rt ? 1 : 0) + (f.dl ? 1 : 0) + (f.sort !== d.sort || f.dir !== d.dir ? 1 : 0);
}
function filtBtnLabel(kind){
  const n = filtCount(kind);
  return `${ic("sliders")}絞り込み<span class="wide">・並び替え</span>${n ? `<span class="fc">${n}</span>` : ""}${showFilt[kind] ? ic("up") : ic("down")}`;
}
function filtBoxHtml(kind){
  if(!showFilt[kind]) return "";
  const o = (v, t, cur) => `<option value="${v}" ${cur === v ? "selected" : ""}>${t}</option>`;
  const f = L[kind], ch = `updateList();updateTool('${kind}')`;
  return `<div class="filtbox">
    <label>回答状況<select onchange="L.${kind}.rt=this.value;${ch}">${o("", "すべて", f.rt)}${o("lo", "50%未満", f.rt)}${o("mid", "50〜79%", f.rt)}${o("hi", "80%以上", f.rt)}</select></label>
    ${kind === "open" ? `<label>締め切りまで<select onchange="L.open.dl=this.value;${ch}">${o("", "すべて", f.dl)}${o("7", "7日以内", f.dl)}${o("30", "30日以内", f.dl)}</select></label>` : ""}
    <label>並び順<select onchange="L.${kind}.sort=this.value;${ch}">${Object.keys(SORT_LABEL).map(k => o(k, SORT_LABEL[k], f.sort)).join("")}</select></label>
    <button class="btn gray sm" onclick="L.${kind}.dir=L.${kind}.dir==='asc'?'desc':'asc';${ch}">${f.dir === "asc" ? ic("arrowUp") + "昇順" : ic("arrowDown") + "降順"}</button>
    ${filtCount(kind) || f.kw ? `<a href="#" class="clr" onclick="L.${kind}=L0().${kind};render();return false;">× 条件をクリア</a>` : ""}
  </div>`;
}
/** ボタンの表示と、開いた欄だけを書き直す（検索欄は書き直さないので、入力中でも途切れない） */
function updateTool(kind){
  const btn = document.getElementById("filtBtn_" + kind), box = document.getElementById("filtBox_" + kind);
  if(btn){ btn.innerHTML = filtBtnLabel(kind); btn.classList.toggle("on", showFilt[kind]); }
  if(box) box.innerHTML = filtBoxHtml(kind);
}
function updateList(){
  document.getElementById("list_open").innerHTML = listHtml("open");
  document.getElementById("list_closed").innerHTML = listHtml("closed");
}
const find = id => DATA.find(s => s.id === id);

// ----- 同時に受付中にできる数（GASの 公開と締め切り.js の OPEN_LIMIT と同じ値） -----
// 【理由】GASのトリガーは20個まで。受付中のアンケート1件につき1つ、定期チェックとNotionへの書き写しで2つ使うので、受付中は18件まで。
//  上限を超えて公開すると回答を取りこぼすおそれがあるので、あと何件公開できるかを見せ、上限では公開・再開を止める。
const OPEN_LIMIT = 18;
const openAll = () => DATA.filter(s => s.status === "受付中").length;
const openFull = () => openAll() >= OPEN_LIMIT;
function openMeterHtml(){
  const n = openAll(), left = Math.max(0, OPEN_LIMIT - n), pct = Math.min(100, n / OPEN_LIMIT * 100);
  const lv = left === 0 ? " full" : left <= 3 ? " warn" : "";
  const waiting = DATA.filter(s => s.status === "公開待ち").length;
  return `<div class="omtr${lv}" title="Googleの決まりで、同時に受付中にできるアンケートは${OPEN_LIMIT}件までです（期・役職に関係なく数えます）">
    <div class="omtr-h"><span>${ic("inbox")}残りの公開可能数</span><b>${left === 0 ? "上限に達しています" : `あと${left}件`}</b></div>
    <div class="omtr-bar"><span style="width:${pct}%"></span></div>
    <div class="omtr-s">受付中 ${n} / ${OPEN_LIMIT}件（すべての期・役職）${waiting ? `・公開待ち ${waiting}件` : ""}${left === 0 ? "<br>新しく公開・再開するには、受付中のアンケートを1件締め切ってください。予約公開のアンケートは、枠が空くと15分以内に公開されます" : ""}</div>
  </div>`;
}
function openFullModal(what){
  modal(`<h3 style="margin-top:0">${ic("inbox")}受付中のアンケートが上限です</h3>
    <p>同時に受付中にできるアンケートは${OPEN_LIMIT}件までです（いま${openAll()}件）。${esc(what)}には、受付中のアンケートを1件締め切ってください。</p>
    <p class="muted">Googleの決まりで、1つのアプリが同時に見張れるフォームの数に上限があるためです。上限を超えると回答を取りこぼすおそれがあるので、公開できないようにしています。</p>
    <button class="btn gray" onclick="closeModal()">閉じる</button>`);
}

// ----- 作成・公開・締め切り・再開・複製・削除 -----
async function createSurvey(){
  if(missingItems().length){ checkReady(); return; }
  const p = { title: document.getElementById("ttl").value.trim(), deadline: document.getElementById("dl").value,
    publishMode: (document.getElementById("pubMode") || {}).value || "manual",
    publishAt: (document.getElementById("pubMode") || {}).value === "at" ? document.getElementById("pub").value : "", unit: document.getElementById("unit").value,
    author: document.getElementById("author").value.trim(), roleId: document.getElementById("role").value,
    ki: Number(document.getElementById("kiSel").value) || CUR_KI, allowGuest: !!(document.getElementById("guest") || {}).checked,
    secret: !!(document.getElementById("secret") || {}).checked, optional: !!(document.getElementById("optional") || {}).checked,
    editorEmail: ((document.getElementById("editorEmail") || {}).value || "").trim(), series: seriesValue("series") };
  if(p.series === null){ toast("新しいまとめのシリーズ名を入れてください"); return; }
  if(p.deadline < todayStr()){ toast("締め切りは今日以降の日付にしてください"); return; }
  p.targetRoleIds = tgtValue("ct");
  if(p.targetRoleIds === null){ toast("対象の役職を1つ以上選んでください"); return; }
  if(p.publishMode !== "manual" && openFull() && (!p.publishAt || new Date(p.publishAt) <= new Date()) && !confirm(`受付中のアンケートが上限（${OPEN_LIMIT}件）のため、すぐには公開できません。\n「公開待ち」で作成して、受付中のアンケートを締め切ってから公開しますか？`)) return;
  localStorage.setItem(AUTHOR_KEY, p.author); localStorage.setItem(EDITOR_KEY, p.editorEmail);
  const btn = document.getElementById("createBtn"); btn.disabled = true;
  modal(`<h3 style="margin-top:0">作成中…</h3><div class="loading">Googleフォームを作成しています。30秒ほどお待ちください。</div>`);
  const beforeIds = new Set(DATA.map(s => s.id));
  try {
    let r;
    try { r = await api("apiCreate", p); }
    catch(e){
      if(!e.netLost) throw e;
      let s = null;
      const ok = await netVerify(async () => !!(s = await findNewSurvey(beforeIds, p.title)), "作成");
      if(ok && s.status === "エラー") throw new Error("Googleフォームの作成に失敗しました。一覧の「エラー」のアンケートを削除してから、もう一度お試しください。");
      if(!ok){ modal(`<h3 style="margin-top:0">作成できたか分かりません</h3>${netNotFoundHtml("作成")}<button class="btn gray" onclick="closeModal()">閉じる</button>`); checkReady(); return; }
      r = { status: s.status, editUrl: s.editUrl || "", full: s.status === "公開待ち" && openFull() };
    }
    doneModal("作成が完了しました", (r.status === "受付中" ? "受付を開始しました。" : p.publishMode === "manual" ? "「公開待ち」で作りました。フォームに質問を足し終わったら、一覧の「今すぐ公開」を押してください。" : r.full ? `受付中のアンケートが上限（${OPEN_LIMIT}件）のため「公開待ち」にしました。受付中のアンケートを締め切ってから「今すぐ公開」を押してください。` : "公開日時まで「公開待ち」になります。") + `（${p.ki}期のアンケートとして登録しました）` + editorsNote(r.editors), r.editUrl);
    ["ttl", "dl", "pub", "unit"].forEach(k => { const el = document.getElementById(k); if(el) el.value = ""; });
    const gc = document.getElementById("guest"); if(gc) gc.checked = false;
    const ks = document.getElementById("kiSel"); if(ks) ks.value = CUR_KI;
    if(isPC() && document.querySelector("#sheet1 #ttl")) sheetClose(1, false); // PCの作成のポップアップは閉じる
    load();
  } catch(e){
    modal(`<h3 style="margin-top:0">作成できませんでした</h3><p>${esc(errMsg(e))}</p><button class="btn gray" onclick="closeModal()">閉じる</button>`);
  }
  checkReady();
}
function doneModal(title, note, url){
  modal(`<h3 style="margin-top:0">${ic("check")}${esc(title)}</h3><p class="muted">${esc(note)}</p>
    ${url ? `<p style="margin-bottom:4px"><b>質問の追加はこちら</b></p>
    <div class="done-url"><a href="#" onclick="openFormWin('${url}');return false;">${esc(url)}</a></div>
    <button class="btn" onclick="openFormWin('${url}')">フォームの編集画面を開く</button> ` : ""}
    <button class="btn gray" onclick="closeModal()">閉じる</button>`);
}
let formWin = null, formTimer = null;
function openFormWin(url){
  // 画面の右半分に、上から下までいっぱいに出す（左半分にこの画面が見えたまま編集できるように）。
  // Googleフォームの編集画面はほかのページに埋め込めないため、右からスライドするパネルではなく別ウィンドウにしている
  const sx = screen.availLeft || 0, sy = screen.availTop || 0;
  const w = Math.round(screen.availWidth / 2), h = screen.availHeight;
  const left = sx + screen.availWidth - w, top = sy;
  formWin = window.open(url, "surveyFormEdit", `popup=yes,width=${w},height=${h},left=${left},top=${top}`);
  if(!formWin){ window.open(url, "_blank"); return; }
  try { formWin.moveTo(left, top); formWin.resizeTo(w, h); } catch(e){} // 前に開いたウィンドウが残っているときも右半分にそろえる
  formWin.focus();
  modal(`<h3 style="margin-top:0">${ic("file")}フォームを編集中</h3>
    <p>画面の右半分に開いたウィンドウで、質問を足してください。<b>終わったらそのウィンドウを閉じる</b>と、この画面に戻ります。</p>
    <p class="muted">Googleフォームは自動で保存されるので、保存ボタンはありません。</p>
    <button class="btn gray" onclick="formWin && formWin.focus()">編集ウィンドウを前に出す</button>
    <button class="btn" onclick="finishFormEdit()">編集を終える</button>`);
  clearInterval(formTimer);
  formTimer = setInterval(() => { if(!formWin || formWin.closed) finishFormEdit(); }, 800);
}
function finishFormEdit(){
  clearInterval(formTimer); formTimer = null;
  try { if(formWin && !formWin.closed) formWin.close(); } catch(e){}
  formWin = null;
  modal(`<h3 style="margin-top:0">${ic("check")}おつかれさまでした</h3><p>フォームの編集が終わりました。</p>
    <button class="btn" onclick="closeModal()">アンケート管理に戻る</button>`);
  view = null; load();
}
async function runAction(label, fn, args){
  modal(`<div class="loading">${label}${/戻$/.test(label) ? "しています" : "中"}…</div>`);
  try { await api.apply(null, [fn].concat(args)); closeModal(); if(DETAIL) sheetClose(1); toast(label + "しました"); view = null; load(); }
  catch(e){
    // 通信が切れたときは、一覧を読み直して、状態が変わっていれば済んだとみなす
    const id = args[0];
    const done = { apiPublishNow: s => s && s.status === "受付中", apiReopen: s => s && s.status === "受付中", apiClose: s => s && isClosed(s), apiDelete: s => !s, apiUnpublish: s => s && s.status === "公開待ち" }[fn];
    if(e.netLost && done){
      const ok = await netVerify(async () => { const list = await api("apiAdminList"); DATA = list; store.set(LIST_KEY, DATA); return done(list.find(s => s.id === id)); }, label);
      if(ok){ closeModal(); if(DETAIL) sheetClose(1); toast(`通信が切れましたが、${label}できていました`); view = null; load(); return; }
      modal(`${netNotFoundHtml(label)}<button class="btn gray" onclick="closeModal()">閉じる</button>`);
      return;
    }
    modal(`<p>${label}に失敗しました：${esc(errMsg(e))}</p><button class="btn gray" onclick="closeModal()">閉じる</button>`);
  }
}
function publishNow(id){
  const s = find(id);
  if(openFull()) return openFullModal("公開する");
  if(confirm(`「${s.title}」を今すぐ公開しますか？\n公開した時点の在籍メンバーが対象になります。`)) runAction("公開", "apiPublishNow", [id]);
}
/** 受付中を公開待ちに戻す（回答が0件のときだけ）。質問を作っている途中で公開してしまったとき用 */
function unpublish(id){
  const s = find(id);
  modal(`<h3 style="margin-top:0">${ic("undo")}公開待ちに戻す</h3><p>${esc(s.title)}</p>
    <p>受付を止めて「公開待ち」に戻します。回答する人の画面には出なくなります。</p>
    <p class="muted">戻せるのは、回答が1件も届いていないときだけです。戻すと公開日時は空になるので、質問を直し終わったら「今すぐ公開」を押すか、「編集」で公開日時を入れてください。</p>
    <button class="btn" onclick="runAction('公開待ちに戻', 'apiUnpublish', ['${id}'])">公開待ちに戻す</button> <button class="btn gray" onclick="closeModal()">キャンセル</button>`);
}
function closeSurvey(id){
  const s = find(id);
  if(confirm(`「${s.title}」を締め切りますか？\n締め切ると、回答も修正もできなくなります。`)) runAction("締め切り", "apiClose", [id]);
}
function reopen(id){
  const s = find(id);
  if(openFull()) return openFullModal("受付を再開する");
  const cur = /T/.test(s.deadline) ? s.deadline.slice(0, 16) : s.deadline + "T23:59";
  const def = new Date(cur) > new Date() ? cur : "";
  modal(`<h3 style="margin-top:0">受付を再開</h3><p>${esc(s.title)}</p>
    <label>新しい締め切り</label><input id="rd" type="datetime-local" value="${def}">
    <p class="muted">対象者は公開したときのままです。すでに答えた人の回答も残ります。</p>
    <button class="btn" onclick="const v=document.getElementById('rd').value;if(!v||new Date(v)<=new Date()){toast('今より後の日時を入れてください');return;}runAction('再開','apiReopen',['${id}',v])">再開する</button>
    <button class="btn gray" onclick="closeModal()">キャンセル</button>`);
}
function duplicate(id){
  const s = find(id);
  modal(`<h3 style="margin-top:0">アンケートを複製</h3><p class="muted">質問はそのまま引き継ぎます。回答は引き継ぎません。回答の単位（${esc(s.unit)}）も同じになります。完了の画面に、質問を編集するリンクが出ます。</p>
    <label>タイトル</label><input id="dt" value="${esc(s.title)}（コピー）">
    <label>役職</label>${roleSelect("dr", s.roleId || (tab !== "all" && tab !== "none" ? tab : ""))}
    <label>${ic("calendar")}期</label>${kiSelect("dk", CUR_KI)}
    <label>締め切り</label><input id="dd" type="date" min="${todayStr()}">
    ${pubModeSelect("dm", "onPubMode('dm','dpWrap')")}
    <div id="dpWrap" hidden><label>公開日時</label><input id="dp" type="datetime-local"></div>
    ${editorFieldHtml("de")}
    ${seriesSelect("dsr", s.series || "")}
    <button class="btn" onclick="doDuplicate('${id}')">複製する</button> <button class="btn gray" onclick="closeModal()">キャンセル</button>`);
}
async function doDuplicate(id){
  const p = { title: document.getElementById("dt").value.trim(), deadline: document.getElementById("dd").value,
    publishMode: document.getElementById("dm").value,
    publishAt: document.getElementById("dm").value === "at" ? document.getElementById("dp").value : "", author: localStorage.getItem(AUTHOR_KEY) || "", roleId: document.getElementById("dr").value,
    ki: Number(document.getElementById("dk").value) || CUR_KI, editorEmail: ((document.getElementById("de") || {}).value || "").trim(), series: seriesValue("dsr") };
  if(p.series === null){ toast("新しいまとめのシリーズ名を入れてください"); return; }
  localStorage.setItem(EDITOR_KEY, p.editorEmail);
  if(!p.title || !p.deadline){ toast("タイトルと締め切りを入れてください"); return; }
  if(p.publishMode === "at" && !p.publishAt){ toast("公開日時を入れてください"); return; }
  if(!p.editorEmail){ toast("質問を編集する人のGoogleアカウントを入れてください"); const el = document.getElementById("de"); if(el) el.focus(); return; }
  modal(`<h3 style="margin-top:0">複製中…</h3><div class="loading">Googleフォームを複製しています。30秒ほどお待ちください。</div>`);
  const beforeIds = new Set(DATA.map(s => s.id));
  try {
    let r;
    try { r = await api("apiDuplicate", id, p); }
    catch(e){
      if(!e.netLost) throw e;
      let s = null;
      const ok = await netVerify(async () => !!(s = await findNewSurvey(beforeIds, p.title)), "複製");
      if(ok && s.status === "エラー") throw new Error("Googleフォームの複製に失敗しました。一覧の「エラー」のアンケートを削除してから、もう一度お試しください。");
      if(!ok){ modal(`<h3 style="margin-top:0">複製できたか分かりません</h3>${netNotFoundHtml("複製")}<button class="btn gray" onclick="closeModal()">閉じる</button>`); return; }
      r = { editUrl: s.editUrl || "", full: s.status === "公開待ち" && openFull() };
    }
    doneModal("複製が完了しました", `${r.full ? `受付中のアンケートが上限（${OPEN_LIMIT}件）のため「公開待ち」にしました。` : ""}${p.publishMode === "manual" ? "「公開待ち」で作りました。質問を直し終わったら、一覧の「今すぐ公開」を押してください。" : ""}質問は元のアンケートから引き継いでいます。（${p.ki}期のアンケートとして登録しました）${editorsNote(r.editors)}`, r.editUrl);
    view = null; load();
  } catch(e){
    modal(`<h3 style="margin-top:0">複製できませんでした</h3><p>${esc(errMsg(e))}</p><button class="btn gray" onclick="closeModal()">閉じる</button>`);
  }
}
function removeSurvey(id){
  const s = find(id);
  const needType = s.answered > 0;
  modal(`<h3 style="margin-top:0">アンケートを削除</h3><p><b>${esc(s.title)}</b></p>
    <p style="font-size:14px">次のものをゴミ箱に移します。30日以内なら、Notionとドライブのゴミ箱から元に戻せます。</p>
    <ul style="font-size:14px;padding-left:20px;margin:0 0 12px">
      <li>Googleフォーム（届いた回答も一緒に移ります）</li><li>Notionのアンケート管理の行</li><li>Notionの回答の行</li></ul>
    ${needType ? `<p style="color:var(--red);font-size:14px">すでに${s.answered}件の回答があります。削除する場合は、下に「削除」と入れてください。</p><input id="delchk" placeholder="削除">` : ""}
    <button class="btn" onclick="doRemove('${id}', ${needType})">削除する</button> <button class="btn gray" onclick="closeModal()">キャンセル</button>`);
}
function doRemove(id, needType){
  if(needType && document.getElementById("delchk").value.trim() !== "削除"){ toast("「削除」と入れてください"); return; }
  runAction("削除", "apiDelete", [id]);
}

// ----- リマインド文 -----
/** ひな形にタイトル・締め切り・名前を入れる。人ごとは「〇〇さん」、班ごとは「A01班」 */
function remindText(title, deadline, names, unit){
  const who = names.map(n => {
    const v = String(n).split("｜").pop();
    if(unit === "班ごと") return /班$/.test(v) ? v : v + "班";
    return v + "さん";
  }).join("、");
  return String(REMIND || REMIND_DEFAULT)
    .split("{タイトル}").join(title)
    .split("{締め切り}").join(fmtDl(deadline))
    .split("{名前}").join(who);
}
/** リマインド文をポップアップで出す。その場で直してから、ボタンで全部コピーできる */
function remindModal(msg){
  modal(`<h3 style="margin-top:0">${ic("bell")}リマインド文</h3>
    <p class="muted">必要なら、ここで文章を直してからコピーしてください。</p>
    <textarea id="remindBox"></textarea>
    <div style="margin-top:12px"><button class="btn" onclick="copyRemindBox()">全部コピーする</button>
    <button class="btn gray" onclick="closeModal()">閉じる</button></div>`);
  const box = document.getElementById("remindBox");
  box.value = msg;
  box.focus();
}
/** ポップアップの文章を全部コピーする */
function copyRemindBox(){
  const box = document.getElementById("remindBox");
  if(!box) return;
  const v = box.value;
  const fallback = () => { box.select(); try { document.execCommand("copy"); toast("コピーしました"); } catch(e){ toast("コピーできませんでした。選んでコピーしてください"); } };
  if(navigator.clipboard) navigator.clipboard.writeText(v).then(() => toast("コピーしました")).catch(fallback);
  else fallback();
}
/** フォームのURLをポップアップで出す（リスト外の人や外部の人に送るとき用）。ボタンでコピーできる */
function formLinkModal(id){
  const s = find(id);
  if(!s || !s.formUrl){ toast("フォームのURLがまだありません"); return; }
  const notes = [];
  if(s.status === "公開待ち") notes.push(`<p class="need">まだ受付前です。${s.publishAt ? fmt(s.publishAt) + " の公開" : "公開"}までは、このURLを開いても回答できません。</p>`);
  notes.push(s.allowGuest
    ? `<p class="muted">名簿にない方は、お名前の欄で「リストにない方」を選んで、お名前を入力してから回答します。</p>`
    : `<p class="muted">このアンケートは「リスト外も受付」がオフなので、名簿にない方は回答できません。${s.status === "公開待ち" ? "受け付けるときは「編集」からオンにしてください。" : ""}</p>`);
  modal(`<h3 style="margin-top:0">${ic("link")}フォームのURL</h3>
    <p class="muted">${esc(s.title)}</p>
    <input id="formLinkBox" type="text" readonly style="width:100%;box-sizing:border-box">
    ${notes.join("")}
    <div style="margin-top:12px"><button class="btn" onclick="copyFormLink()">URLをコピー</button>
    <button class="btn gray" onclick="window.open(document.getElementById('formLinkBox').value,'_blank')">開いて確かめる</button>
    <button class="btn gray" onclick="closeModal()">閉じる</button></div>`);
  const box = document.getElementById("formLinkBox");
  box.value = s.formUrl;
  box.addEventListener("focus", () => box.select());
}
/** ポップアップのURLをコピーする */
function copyFormLink(){
  const box = document.getElementById("formLinkBox");
  if(!box) return;
  const fallback = () => { box.select(); try { document.execCommand("copy"); toast("コピーしました"); } catch(e){ toast("コピーできませんでした。選んでコピーしてください"); } };
  if(navigator.clipboard) navigator.clipboard.writeText(box.value).then(() => toast("コピーしました")).catch(fallback);
  else fallback();
}
async function copyRemind(id){
  const s = find(id);
  toast("未回答の方を確認中…");
  try { const sum = await api("apiSummary", id); if(!sum.unanswered.length){ toast("未回答の方はいません"); return; } remindModal(remindText(s.title, s.deadline, sum.unanswered, s.unit)); }
  catch(e){ toast("読み込みに失敗しました"); }
}

// ----- 詳細（集計と未回答） -----
let SUM = null, DETAIL = null;
/** 回答一覧をポップアップで開く（一覧は後ろに残したまま） */
async function openDetail(id, fresh){
  const s = find(id);
  const keepScroll = DETAIL === id ? (document.querySelector("#sheet1 .sh-body") || {}).scrollTop : 0;
  if(DETAIL !== id) RESP_Q = "";
  DETAIL = id; SUM = null;
  const close = () => { DETAIL = null; SUM = null; if(TILE_BACK){ const k = TILE_BACK; TILE_BACK = null; setTimeout(() => openTileList(k), 280); } };
  sheetOpen(1, esc(s ? s.title : "回答一覧"), `<div class="loading sh-loading">集計中…</div>`, "", close, `openActMenu(event,'${id}')`);
  try {
    const r = await api("apiSummary", id, !!fresh);
    if(DETAIL !== id) return;
    SUM = r; renderDetail(id);
    if(keepScroll){ const b = document.querySelector("#sheet1 .sh-body"); if(b) b.scrollTop = keepScroll; }
  } catch(e){
    if(DETAIL === id) sheetOpen(1, esc(s ? s.title : "回答一覧"), `<div class="empty">読み込みに失敗しました：${esc(errMsg(e))}<br><br><button class="btn" onclick="openDetail('${id}')">もう一度読み込む</button></div>`, "", close, `openActMenu(event,'${id}')`);
  }
}
// ----- 回答一覧：未回答の一覧（班ごとにまとめる。開閉できる） -----
let showUnans = true;
/** 未回答の名前（「A07｜山田花子」の形）を班ごとにまとめて並べる。班ごとのアンケートは班名をそのまま並べる */
/**
 * 未回答の一覧。人ごとのアンケートは班ごとにまとめ、見出しに班長を出す。班のメンバーは開くと出る（最初は閉じる）。
 * 【理由】班長に声をかけてもらうときに、だれが班長かがすぐ分かり、一覧が長くなりすぎないようにする（ひろみんの希望）。
 */
function unansHtml(m){
  const L = m.leaders || {};
  const hanOf = s => String(s).replace(/班$/, "");
  if(m.unit === "班ごと") return `<div class="names">${m.unanswered.map(n => { const ld = L[hanOf(n)]; return `<span>${esc(n)}${ld && ld.name ? `<small class="ug-ldn">班長 ${esc(ld.name)}</small>` : ""}</span>`; }).join("")}</div>`;
  const groups = {}, order = [];
  m.unanswered.forEach(label => {
    const i = label.indexOf("｜");
    const han = i >= 0 ? label.slice(0, i) : "", name = i >= 0 ? label.slice(i + 1) : label;
    const key = han || "班なし";
    if(!groups[key]){ groups[key] = []; order.push(key); }
    groups[key].push(name);
  });
  order.sort((a, b) => a === "班なし" ? 1 : b === "班なし" ? -1 : a.localeCompare(b, "ja", { numeric: true }));
  return `<p class="muted" style="margin-top:0">${order.length}班に未回答の方がいます（班の順）。班を押すと、未回答のメンバーが出ます</p>
    <div class="ug-tools"><a href="#" onclick="document.querySelectorAll('.ug-fold').forEach(d=>d.open=true);return false;">すべて開く</a><a href="#" onclick="document.querySelectorAll('.ug-fold').forEach(d=>d.open=false);return false;">すべて閉じる</a></div>
    <div class="ugroups">` +
    order.map(k => { const ld = L[k];
      return `<details class="ug ug-fold"><summary class="ug-h"><span class="ug-hn">${esc(k)}${k === "班なし" || k === "未所属" ? "" : "班"}</span><small>${groups[k].length}名</small>
        ${ld && ld.name ? `<span class="ug-ld"><span class="hw-lb">班長</span>${esc(ld.name)}<em class="${ld.answered ? "ok" : "ng"}">${ld.answered ? "回答済み" : "未回答"}</em></span>` : k === "班なし" || k === "未所属" ? "" : '<span class="ug-ld none">班長なし</span>'}</summary>
        <div class="ug-n">${groups[k].map(n => `<span class="${ld && ld.name === n ? "lead" : ""}">${ld && ld.name === n ? '<span class="hw-lb">班長</span>' : ""}${esc(n)}</span>`).join("")}</div></details>`; }).join("") + `</div>`;
}
/** 消してはいけない設問（「お名前」、班ごとは「班」も）をフォームに戻す。作っている途中にうっかり消したときに、自分で戻せるようにする */
async function restoreKeyQ(id){
  const s = find(id);
  modal(`<div class="loading">消してはいけない設問を確かめています…</div>`);
  try {
    const r = await api("apiRestoreKeyQuestions", id);
    const q = (r.fixed || []).map(x => `「${esc(x)}」`).join("と");
    modal(r.fixed && r.fixed.length
      ? `<h3 style="margin-top:0">${ic("check")}戻しました</h3><p>${q}の設問をフォームに戻しました。フォームの編集画面を開いている場合は、読み込み直すと出てきます。</p><p class="muted">この設問は回答の集計に使うので、消したり、見出しや選択肢を変えたりしないでください。質問はその下に足してください。</p><button class="btn gray" onclick="closeModal();if(DETAIL)openDetail('${id}', true)">閉じる</button>`
      : `<h3 style="margin-top:0">${ic("check")}そろっています</h3><p>消してはいけない設問（${s && s.unit === "班ごと" ? "「班」と「お名前」" : "「お名前」"}）は、フォームにそろっています。戻すものはありませんでした。</p><p class="muted">見出しや選択肢を変えてしまったときは、変えた設問を消してからもう一度押すと、元の形で戻ります。</p><button class="btn gray" onclick="closeModal()">閉じる</button>`);
  } catch(e){
    modal(`<p>戻せませんでした：${esc(errMsg(e))}</p><button class="btn gray" onclick="closeModal()">閉じる</button>`);
  }
}
function renderDetail(id){
  const s = find(id), m = SUM;
  if(!m) return openDetail(id);
  const unitW = m.unit === "班ごと" ? "班" : "名";
  const qHtml = m.questions.map(q => {
    if(q.kind === "choice"){
      const n = q.answeredCount;
      return `<div class="sumq"><div class="sumt">${ic("chart")}${esc(q.title)}${q.multi ? "（複数選択）" : ""}</div>` + q.items.map(it => {
        const pct = n ? Math.round(it.count / n * 100) : 0;
        return `<div class="sr"><span title="${esc(it.choice)}">${esc(it.choice)}</span><span class="sb"><span style="width:${pct}%"></span></span><span class="sn">${it.count}${unitW}<small>${pct}%</small></span></div>`;
      }).join("") + (q.others.length ? `<p class="muted">その他の内容：${q.others.map(x => esc(x.value) + "（" + esc(x.label) + "）").join("、")}</p>` : "") + `</div>`;
    }
    if(q.kind === "grid"){
      return `<div class="sumq" style="grid-column:1/-1"><div class="sumt">${ic("chart")}${esc(q.title)}</div><div class="scroll"><table class="tbl"><tr><th></th>${q.columns.map(c => `<th>${esc(c)}</th>`).join("")}</tr>` +
        q.rows.map(r => `<tr><td>${esc(r.row)}</td>${q.columns.map(c => `<td>${r.counts[c]}</td>`).join("")}</tr>`).join("") + `</table></div></div>`;
    }
    return "";
  }).join("");
  const tHtml = m.questions.filter(q => q.kind === "text").map(q => `<div class="txt"><div class="h">${ic("comment")}${esc(q.title)}（${q.answers.length}件）</div>` +
    (q.answers.length ? q.answers.map(a => `<div class="r"><b>${esc(a.label)}</b>${esc(a.value)}</div>`).join("") : `<div class="r muted">まだ回答はありません</div>`) + `</div>`).join("");
  const rn = s ? roleName(s.roleId) : "";
  sheetOpen(1, esc(m.title), `
    <div class="dtitle dtitle-pop">${m.status === "受付中" ? `<button class="mini gray dact" title="締め切り（${fmtDl(m.deadline)}）を過ぎると自動で締め切られます。早めに締めたいときに押してください" onclick="closeSurvey('${id}')">${ic("lock")}締め切る</button>`
      : m.status === "締め切り" ? `<button class="mini gray dact" onclick="reopen('${id}')">${ic("unlock")}受付を再開する</button>` : ""}${s && s.sheetUrl ? `<a class="mini gray dact dsheet" href="${esc(s.sheetUrl)}" target="_blank" rel="noopener" title="回答のスプレッドシートを開く" aria-label="回答のスプレッドシートを開く">${ic("sheet")}</a>` : ""}${s ? `<span class="dki">${kiOf(s)}期</span>` : ""}<span class="dtags">${tagHtml(Object.assign({}, s || {}, { status: m.status }))}<span class="unit">${unitLabel(m.unit)}</span>${s && s.secret ? `<span class="secret">${ic("lock")}回答非表示</span>` : ""}${s && s.allowGuest ? '<span class="guest">リスト外も受付</span>' : ""}${s && targetLabel(s) ? `<span class="tgtr">${ic("users")}対象：${esc(targetLabel(s))}</span>` : ""}</span></div>
    <div class="dmeta">
      <div class="dm"><span class="dm-l">締め切り</span><span class="dm-v">${fmtDl(m.deadline)}</span></div>
      <div class="dm"><span class="dm-l">役職</span><span class="dm-v">${rn ? esc(rn) : '<span class="muted">未設定</span>'}</span></div>
    </div>
    ${m.noNameQuestion ? `<div class="panel" style="border-left:4px solid var(--red);background:#fdf3f2"><b>フォームの「お名前」の質問が見つかりません。</b><br>消されたか、見出しが変えられています。このままでは、だれの回答か分からず回答率に入りません。${m.unit === "班ごと" ? "いまは「班」の質問の答えから班を決めて数えています。" : ""}<br><button class="btn sm" style="margin-top:8px" onclick="restoreKeyQ('${id}')">${ic("undo")}消してはいけない設問を戻す</button></div>` : ""}
    ${s && s.optional ? `<div class="panel" style="text-align:center"><div class="donut opt"><span class="opt-num">${m.answered + (m.guest || 0)}</span><span class="opt-unit">${unitW}</span></div>
      <div class="muted">回答は任意のアンケートです。答えた${m.unit === "班ごと" ? "班" : "人"}の数だけを出しています${m.guest ? `（うちリスト外 ${m.guest}件）` : ""}</div></div>`
    : `<div class="panel" style="text-align:center"><div class="donut">${m.rate}%</div>
      <div class="muted">${m.answered} / ${m.total}${unitW} 回答${m.guest ? `　＋ リスト外の回答 ${m.guest}件（回答率には入れていません）` : ""}</div>
      <div class="bar" style="max-width:400px;margin:12px auto 0"><span style="width:${m.rate}%"></span></div></div>`}
    ${s && s.optional ? "" : `<div class="panel fold unans"><details ${showUnans ? "open" : ""} ontoggle="showUnans=this.open"><summary><span>${ic("users")}未回答の${m.unit === "班ごと" ? "班" : "方"}<span class="cnt">（${m.unanswered.length}${unitW}）</span></span></summary><div class="in">
      ${m.unanswered.length ? unansHtml(m) + `<button class="btn" onclick="remindModal(remindText(SUM.title, SUM.deadline, SUM.unanswered, SUM.unit))">${ic("bell")}リマインド文を作る</button>` : (m.status === "公開待ち" || m.status === "生成中" ? `<div class="empty">未公開です</div>` : `<div class="empty">全員回答済みです！</div>`)}</div></details></div>`}
    <div class="panel"><h2>回答の集計（${m.answered}${unitW}）</h2>
      ${m.questions.length ? "" : `<div class="empty">お名前以外の質問がまだありません。フォームの編集画面から質問を足してください。</div>`}
      ${qHtml ? `<div class="sum">${qHtml}</div>` : ""}${tHtml}
      <p class="muted">修正された回答は、最新の内容で集計しています。新しい回答が届くと、集計も自動で新しくなります。フォームに質問を足したあとは、下のボタンで作り直してください。</p>
      ${respBtns(id)}</div>
    ${respPanelHtml(m, id)}`, "", null, `openActMenu(event,'${id}')`);
}
// ----- 編集（役職・期・回答の単位） -----
/** 編集のポップアップを出す。回答の単位は公開待ちのときだけ選べる */
function editSurvey(id){
  const s = find(id);
  const canUnit = s.status === "公開待ち";
  const u = s.unit || "人ごと";
  modal(`<h3 style="margin-top:0">アンケートを編集</h3><p><b>${esc(s.title)}</b></p>
    ${canUnit ? `${helpLabel("ep", "", "公開日時")}<input type="datetime-local" id="ep" value="${esc(String(s.publishAt || "").slice(0, 16))}">
    ${helpNote("ep", "この日時になると自動で公開します（15分おきに確かめるので、少し遅れることがあります）。すぐ公開するときは「今すぐ公開」を使ってください。")}` : ""}
    <label>役職</label>${roleSelect("er", s.roleId || "")}
    <label>${ic("calendar")}期</label>${kiSelect("ek", kiOf(s))}
    ${helpLabel("eu", "", "回答の単位")}
    <select id="eu" ${canUnit ? "" : "disabled"}>
      <option value="人ごと" ${u === "人ごと" ? "selected" : ""}>人ごと（1人1回答）</option>
      <option value="班ごと" ${u === "班ごと" ? "selected" : ""}>班ごと（1班1回答）</option></select>
    ${helpNote("eu", canUnit ? "回答の単位を変えると、フォームの説明文と「お名前」の注意書きも自動で直ります。" : "回答の単位は、公開したあとは変えられません。対象者と集計がずれるためです。")}
    ${helpLabel("eg", "userplus", "リスト外の回答")}
    <label class="chk"><input type="checkbox" id="eg" ${s.allowGuest ? "checked" : ""} ${canUnit ? "" : "disabled"}> 名簿にない人も回答できるようにする</label>
    ${helpNote("eg", canUnit ? "オンにすると、フォームの名前の選択肢に「リストにない方」が加わり、選んだ人は名前を書いてから質問に進みます。" : "リスト外の受け付けも、公開したあとは変えられません。")}
    ${helpLabel("es", "lock", "回答の表示")}
    <label class="chk"><input type="checkbox" id="es" ${s.secret ? "checked" : ""}> 回答を非表示にする（管理者だけ確認可能）</label>
    ${helpNote("es", "オンにすると、回答する人の画面で「回答を見る」「修正する」が出なくなり、自分の答えも他の人の答えも見られなくなります。直したい人は「答え直す」で最初から送り直します。いつでも切り替えられます。")}
    ${helpLabel("etTop", "users", "対象者")}
    ${targetPickHtml("et", s.targetRoleIds || [], canUnit, kiOf(s))}
    ${helpNote("etTop", canUnit ? "役職でしぼると、その役職についているメンバーだけが対象になります。" : "対象者は、公開したときに決まっています。公開したあとは変えられません。")}
    ${helpLabel("eo", "users", "回答の任意")}
    <label class="chk"><input type="checkbox" id="eo" ${s.optional ? "checked" : ""}> 回答は任意（全員が答えなくてよい）</label>
    ${helpNote("eo", "オンにすると、回答率・未回答の一覧・リマインド文を出さず、「回答 ○名」と集計だけを出します。回答する人の画面では「答えてもいいアンケート」の欄に出て、答えなくても「未回答」になりません。いつでも切り替えられます。")}
    ${seriesSelect("esr", s.series || "", true)}
    <button class="btn" onclick="doEdit('${id}')">保存する</button> <button class="btn gray" onclick="closeModal()">キャンセル</button>`);
}
/** 回答の公開・非公開を切り替える（その他メニューから） */
function toggleSecret(id){
  const s = find(id);
  const toSecret = !s.secret;
  modal(`<h3 style="margin-top:0">${toSecret ? ic("lock") + "回答を非表示にする" : ic("unlock") + "回答を表示に戻す"}</h3><p><b>${esc(s.title)}</b></p>
    <p>${toSecret
      ? "回答する人の画面で「回答を見る」「修正する」が出なくなり、答えは管理者だけが見られるようになります。直したい人は「答え直す」で最初から送り直します。"
      : "回答する人の画面で、自分（班ごとなら自分の班）の答えを「回答を見る」で見られるようになり、「修正する」で直せるようになります。"}</p>
    <button class="btn" onclick="doToggleSecret('${id}', ${toSecret})">${toSecret ? "非表示にする" : "表示に戻す"}</button> <button class="btn gray" onclick="closeModal()">キャンセル</button>`);
}
async function doToggleSecret(id, toSecret){
  modal(`<div class="loading">切り替え中…</div>`);
  try {
    await api("apiEditSurvey", id, { secret: toSecret });
    closeModal();
    toast(toSecret ? "回答を非表示にしました" : "回答を表示に戻しました");
    view = null; load();
  } catch(e){
    modal(`<p>切り替えられませんでした：${esc(errMsg(e))}</p><button class="btn gray" onclick="closeModal()">閉じる</button>`);
  }
}
/** 編集の内容をサーバーに送る */
async function doEdit(id){
  const s = find(id);
  const p = { roleId: document.getElementById("er").value, ki: Number(document.getElementById("ek").value) || kiOf(s), secret: document.getElementById("es").checked, optional: document.getElementById("eo").checked };
  if(s.status === "公開待ち"){
    p.unit = document.getElementById("eu").value; p.allowGuest = document.getElementById("eg").checked;
    p.targetRoleIds = tgtValue("et");
    if(p.targetRoleIds === null) return toast("対象の役職を1つ以上選んでください");
    const pub = document.getElementById("ep").value;
    if(!pub && s.publishAt) return toast("公開日時を入れてください"); // 「手で公開する」アンケートは、空のままでよい
    if(pub !== String(s.publishAt || "").slice(0, 16)){
      if(new Date(pub) <= new Date()) return toast("公開日時は、今より後の日時を入れてください");
      if(s.deadline && pub.slice(0, 10) > String(s.deadline).slice(0, 10)) return toast("公開日時が締め切りより後になっています");
      p.publishAt = pub;
    }
  }
  const series = seriesValue("esr");
  if(series === null) return toast("新しいまとめのシリーズ名を入れてください");
  const move = series !== (s.series || "");
  if(move) p.series = series; // 変えたときだけ送る
  modal(`<div class="loading">${move ? "回答のスプレッドシートを移しています。少し時間がかかるので、このままお待ちください" : "保存中"}…</div>`);
  try {
    let r;
    try { r = await api("apiEditSurvey", id, p); }
    catch(e){
      if(!e.netLost || !move) throw e;
      // 通信が切れても裏で移し終わっていることがあるので、一覧を読み直して確かめる
      const ok = await netVerify(async () => { const list = await api("apiAdminList"); DATA = list; store.set(LIST_KEY, DATA); const x = list.find(y => y.id === id); return !!x && (x.series || "") === series; }, "まとめ先を変更");
      if(!ok){ modal(`${netNotFoundHtml("まとめ先を変更")}<button class="btn gray" onclick="closeModal()">閉じる</button>`); return; }
      r = { changed: ["まとめ先"] };
    }
    view = null; load();
    if(r.sheetComplete === false){
      modal(`<h3 style="margin-top:0">${ic("sheet")}まとめ先を変更しました</h3><p>「回答」のタブに、これまでの回答がまだ入りきっていないかもしれません。数分後にスプレッドシートを開いて確かめてください。</p><p class="muted">回答はアプリとフォームに残っていて、「回答状況」のタブにも入っています。</p><button class="btn gray" onclick="closeModal()">閉じる</button>`);
      return;
    }
    closeModal();
    toast(r.changed && r.changed.length ? r.changed.join("・") + "を変更しました" : "変更はありませんでした");
  } catch(e){
    modal(`<p>保存できませんでした：${esc(errMsg(e))}</p><button class="btn gray" onclick="closeModal()">閉じる</button>`);
  }
}
// ----- CSV出力 -----
let CSV = null;
/** 表をCSVの文字にする（Excelで文字化けしないよう、先頭にBOMを付けるのはダウンロードのとき） */
function toCsv(rows){
  return rows.map(r => r.map(v => { const t = String(v ?? ""); return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }).join(",")).join("\r\n");
}
/** 回答をCSVにして、ダウンロードとコピーのボタンを出す */
/** 集計の下・回答の詳細の下に並べるボタン（集計を作り直す・スプレッドシート・CSV）。
 *  【理由】ボタンの大きさと色がばらばらで、スマホでは折り返して見にくかった（ひろみんの指摘）。
 *  同じ形・同じ大きさの3つを1行に並べ、文字は短くする。スプレッドシートはつながっているときだけ出す */
function respBtns(id){
  const s = find(id);
  return `<div class="resp-btns">
    <button class="btn gray sm" onclick="openDetail('${id}', true)">${ic("refresh")}作り直す</button>
    ${s && s.sheetUrl ? `<a class="btn gray sm" href="${esc(s.sheetUrl)}" target="_blank" rel="noopener">${ic("sheet")}スプレッドシート</a>` : ""}
    <button class="btn gray sm" onclick="csvExport('${id}')">${ic("download")}CSV</button></div>`;
}
async function csvExport(id){
  modal(`<h3 style="margin-top:0">CSVを作っています…</h3><div class="loading">少しお待ちください</div>`);
  try {
    const r = await api("apiCsv", id);
    CSV = { filename: r.filename, text: toCsv(r.rows),
      tsv: r.rows.map(row => row.map(v => String(v ?? "").replace(/[\t\r\n]+/g, " ")).join("\t")).join("\n") };
    const n = r.rows.length - 1;
    modal(`<h3 style="margin-top:0">${ic("download")}CSVで出力</h3>
      <p class="muted">回答した人だけの${n}件です（リスト外の回答も含みます）。ファイル名：${esc(r.filename)}</p>
      ${n ? `<textarea class="csv-box" readonly>${esc(CSV.text)}</textarea>` : `<div class="empty">まだ回答はありません</div>`}
      ${n ? `<button class="btn" onclick="csvDownload()">ファイルをダウンロード</button> <button class="btn gray" onclick="csvCopy()">全部コピーする</button> ` : ""}
      <button class="btn gray" onclick="closeModal()">閉じる</button>
      ${n ? `<p class="muted" style="margin-top:10px">ダウンロードが始まらないときは「全部コピーする」を押して、スプレッドシートに貼り付けてください。</p>` : ""}`);
  } catch(e){
    modal(`<p>CSVを作れませんでした：${esc(errMsg(e))}</p><button class="btn gray" onclick="closeModal()">閉じる</button>`);
  }
}
function csvDownload(){
  if(!CSV) return;
  try {
    const blob = new Blob(["\uFEFF" + CSV.text], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = CSV.filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast("ダウンロードを始めました");
  } catch(e){ toast("ダウンロードできませんでした。「全部コピーする」を使ってください"); }
}
function csvCopy(){
  if(!CSV) return;
  const done = () => toast("コピーしました");
  // スプレッドシートにそのまま貼れるよう、タブ区切りでコピーする
  if(navigator.clipboard) navigator.clipboard.writeText(CSV.tsv).then(done).catch(fallback); else fallback();
  function fallback(){ const t = document.querySelector(".csv-box"); if(t){ t.select(); document.execCommand("copy"); done(); } }
}
// ----- 班わけの読み込み（CSV → 画面で確認・入れ替え → Notionの班DBへ） -----
// 班の数はCSVに書かれたとおり。アプリは班を増やしたり減らしたりしない。書き込む前に必ず案を見せる。
let HW = null; // 班わけ画面の状態 { info, kubun, newName, newStart, file, groups:[{han, ids[]}], issues:[{raw, han, cands[]}], dup:[] }
// 名字の異体字（髙と高、﨑と崎、邊と辺 など）は同じ字とみなす
const HW_VAR = { "髙":"高","﨑":"崎","嵜":"崎","邊":"辺","邉":"辺","齋":"斎","齊":"斎","斉":"斎","澤":"沢","濱":"浜","櫻":"桜","廣":"広","國":"国","德":"徳","惠":"恵","瀨":"瀬","槇":"槙","冨":"富","嶋":"島","嶌":"島","塚":"塚","條":"条","峯":"峰","藪":"薮","籠":"篭","龍":"竜","眞":"真","與":"与","實":"実","桒":"桑","栁":"柳","德":"徳" };
const hwKey = s => String(s || "").normalize("NFKC").replace(/[\s　]/g, "").replace(/(さん|様|君|くん|ちゃん)$/, "").replace(/./g, c => HW_VAR[c] || c).toLowerCase();
/** ローマ字（GAKU など）をひらがなにする。ふりがなと比べるため */
function hwRomaji(s){
  const T = { kya:"きゃ",kyu:"きゅ",kyo:"きょ",sha:"しゃ",shu:"しゅ",sho:"しょ",chi:"ち",cha:"ちゃ",chu:"ちゅ",cho:"ちょ",tsu:"つ",shi:"し",nya:"にゃ",nyu:"にゅ",nyo:"にょ",hya:"ひゃ",hyu:"ひゅ",hyo:"ひょ",mya:"みゃ",myu:"みゅ",myo:"みょ",rya:"りゃ",ryu:"りゅ",ryo:"りょ",gya:"ぎゃ",gyu:"ぎゅ",gyo:"ぎょ",bya:"びゃ",byu:"びゅ",byo:"びょ",pya:"ぴゃ",pyu:"ぴゅ",pyo:"ぴょ",ja:"じゃ",ju:"じゅ",jo:"じょ",ji:"じ",fu:"ふ",
    ka:"か",ki:"き",ku:"く",ke:"け",ko:"こ",sa:"さ",su:"す",se:"せ",so:"そ",ta:"た",te:"て",to:"と",na:"な",ni:"に",nu:"ぬ",ne:"ね",no:"の",ha:"は",hi:"ひ",he:"へ",ho:"ほ",ma:"ま",mi:"み",mu:"む",me:"め",mo:"も",ya:"や",yu:"ゆ",yo:"よ",ra:"ら",ri:"り",ru:"る",re:"れ",ro:"ろ",wa:"わ",wo:"を",
    ga:"が",gi:"ぎ",gu:"ぐ",ge:"げ",go:"ご",za:"ざ",zu:"ず",ze:"ぜ",zo:"ぞ",da:"だ",de:"で",do:"ど",ba:"ば",bi:"び",bu:"ぶ",be:"べ",bo:"ぼ",pa:"ぱ",pi:"ぴ",pu:"ぷ",pe:"ぺ",po:"ぽ",a:"あ",i:"い",u:"う",e:"え",o:"お" };
  let r = "", w = s.toLowerCase();
  while(w){
    if(w[0] === w[1] && !/[aiueon]/.test(w[0])){ r += "っ"; w = w.slice(1); continue; }
    const k = [3, 2, 1].map(n => w.slice(0, n)).find(x => T[x]);
    if(k){ r += T[k]; w = w.slice(k.length); continue; }
    if(w[0] === "n"){ r += "ん"; w = w.slice(1); continue; }
    return "";
  }
  return r;
}
const hwHira = s => String(s || "").normalize("NFKC").replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[\s　]/g, "");
const hwMember = id => (HW.info.members.find(m => m.id === id) || { name: "（不明）" });
async function hanImport(){
  sheetOpen(1, `${ic("users")}班わけの管理`, `<div class="loading sh-loading">Notionから区分・班・メンバーを読んでいます…</div>`);
  try {
    const info = await api("apiHanInfo");
    const cur = info.kubuns.find(k => k.active) || info.kubuns[0];
    HW = { info, kubun: cur ? cur.id : "new", newName: "", newStart: "", file: "", mode: "auto", auto: null, groups: null, issues: [], dup: [] };
    hwList();
  } catch(e){
    sheetOpen(1, `${ic("users")}班わけの管理`, `<p>読み込めませんでした：${esc(errMsg(e))}</p>`, `<button class="btn gray" onclick="sheetClose(1)">閉じる</button>`);
  }
}
function hwKubunName(){
  if(HW.kubun === "new") return HW.newName || "新しい区分";
  const k = HW.info.kubuns.find(x => x.id === HW.kubun); return k ? k.name : "";
}
/** 区分を選ぶ欄とCSVを選ぶ欄（最初の画面） */
function hwPickHtml(){
  const opts = HW.info.kubuns.map(k => `<option value="${k.id}" ${HW.kubun === k.id ? "selected" : ""}>${esc(k.name)}${k.start ? `（${esc(k.start.replace(/-/g, "/"))}〜）` : ""}${k.active ? "・いま有効" : ""}</option>`).join("");
  const cnt = HW.kubun !== "new" ? (HW.info.hans[HW.kubun] || []).length : 0;
  return `<div class="hw-pick">
    <div><label>どの区分の班わけですか</label>
      <select onchange="hwSetKubun(this.value)">${opts}<option value="new" ${HW.kubun === "new" ? "selected" : ""}>＋ 新しい区分を作る</option></select>
      ${HW.kubun !== "new" && (HW.info.pending || []).includes(HW.kubun) ? `<small class="field-note hw-pend">${ic("clock")}この区分の班わけは、いまNotionに書き写しているところです（アプリには反映済み）</small>` : ""}
      ${HW.kubun !== "new" ? `<small class="field-note">${cnt ? `いまこの区分には ${cnt}班 あります。同じ班名は書き換え、CSVにない班はゴミ箱に移せます。` : "この区分にはまだ班がありません。"}
        Notionで直接直したときは <a href="#" onclick="hwReload();return false;">Notionから読み直す</a></small>` : ""}</div>
    ${HW.kubun === "new" ? `<div class="hw-new"><div><label>区分の名前</label><input placeholder="例：30期A" value="${esc(HW.newName)}" oninput="HW.newName=this.value.trim()"></div>
      <div><label>適用開始日</label><input type="date" value="${esc(HW.newStart)}" onchange="HW.newStart=this.value"></div></div>` : ""}
    <div><label>班わけの作り方</label>
      <div class="hw-tabs">${[["auto", "ランダムで作る"], ["manual", "手で作る"], ["csv", "CSVを読み込む"], ["edit", "いまの班わけを直す"]].map(([k, l]) => `<button type="button" class="${HW.mode === k ? "on" : ""}" ${k === "edit" && !cnt ? "disabled" : ""} onclick="hwSetMode('${k}')">${l}</button>`).join("")}</div></div>
    ${HW.mode === "csv" ? `<div>
      <label class="hw-file">${ic("file")}<span>${HW.file ? esc(HW.file) + "（選び直す）" : "CSVファイルを選ぶ"}</span><input type="file" accept=".csv,text/csv,.txt" onchange="hwRead(this)"></label>
      <small class="field-note">形は2通り読めます：①「班」「名前」（あれば「班長」に○）の列で1人1行　②1行目に班名を並べ、その下に名前を並べる（班長は名前のうしろに★）。名字だけでも、1人に決まれば読み取ります。Excelで保存したCSV（Shift_JIS）もそのまま読めます。
      ${HW.kubun !== "new" && cnt ? `<a href="#" onclick="hwTemplate();return false;">いまの班わけをCSVで書き出す</a>` : ""}</small></div>` : ""}
    ${HW.mode === "auto" ? hwAutoHtml() : ""}
    ${HW.mode === "manual" ? hwManualHtml() : ""}
    ${HW.mode === "edit" ? `<div><button class="btn gray" onclick="hwFromCurrent()">${ic("refresh")}いまの${esc(hwKubunName())}の班わけを読み込む</button>
      <small class="field-note">いまの班わけを案として出します。名前をタップして入れ替え、書き込み直せます。</small></div>` : ""}
  </div>`;
}
/** Notionで直接班を直したときに、シートをNotionの最新にしてから開き直す */
async function hwReload(){
  sheetOpen(1, `${ic("users")}班わけの管理`, `<div class="loading sh-loading">Notionから区分・班・メンバーを読み直しています…</div>`);
  try { await api("apiReloadMaster"); } catch(e){ toast("読み直せませんでした：" + errMsg(e)); }
  hanImport();
}
function hwSetKubun(v){ HW.kubun = v; HW.auto = null; HW.man = null; if(HW.mode === "edit" && !(HW.info.hans[v] || []).length) HW.mode = "auto"; hwRender(); }
function hwSetMode(m){ HW.mode = m; hwRender(); }
function hwRender(){
  const body = hwPickHtml() + (HW.groups ? hwPreviewHtml() : "");
  const foot = HW.groups ? `<button class="btn" id="hwGo" onclick="hwConfirm()">Notionに書き込む</button> <button class="btn gray" onclick="hwBack()">やめる</button>`
    : `<button class="btn gray" onclick="hwBack()">${ic("back")}一覧に戻る</button>`;
  const box = sheetOpen(1, `${ic("users")}班わけの管理`, body, foot);
  const b = box.querySelector(".sh-body"); if(HW.scroll != null){ b.scrollTop = HW.scroll; HW.scroll = null; }
}
// ----- CSVの読み取り -----
/** 文字コードを見分けて読む（UTF-8で読めなければShift_JIS） */
function hwDecode(buf){
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
  catch(e){ return new TextDecoder("shift_jis").decode(buf); }
}
/** CSVを行×列の配列にする（"" で囲んだ値・値の中の改行とカンマに対応） */
function hwParseCsv(text){
  text = text.replace(/^﻿/, "");
  const rows = []; let row = [], cell = "", q = false;
  for(let i = 0; i < text.length; i++){
    const c = text[i];
    if(q){ if(c === '"'){ if(text[i+1] === '"'){ cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if(c === '"') q = true;
    else if(c === ",") { row.push(cell); cell = ""; }
    else if(c === "\n" || c === "\r"){ if(c === "\r" && text[i+1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if(cell !== "" || row.length){ row.push(cell); rows.push(row); }
  return rows.map(r => r.map(v => v.trim())).filter(r => r.some(v => v));
}
/** 班長の欄のしるし（○・◯・〇・1・はい など）か */
const hwIsMark = v => /^(○|◯|〇|o|O|1|true|TRUE|yes|はい|✓|✔|★|☆|班長)$/.test(String(v || "").normalize("NFKC").trim());
const hwHanName = s => String(s || "").normalize("NFKC").trim().replace(/班$/, "").trim();
/** 行×列から [{han, names[]}] を作る。①「班」「名前」の列があれば1人1行、なければ②1行目が班名 */
function hwGroupsFromRows(rows){
  if(!rows.length) throw new Error("CSVに中身がありません");
  const head = rows[0];
  const hc = head.findIndex(v => /班/.test(v) && !/班長/.test(v)), nc = head.findIndex(v => /名前|氏名|メンバー/.test(v)), lc = head.findIndex(v => /班長|リーダー/.test(v));
  const map = new Map();
  // 名前の後ろの「★」「（班長）」も班長のしるしとして読む（班名を横に並べた形のため）
  const add = (han, name, mark) => {
    han = hwHanName(han); name = String(name || "").trim(); if(!han || !name) return;
    let leader = hwIsMark(mark);
    const m = name.normalize("NFKC").match(/^(.*?)\s*(★|☆|\(班長\)|【班長】|\[班長\]|班長)$/);
    if(m && m[1]){ name = m[1].trim(); leader = true; }
    if(!map.has(han)) map.set(han, []); map.get(han).push({ name, leader });
  };
  if(hc >= 0 && nc >= 0 && hc !== nc){
    let last = "";
    rows.slice(1).forEach(r => { const h = r[hc] || last; last = h; add(h, r[nc], lc >= 0 ? r[lc] : ""); });
  } else {
    head.forEach((h, j) => { if(!hwHanName(h)) return; rows.slice(1).forEach(r => add(h, r[j])); });
  }
  if(!map.size) throw new Error("班と名前を読み取れませんでした。1行目に「班」「名前」の見出しを入れるか、1行目に班名を並べてください");
  return [...map].map(([han, names]) => ({ han, names }));
}
/** 名前をメンバーに照らし合わせる。見つからない・同姓同名は「確かめてほしい名前」に回す */
function hwMatch(raw){
  const byName = {}, byKana = {};
  HW.info.members.forEach(m => { (byName[hwKey(m.name)] = byName[hwKey(m.name)] || []).push(m.id); if(m.kana) (byKana[hwKey(m.kana)] = byKana[hwKey(m.kana)] || []).push(m.id); });
  // 名字だけ（「楠本」）や名字＋名の1文字（「吉田ま」）も、在籍中の1人に決まれば同じ人とみなす
  const byHead = k => HW.info.members.filter(m => hwKey(m.name).startsWith(k) || (m.kana && hwKey(m.kana).startsWith(k))).map(m => m.id);
  // ローマ字やカタカナの呼び名（GAKU・ガク）は、ふりがなの「名」や名前の「名」の読みと比べる
  const byYomi = n => {
    const y = /^[a-z]+$/i.test(n) ? hwRomaji(n) : /^[ぁ-んァ-ヶー]+$/.test(n) ? hwHira(n) : "";
    if(!y) return [];
    return HW.info.members.filter(m => {
      const parts = String(m.kana || "").normalize("NFKC").split(/[\s　]+/).map(hwHira).filter(Boolean);
      const nm = String(m.name || "").normalize("NFKC").split(/[\s　]+/).map(hwHira);
      return parts.includes(y) || nm.includes(y) || hwHira(m.kana) === y;
    }).map(m => m.id);
  };
  const groups = [], issues = [], where = {};
  raw.forEach(g => {
    const ids = []; let leader = "";
    g.names.forEach(({ name: n, leader: isL }) => {
      const k = hwKey(n); let c = byName[k] || byKana[k] || [];
      let how = "";
      if(!c.length && k){ c = byHead(k); how = "名字"; }
      if(!c.length && k){ c = byYomi(n); how = "読み"; }
      if(c.length === 1){
        if(where[c[0]]) { HW.dup.push({ name: n, a: where[c[0]], b: g.han }); return; }
        where[c[0]] = g.han; ids.push(c[0]); if(isL && !leader) leader = c[0];
        if(how) HW.guessed.push({ name: n, id: c[0], han: g.han, how });
      }
      else issues.push({ raw: n, han: g.han, cands: c, leader: isL });
    });
    groups.push({ han: g.han, ids, leader });
  });
  // 消去法：同じ名字が2人いても、片方がもう決まっていれば、残りの1人に決める（「中島真」が決まれば「中島」はもう1人の中島さん）
  for(let changed = true; changed;){
    changed = false;
    for(let i = issues.length - 1; i >= 0; i--){
      const x = issues[i], left = x.cands.filter(id => !where[id]);
      if(x.cands.length > 1 && left.length === 1){
        const g = groups.find(g => g.han === x.han);
        where[left[0]] = x.han; g.ids.push(left[0]); if(x.leader && !g.leader) g.leader = left[0];
        HW.guessed.push({ name: x.raw, id: left[0], han: x.han, how: "消去法" });
        issues.splice(i, 1); changed = true;
      } else if(left.length < x.cands.length) x.cands = left;
    }
  }
  groups.sort((a, b) => a.han.localeCompare(b.han, "ja", { numeric: true }));
  return { groups, issues };
}
function hwRead(input){
  const f = input.files && input.files[0]; if(!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      HW.dup = []; HW.guessed = [];
      const m = hwMatch(hwGroupsFromRows(hwParseCsv(hwDecode(rd.result))));
      HW.groups = m.groups; HW.issues = m.issues; HW.file = f.name;
      hwRender();
      toast(`${HW.groups.length}班を読み込みました。案を確かめてください`);
    } catch(e){ HW.file = ""; hwRender(); modal(`<h3>${ic("file")}CSVを読めませんでした</h3><p>${esc(errMsg(e))}</p><button class="btn gray" onclick="closeModal()">閉じる</button>`); }
  };
  rd.readAsArrayBuffer(f);
}
// ----- 案の表示と入れ替え -----
const hwPlaced = () => new Set(HW.groups.flatMap(g => g.ids));
const hwNoHan = () => { const p = hwPlaced(); return HW.info.members.filter(m => !p.has(m.id)); };
function hwPreviewHtml(){
  const total = HW.groups.reduce((n, g) => n + g.ids.length, 0);
  const sizes = HW.groups.map(g => g.ids.length), mn = sizes.length ? Math.min(...sizes) : 0, mx = sizes.length ? Math.max(...sizes) : 0;
  const placed = hwPlaced();
  const issues = HW.issues.length ? `<div class="panel hw-warn"><b>${ic("search")}名前が見つからなかった人（${HW.issues.length}名）</b>
      <p class="muted">在籍中のメンバーから選んでください。選ばなければ、班には入れません。</p>
      ${HW.issues.map((x, i) => `<div class="hw-iss"><span><b>${esc(x.raw)}</b><small>${esc(x.han)}班${x.leader ? "・班長" : ""}${x.cands.length > 1 ? `・候補 ${x.cands.length}名` : ""}</small></span>
        <select onchange="hwFix(${i}, this.value)"><option value="">（班に入れない）</option>
        ${(x.cands.length ? x.cands.map(hwMember) : HW.info.members).filter(m => !placed.has(m.id)).map(m => `<option value="${m.id}">${esc(m.name)}${m.kana ? `（${esc(m.kana)}）` : ""}</option>`).join("")}</select></div>`).join("")}</div>` : "";
  const gs = HW.guessed || [], elim = gs.filter(d => d.how === "消去法").length;
  const guessed = gs.length ? `<details class="panel hw-info" ${elim ? "open" : ""}><summary><b>${ic("check")}名前から推測して決めた人（${gs.length}名${elim ? `・うち消去法 ${elim}名` : ""}）</b></summary>
      <p class="muted">名字だけ・読み（ローマ字など）から、名簿の1人に決まった人です。消去法は、同じ名字のほかの人がもう決まっていたので残りの1人にしたものです。違うときは名前をタップして移してください。</p>
      ${gs.map(d => `<div class="hw-iss"><span><b>${esc(d.name)}</b><small>${esc(d.han)}班・${d.how}</small></span><span>→ ${esc(hwMember(d.id).name)}</span></div>`).join("")}</details>` : "";
  const dup = HW.dup.length ? `<div class="panel hw-warn"><b>2つの班に書かれていた人</b><p class="muted">先に書かれていた班に入れています。違うときは名前をタップして移してください。</p>
      ${HW.dup.map(d => `<div class="hw-iss"><span><b>${esc(d.name)}</b><small>${esc(d.a)}班・${esc(d.b)}班 → ${esc(d.a)}班に入れました</small></span></div>`).join("")}</div>` : "";
  const nohan = hwNoHan();
  // 手で作るときは、選んでいる班（入れる先）に、班に入っていない人をタップ1回で入れる
  const man = HW.mode === "manual";
  if(man) HW.target = Math.min(Math.max(0, HW.target || 0), HW.groups.length - 1);
  const tg = man && HW.groups[HW.target], mates = man ? hwMates() : {};
  const clashT = id => tg && mates[id] && tg.ids.some(y => mates[id].has(y));
  const chip = (id, gi) => {
    const L = gi >= 0 && HW.groups[gi].leader === id, m = hwMember(id);
    if(man && gi < 0) return `<button type="button" class="hw-chip${clashT(id) ? " clash" : ""}" data-k="${esc(hwKey(m.name) + " " + hwHira(m.kana))}" ${HW.q && !hwHit(m, HW.q) ? 'style="display:none"' : ""} ${tg ? `onclick="hwPut('${id}')"` : `onclick="toast('先に、入れる班を選んでください')"`} ${clashT(id) ? 'title="前の区分で、この班の人と同じ班でした"' : ""}>${esc(m.name)}</button>`;
    return `<button type="button" class="hw-chip${L ? " lead" : ""}" onclick="hwMoveModal('${id}',${gi})">${L ? '<span class="hw-lb">班長</span>' : ""}${esc(m.name)}</button>`;
  };
  const pool = man ? `<div class="hw-g hw-none hw-pool"><div class="hw-gh">班に入っていない在籍中の人<small>${nohan.length}名</small></div>
      ${tg ? `<p class="hw-to">${ic("forward")}タップすると <b>${esc(tg.han)}班</b>（いま${tg.ids.length}名）に入ります。入れる班は、下の班の枠を押して切り替えます</p>` : `<p class="hw-to">下の「班を足す」で班を作ってください</p>`}
      ${nohan.length > 8 ? `<input class="hw-q" placeholder="名前・ふりがなでしぼりこむ" value="${esc(HW.q || "")}" oninput="hwFilter(this.value)">` : ""}
      <div class="hw-gn">${nohan.map(m => chip(m.id, -1)).join("") || '<span class="muted">全員、班に入りました</span>'}</div>
      ${Object.keys(mates).length && nohan.some(m => clashT(m.id)) ? `<small class="field-note">点線の人は、前の区分でこの班のだれかと同じ班だった人です</small>` : ""}</div>` : "";
  const ordered = g => g.leader && g.ids.includes(g.leader) ? [g.leader].concat(g.ids.filter(x => x !== g.leader)) : g.ids;
  return `<div class="hw-sum">${ic("check")}<b>${HW.groups.length}班・${total}名</b><span class="muted">1班 ${mn === mx ? mn : mn + "〜" + mx}名・班長 ${HW.groups.filter(g => g.leader).length}/${HW.groups.length}班　${man ? "班に入れた人をタップすると、班長にしたり、ほかの班に移したりできます" : "名前をタップすると、班長にしたり、ほかの班に移したりできます"}</span>
      <span class="hw-sum-acts">${HW.mode === "auto" ? `<button class="mini gray" onclick="hwAutoRun()">${ic("refresh")}分け直す</button>` : ""}<button class="mini gray" onclick="hwAddGroup()">${ic("plus")}班を足す</button></span></div>
    ${HW.mode === "auto" && HW.autoNote ? `<p class="muted hw-note">${HW.autoNote}</p>` : ""}
    ${issues}${guessed}${dup}${pool}
    <div class="hw-grid">${HW.groups.map((g, gi) => `<div class="hw-g${man ? " pick" : ""}${man && gi === HW.target ? " tgt" : ""}" ${man ? `onclick="if(!event.target.closest('button,a'))hwTarget(${gi})"` : ""}><div class="hw-gh${g.ids.length && !g.leader ? " nolead" : ""}">${man && gi === HW.target ? `<span class="hw-tgl">入れる先</span>` : ""}${esc(g.han)}班${g.ids.length && !g.leader ? '<em>班長なし</em>' : ""}<small>${g.ids.length}名${g.ids.length ? "" : ` <a href="#" onclick="hwDelGroup(${gi});return false;">消す</a>`}</small></div>
      <div class="hw-gn">${ordered(g).map(id => chip(id, gi)).join("") || '<span class="muted">だれもいません</span>'}</div></div>`).join("")}</div>
    ${!man && nohan.length ? `<div class="hw-g hw-none"><div class="hw-gh">班に入っていない在籍中の人<small>${nohan.length}名</small></div>
      <div class="hw-gn">${nohan.map(m => chip(m.id, -1)).join("")}</div></div>` : ""}`;
}
function hwKeep(){ const b = SH[1] && SH[1].box && SH[1].box.querySelector(".sh-body"); HW.scroll = b ? b.scrollTop : null; }
function hwFix(i, id){
  const x = HW.issues[i]; if(!id) return;
  const g = HW.groups.find(g => g.han === x.han); if(g){ g.ids.push(id); if(x.leader && !g.leader) g.leader = id; }
  HW.issues.splice(i, 1); hwKeep(); hwRender();
}
function hwMoveModal(id, fi){
  const m = hwMember(id), from = fi >= 0 ? HW.groups[fi].han : "", isL = fi >= 0 && HW.groups[fi].leader === id;
  const cur = fi >= 0 && HW.groups[fi].leader && !isL ? hwMember(HW.groups[fi].leader).name : "";
  modal(`<h3>${ic("users")}${esc(m.name)}さん</h3>
    ${fi >= 0 ? `<div class="hw-lead-row"><span>${isL ? `${esc(from)}班の班長です` : cur ? `${esc(from)}班の班長は ${esc(cur)}さん` : `${esc(from)}班には班長がいません`}</span>
      <button type="button" class="mini ${isL ? "gray" : ""}" onclick="hwSetLeader(${fi},'${isL ? "" : id}')">${isL ? "班長から外す" : cur ? "班長を交代する" : "班長にする"}</button></div>` : ""}
    <p class="muted" style="margin-top:${fi >= 0 ? "14px" : "0"}">ほかの班に移すときは、移す先を選んでください。</p>
    <div class="hw-dest">${HW.groups.map((g, gi) => `<button type="button" class="mini ${gi === fi ? "" : "gray"}" ${gi === fi ? "disabled" : ""} onclick="hwMove('${id}',${gi})">${esc(g.han)}班<small>${g.ids.length}名</small></button>`).join("")}</div>
    <p class="muted">「Notionに書き込む」を押すまでは、Notionは変わりません。</p>
    ${from ? `<button class="btn gray" onclick="hwMove('${id}',-1)">班から外す</button>` : ""} <button class="btn gray" onclick="closeModal()">やめる</button>`);
}
function hwSetLeader(gi, id){
  const g = HW.groups[gi]; g.leader = id;
  closeModal(); hwKeep(); hwRender();
  toast(id ? `${hwMember(id).name}さんを${g.han}班の班長にしました` : `${g.han}班の班長を外しました`);
}
function hwMove(id, ti){
  HW.groups.forEach(g => { g.ids = g.ids.filter(x => x !== id); if(g.leader === id) g.leader = ""; });
  const to = ti >= 0 ? HW.groups[ti].han : "";
  if(to) HW.groups[ti].ids.push(id);
  closeModal(); hwKeep(); hwRender();
  toast(to ? `${hwMember(id).name}さんを${to}班に移しました` : `${hwMember(id).name}さんを班から外しました`);
}
// ----- 書き込み -----
function hwConfirm(){
  if(HW.kubun === "new"){
    if(!HW.newName) return toast("新しい区分の名前を入れてください");
    if(!HW.newStart) return toast("新しい区分の適用開始日を入れてください");
    if(HW.info.kubuns.some(k => hwKey(k.name) === hwKey(HW.newName))) return toast(`「${HW.newName}」はもうあります。上の欄で選んでください`);
  }
  const names = new Set(HW.groups.map(g => g.han));
  const old = HW.kubun === "new" ? [] : (HW.info.hans[HW.kubun] || []).filter(h => !names.has(h.han));
  const upd = HW.kubun === "new" ? 0 : HW.groups.filter(g => (HW.info.hans[HW.kubun] || []).some(h => h.han === g.han)).length;
  const total = HW.groups.reduce((n, g) => n + g.ids.length, 0);
  modal(`<h3>${ic("users")}Notionに書き込みますか</h3>
    <ul class="hw-conf">
      <li>区分：<b>${esc(hwKubunName())}</b>${HW.kubun === "new" ? `（新しく作ります・${esc(HW.newStart.replace(/-/g, "/"))}から）` : ""}</li>
      <li>${HW.groups.length}班・${total}名（${upd ? `書き換え ${upd}班・` : ""}新しく作る ${HW.groups.length - upd}班）</li>
      <li>班長：${HW.groups.filter(g => g.leader).length}班で決まっています${HW.groups.some(g => g.ids.length && !g.leader) ? `（班長なし：${HW.groups.filter(g => g.ids.length && !g.leader).map(g => esc(g.han)).join("、")}）` : ""}</li>
      ${HW.issues.length ? `<li>名前が見つからなかった ${HW.issues.length}名は、班に入れません</li>` : ""}
      ${hwNoHan().length ? `<li>班に入っていない在籍中の人が ${hwNoHan().length}名 います（アンケートでは「未所属」になります）</li>` : ""}
    </ul>
    ${old.length ? `<label class="hw-old"><input type="checkbox" id="hwRemove" checked> CSVになかった班（${old.map(h => esc(h.han)).join("、")}）をゴミ箱に移す</label>` : ""}
    <p class="muted">アプリにはすぐ反映し、Notionの班には1分ほどで書き写します。これまでのアンケートの班は、公開したときのまま残ります。</p>
    <button class="btn" id="hwDo" onclick="hwWrite()">書き込む</button> <button class="btn gray" onclick="closeModal()">やめる</button>`);
}
async function hwWrite(){
  const rm = document.getElementById("hwRemove");
  btnBusy(document.getElementById("hwDo"), "書き込んでいます…");
  const kubun = HW.kubun === "new" ? { name: HW.newName, start: HW.newStart } : { id: HW.kubun };
  try {
    const r = await api("apiHanImport", kubun, HW.groups.map(g => ({ han: g.han, memberIds: g.ids, leaderId: g.leader || "" })), !!(rm && rm.checked));
    closeModal();
    toast(`${r.kubunName}の班わけを保存しました（${r.groups}班・班長 ${r.leaders}名）。Notionへは1分ほどで書き写します`);
    hwRefresh();
  } catch(e){
    modal(`<h3>書き込めませんでした</h3><p>${esc(errMsg(e))}</p><p class="muted">もう一度「書き込む」を押すと、そのままやり直せます。</p><button class="btn gray" onclick="hwConfirm()">戻る</button>`);
  }
}
/** 区分の班わけを、そのまま読み込める形（班,名前,班長）のCSVで書き出す */
function hwTemplate(kid){
  kid = kid || HW.kubun;
  const hans = HW.info.hans[kid] || [];
  const q = v => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  const lines = ["班,名前,班長"].concat(hans.flatMap(h => h.memberIds.map(id => HW.info.members.find(m => m.id === id)).filter(Boolean)
    .sort((a, b) => (b.id === h.leaderId) - (a.id === h.leaderId)).map(m => q(h.han) + "," + q(m.name) + "," + (m.id === h.leaderId ? "○" : ""))));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv" }));
  const k = HW.info.kubuns.find(x => x.id === kid);
  a.download = `班わけ_${k ? k.name : hwKubunName()}.csv`; document.body.appendChild(a); a.click(); a.remove();
  toast("CSVのダウンロードを始めました");
}
// ----- 班わけの一覧（区分ごと・適用開始日の新しい順）→ 詳細 → 編集・CSV・まとめて削除 -----
// 【理由】いまどの班わけが入っているかを、編集の画面を開かずに見られるようにする。期間（適用開始日〜次の区分の前日）で並べる。
const hwFmtD = d => d ? String(d).slice(0, 10).replace(/-/g, "/") : "";
/** 区分の期間（適用開始日〜次の区分の適用開始日の前日） */
function hwPeriod(k, ks){
  const later = (ks || HW.info.kubuns).filter(x => x.start && k.start && x.start > k.start).sort((a, b) => a.start.localeCompare(b.start))[0];
  if(!k.start) return "適用開始日なし";
  if(!later) return `${hwFmtD(k.start)} 〜`;
  const e = new Date(later.start + "T00:00:00"); e.setDate(e.getDate() - 1);
  return `${hwFmtD(k.start)} 〜 ${e.getFullYear()}/${String(e.getMonth() + 1).padStart(2, "0")}/${String(e.getDate()).padStart(2, "0")}`;
}
function hwStat(kid){
  const hans = HW.info.hans[kid] || [];
  return { hans: hans.length, people: hans.reduce((n, h) => n + h.memberIds.length, 0), leaders: hans.filter(h => h.leaderId).length };
}
function hwList(){
  HW.groups = null; HW.file = "";
  const ks = HW.info.kubuns.slice().sort((a, b) => String(b.start || "").localeCompare(String(a.start || "")));
  const today = new Date().toISOString().slice(0, 10);
  const card = k => {
    const st = hwStat(k.id), pend = (HW.info.pending || []).includes(k.id), future = k.start && k.start > today;
    return `<button type="button" class="hwl-card${k.active ? " now" : ""}" onclick="hwOpen('${k.id}')">
      <span class="hwl-main"><b>${esc(k.name)}</b>${k.active ? '<span class="hwl-tag now">いま有効</span>' : future ? '<span class="hwl-tag">これから</span>' : ""}${pend ? `<span class="hwl-tag pend">${ic("clock")}Notionに書き写し中</span>` : ""}
        <small>${esc(hwPeriod(k))}</small></span>
      <span class="hwl-num">${st.hans ? `${st.hans}班・${st.people}名<small>班長 ${st.leaders}/${st.hans}</small>` : '<span class="muted">班なし</span>'}</span>${ic("forward")}</button>`;
  };
  const body = `<p class="muted" style="margin-top:0">区分（班替え）ごとの班わけです。適用開始日の新しい順に並んでいます。押すと班の中身を見られ、そこから直す・CSVで書き出す・まとめて削除ができます。</p>
    ${ks.length ? `<div class="hwl">${ks.map(card).join("")}</div>` : `<div class="empty">まだ区分がありません。「新しい班わけを作る」から作ってください。</div>`}
    <small class="field-note">Notionで直接直したときは <a href="#" onclick="hwReload();return false;">Notionから読み直す</a></small>`;
  sheetOpen(1, `${ic("users")}班わけの管理`, body, `<button class="btn" onclick="hwNew()">${ic("plus")}新しい班わけを作る</button> <button class="btn gray" onclick="sheetClose(1)">閉じる</button>`);
}
/** 書き込み・削除のあと、シートを読み直して一覧に戻る */
async function hwRefresh(){
  sheetOpen(1, `${ic("users")}班わけの管理`, `<div class="loading sh-loading">読み込んでいます…</div>`);
  try { HW.info = await api("apiHanInfo"); } catch(e){ toast("読み直せませんでした：" + errMsg(e)); }
  hwList();
}
function hwBack(){ closeModal(); hwList(); }
function hwNew(){
  const empty = HW.info.kubuns.find(k => !(HW.info.hans[k.id] || []).length && k.start && k.start >= new Date().toISOString().slice(0, 10));
  Object.assign(HW, { kubun: empty ? empty.id : "new", newName: "", newStart: "", file: "", mode: "auto", auto: null, man: null, groups: null, issues: [], dup: [], guessed: [], autoNote: "" });
  hwRender();
}
/** 区分の班わけの詳細（班ごとのメンバーと班長） */
function hwOpen(kid){
  const k = HW.info.kubuns.find(x => x.id === kid); if(!k) return;
  const hans = HW.info.hans[kid] || [], st = hwStat(kid);
  const name = id => { const m = HW.info.members.find(x => x.id === id); return m ? m.name : "（退会・不明）"; };
  const grid = hans.length ? `<div class="hw-grid hwd-grid">${hans.map(h => {
      const ids = h.leaderId && h.memberIds.includes(h.leaderId) ? [h.leaderId].concat(h.memberIds.filter(x => x !== h.leaderId)) : h.memberIds;
      return `<div class="hw-g"><div class="hw-gh${h.memberIds.length && !h.leaderId ? " nolead" : ""}">${esc(h.han)}班${h.memberIds.length && !h.leaderId ? "<em>班長なし</em>" : ""}<small>${h.memberIds.length}名</small></div>
        <div class="hw-gn">${ids.map(id => `<span class="hw-chip${id === h.leaderId ? " lead" : ""}">${id === h.leaderId ? '<span class="hw-lb">班長</span>' : ""}${esc(name(id))}</span>`).join("") || '<span class="muted">だれもいません</span>'}</div></div>`;
    }).join("")}</div>` : `<div class="empty">この区分にはまだ班がありません。</div>`;
  modal(`<h3>${ic("users")}${esc(k.name)}の班わけ</h3>
    <div class="hwd-meta"><span>${esc(hwPeriod(k))}</span>${k.active ? '<span class="hwl-tag now">いま有効</span>' : ""}<span>${st.hans}班・${st.people}名・班長 ${st.leaders}/${st.hans}班</span></div>
    ${grid}
    <div class="hwd-acts">
      <button class="btn" onclick="hwEdit('${kid}')">${ic("pencil")}${hans.length ? "この班わけを直す" : "班わけを作る"}</button>
      ${hans.length ? `<button class="btn gray" onclick="hwTemplate('${kid}')">${ic("download")}CSVで書き出す</button>` : ""}
      <button class="btn gray danger" onclick="hwClearAsk('${kid}')">${ic("trash")}${hans.length ? "班をすべて削除" : "区分を削除"}</button>
      <button class="btn gray" onclick="closeModal()">閉じる</button>
    </div>`, { act: `hwKubunEdit('${kid}')`, icon: "pencil", label: "区分の名前と適用開始日を直す" });
}
// ----- 区分の名前と適用開始日を直す（詳細の右上の編集マーク） -----
// 【理由】名前や日付を間違えて作ったときに、区分を消して班わけごと作り直さずに済むようにする（ひろみんの希望）。
//  班数・人数・班長の数は班の中身から数えているので、ここでは直さない（「この班わけを直す」で直す）。
function hwKubunEdit(kid){
  const k = HW.info.kubuns.find(x => x.id === kid); if(!k) return;
  modal(`<h3>${ic("pencil")}${esc(k.name)}の名前と適用開始日</h3>
    <div class="hw-new"><div><label for="hkName">区分の名前</label><input id="hkName" placeholder="例：30期A" value="${esc(k.name)}"></div>
      <div><label for="hkStart">適用開始日</label><input type="date" id="hkStart" value="${esc(String(k.start || "").slice(0, 10))}" oninput="hwKubunNote('${kid}')"></div></div>
    <p class="field-note" id="hkNote"></p>
    <p class="muted">班の中身は変わりません。これまでに公開したアンケートの区分と班も、公開したときのまま残ります。</p>
    <button class="btn" id="hkGo" onclick="hwKubunSave('${kid}')">保存する</button> <button class="btn gray" onclick="hwOpen('${kid}')">やめる</button>`);
  hwKubunNote(kid);
}
/** 入れた日付だと期間がどうなるか、いま有効な区分が替わるかを、保存の前に見せる */
function hwKubunNote(kid){
  const el = document.getElementById("hkNote"), start = document.getElementById("hkStart").value; if(!el) return;
  if(!start){ el.textContent = ""; return; }
  const ks = HW.info.kubuns.map(x => x.id === kid ? Object.assign({}, x, { start }) : x);
  const at = list => list.filter(x => x.start && x.start <= todayStr()).sort((a, b) => b.start.localeCompare(a.start))[0];
  const was = at(HW.info.kubuns), now = at(ks);
  el.innerHTML = `使う期間：${esc(hwPeriod(ks.find(x => x.id === kid), ks))}` +
    (now && (!was || was.id !== now.id) ? `<br><b class="hk-warn">保存すると、いま有効な区分が「${esc(now.name)}」に替わります。これから公開するアンケートは、この区分の班を使います。</b>` : "");
}
async function hwKubunSave(kid){
  const k = HW.info.kubuns.find(x => x.id === kid);
  const name = document.getElementById("hkName").value.trim(), start = document.getElementById("hkStart").value;
  if(!name) return toast("区分の名前を入れてください");
  if(!start) return toast("適用開始日を入れてください");
  const others = HW.info.kubuns.filter(x => x.id !== kid);
  if(name === k.name && start === String(k.start || "").slice(0, 10)) return hwOpen(kid);
  if(name !== k.name && others.some(x => hwKey(x.name) === hwKey(name))) return toast(`「${name}」はもうあります。ほかの名前にしてください`);
  btnBusy(document.getElementById("hkGo"), "保存しています…");
  const done = () => { hwList(); hwOpen(kid); toast(`${name}（${hwFmtD(start)}から）に直しました`); };
  try {
    HW.info.kubuns = (await api("apiKubunUpdate", kid, name, start)).kubuns;
    done();
  } catch(e){
    // 通信が切れただけなら、読み直して直っているか確かめる
    if(e.netLost && await netVerify(async () => {
      const info = await api("apiHanInfo"), x = info.kubuns.find(x => x.id === kid);
      if(!x || x.name !== name || String(x.start).slice(0, 10) !== start) return false;
      HW.info = info; return true;
    }, "保存")) return done();
    modal(`<h3>${ic("pencil")}保存できませんでした</h3>${e.netLost ? netNotFoundHtml("保存") : `<p>${esc(errMsg(e))}</p>`}<button class="btn gray" onclick="hwKubunEdit('${kid}')">戻る</button>`);
  }
}
function hwEdit(kid){
  closeModal();
  const has = (HW.info.hans[kid] || []).length;
  Object.assign(HW, { kubun: kid, mode: has ? "edit" : "auto", auto: null, man: null, file: "", issues: [], dup: [], guessed: [], autoNote: "" });
  if(has) hwFromCurrent(); else { HW.groups = null; hwRender(); }
}
function hwClearAsk(kid){
  const k = HW.info.kubuns.find(x => x.id === kid), st = hwStat(kid);
  modal(`<h3>${ic("trash")}${esc(k.name)}の班を削除しますか</h3>
    <p>${st.hans ? `${st.hans}班（${st.people}名ぶん）をまとめて削除します。` : "この区分には班がありません。"}アプリからはすぐ消え、Notionの班DBでは1分ほどでゴミ箱に移します（Notionのゴミ箱から30日以内なら戻せます）。</p>
    <p class="muted">これまでのアンケートの班は、公開したときのまま残ります。</p>
    ${k.active ? `<p class="muted">「${esc(k.name)}」はいま有効な区分なので、区分そのものは残します。</p>`
      : `<label class="hw-old"><input type="checkbox" id="hwKubunToo" ${st.hans ? "" : "checked"}> 区分（${esc(k.name)}）もゴミ箱に移す（テストで作った区分など）</label>`}
    <button class="btn danger" id="hwClr" onclick="hwClear('${kid}')">削除する</button> <button class="btn gray" onclick="hwOpen('${kid}')">やめる</button>`);
}
async function hwClear(kid){
  const too = document.getElementById("hwKubunToo");
  btnBusy(document.getElementById("hwClr"), "削除しています…");
  try {
    const r = await api("apiHanClear", kid, !!(too && too.checked));
    closeModal();
    toast(`${r.kubunName}の班を${r.removed}班削除しました${r.kubunRemoved ? "（区分も削除）" : ""}。Notionへは1分ほどで反映します`);
    hwRefresh();
  } catch(e){
    modal(`<h3>削除できませんでした</h3><p>${esc(errMsg(e))}</p><button class="btn gray" onclick="hwOpen('${kid}')">戻る</button>`);
  }
}
// ----- アプリで班を分ける（人数をそろえ、前の区分で同じ班だった人をなるべく離す） -----
/** 前の区分（いま選んでいる区分より前で、班があるいちばん新しいもの） */
function hwPrevKubun(){
  const cur = HW.info.kubuns.find(k => k.id === HW.kubun);
  const start = HW.kubun === "new" ? (HW.newStart || "9999") : (cur ? cur.start || "9999" : "9999");
  return HW.info.kubuns.find(k => k.id !== HW.kubun && (HW.info.hans[k.id] || []).length && String(k.start || "") <= start) || null;
}
/** 班名の頭の文字（区分記号、なければ区分名の最後の英字） */
function hwPrefix(){
  const k = HW.info.kubuns.find(x => x.id === HW.kubun);
  const m = (k && k.mark) || (String(hwKubunName()).normalize("NFKC").match(/([A-Za-z])$/) || [])[1] || "";
  return m.toUpperCase();
}
function hwAutoHtml(){
  if(!HW.auto){
    const n = HW.info.members.length, cnt = (HW.info.hans[HW.kubun] || []).length;
    HW.auto = { count: cnt || Math.max(1, Math.round(n / 6)), prefix: hwPrefix(), apart: true };
  }
  const a = HW.auto, n = HW.info.members.length, prev = hwPrevKubun();
  const per = a.count > 0 ? (n % a.count ? `${Math.floor(n / a.count)}〜${Math.ceil(n / a.count)}` : n / a.count) : "-";
  return `<div class="hw-auto">
    <div class="hw-new"><div><label>班の数</label><input type="number" min="1" max="${n}" value="${a.count}" oninput="HW.auto.count=Math.max(1,parseInt(this.value)||1);hwAutoInfo()"></div>
      <div><label>班名の頭の文字</label><input value="${esc(a.prefix)}" maxlength="4" placeholder="例：A（A01、A02…）" oninput="HW.auto.prefix=this.value.trim()"></div></div>
    <small class="field-note" id="hwAutoInfo">在籍中 ${n}名 → 1班 ${per}名</small>
    ${prev ? `<label class="hw-old"><input type="checkbox" ${a.apart ? "checked" : ""} onchange="HW.auto.apart=this.checked"> 前の区分（${esc(prev.name)}）で同じ班だった人を、なるべく別の班にする</label>` : ""}
    <button class="btn" onclick="hwAutoRun()">${ic("users")}自動で分ける</button>
  </div>`;
}
function hwAutoInfo(){
  const n = HW.info.members.length, c = HW.auto.count, el = document.getElementById("hwAutoInfo");
  if(el) el.textContent = `在籍中 ${n}名 → 1班 ${n % c ? `${Math.floor(n / c)}〜${Math.ceil(n / c)}` : n / c}名`;
}
function hwShuffle(a){ for(let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
/** 自動で分ける。人数の差は1人まで。前の区分で同じ班だった組を、何度か試していちばん少ない分け方にする */
function hwAutoRun(){
  const a = HW.auto, ids = HW.info.members.map(m => m.id), n = ids.length, k = Math.min(a.count, n);
  if(!n) return toast("在籍中のメンバーがいません");
  const prev = a.apart ? hwPrevKubun() : null;
  const mates = {};
  if(prev) (HW.info.hans[prev.id] || []).forEach(h => h.memberIds.forEach(x => { mates[x] = mates[x] || new Set(); h.memberIds.forEach(y => { if(x !== y) mates[x].add(y); }); }));
  const clash = (x, g) => g.reduce((c, y) => c + (mates[x] && mates[x].has(y) ? 1 : 0), 0);
  const score = gs => gs.reduce((t, g) => t + g.reduce((c, x, i) => c + g.slice(i + 1).filter(y => mates[x] && mates[x].has(y)).length, 0), 0);
  const cap = Math.ceil(n / k), big = n % k || k;
  let best = null, bestScore = Infinity;
  for(let t = 0; t < (prev ? 40 : 1); t++){
    const gs = Array.from({ length: k }, () => []); let bigUsed = 0;
    hwShuffle(ids.slice()).forEach(x => {
      const ok = gs.map((g, i) => i).filter(i => gs[i].length < cap - 1 || (gs[i].length === cap - 1 && bigUsed < big));
      ok.sort((i, j) => clash(x, gs[i]) - clash(x, gs[j]) || gs[i].length - gs[j].length || Math.random() - .5);
      const g = gs[ok[0]]; if(g.length === cap - 1) bigUsed++; g.push(x);
    });
    // 入れ替えて、ぶつかる組を減らす
    if(prev) for(let r = 0; r < 3000; r++){
      const i = Math.floor(Math.random() * k), j = Math.floor(Math.random() * k); if(i === j || !gs[i].length || !gs[j].length) continue;
      const p = Math.floor(Math.random() * gs[i].length), q = Math.floor(Math.random() * gs[j].length), x = gs[i][p], y = gs[j][q];
      const oi = gs[i].filter((_, z) => z !== p), oj = gs[j].filter((_, z) => z !== q);
      if(clash(y, oi) + clash(x, oj) < clash(x, oi) + clash(y, oj)){ gs[i][p] = y; gs[j][q] = x; }
    }
    const sc = score(gs); if(sc < bestScore){ best = gs; bestScore = sc; }
    if(sc === 0) break;
  }
  const name = i => (a.prefix || "") + String(i + 1).padStart(2, "0");
  HW.groups = best.map((g, i) => ({ han: name(i), leader: "", ids: g.sort((x, y) => String(hwMember(x).kana || hwMember(x).name).localeCompare(String(hwMember(y).kana || hwMember(y).name), "ja")) }));
  HW.issues = []; HW.dup = []; HW.guessed = [];
  HW.autoNote = prev ? (bestScore ? `前の区分（${esc(prev.name)}）で同じ班だった組み合わせが ${bestScore}組 残っています（班の数が前と近いと、全員を離しきれないことがあります）。気になるときは「分け直す」か、名前をタップして移してください。班長は、名前をタップして決めてください。` : `前の区分（${esc(prev.name)}）で同じ班だった人は、全員別の班になりました。班長は、名前をタップして決めてください。`) : "班長は、名前をタップして決めてください。";
  hwKeep(); hwRender();
}
// ----- 手で作る（空の班を作って、入れる班を選び、名前をタップして1人ずつ入れる） -----
function hwManualHtml(){
  const n = HW.info.members.length;
  if(!HW.man) HW.man = { count: (HW.info.hans[HW.kubun] || []).length || Math.max(1, Math.round(n / 6)), prefix: hwPrefix() };
  const m = HW.man;
  return `<div class="hw-auto">
    <div class="hw-new"><div><label>班の数</label><input type="number" min="1" max="${n}" value="${m.count}" oninput="HW.man.count=Math.max(1,parseInt(this.value)||1)"></div>
      <div><label>班名の頭の文字</label><input value="${esc(m.prefix)}" maxlength="4" placeholder="例：A（A01、A02…）" oninput="HW.man.prefix=this.value.trim()"></div></div>
    <small class="field-note">空の班を作ってから、入れる班を選び、名前をタップして1人ずつ入れていきます。班はあとから足したり消したりできます。</small>
    <button class="btn" onclick="hwManualStart()">${ic("plus")}空の班を作る</button>
  </div>`;
}
function hwManualStart(){
  if(HW.groups && HW.groups.some(g => g.ids.length)) return modal(`<h3>${ic("users")}いまの案を消して作り直しますか</h3><p>画面にある班わけの案は消えて、空の班から作り直します（Notionは変わりません）。</p>
    <button class="btn" onclick="closeModal();hwManualMake()">作り直す</button> <button class="btn gray" onclick="closeModal()">やめる</button>`);
  hwManualMake();
}
function hwManualMake(){
  const m = HW.man;
  HW.groups = Array.from({ length: m.count }, (_, i) => ({ han: (m.prefix || "") + String(i + 1).padStart(2, "0"), ids: [], leader: "" }));
  HW.target = 0; HW.q = ""; HW.issues = []; HW.dup = []; HW.guessed = []; HW.autoNote = "";
  hwRender();
}
function hwTarget(gi){ HW.target = gi; hwKeep(); hwRender(); }
function hwPut(id){
  const g = HW.groups[HW.target]; if(!g) return;
  HW.groups.forEach(x => { x.ids = x.ids.filter(y => y !== id); });
  g.ids.push(id); hwKeep(); hwRender();
}
const hwHit = (m, q) => { const k = hwKey(q), h = hwHira(q); return !k || hwKey(m.name).includes(k) || (h && hwHira(m.kana).includes(h)); };
/** しぼりこみは、打つたびに画面を作り直さず表示だけ切り替える（日本語の変換が途切れないように） */
function hwFilter(v){
  HW.q = v;
  document.querySelectorAll(".hw-pool .hw-chip").forEach(b => { const m = hwMember(b.getAttribute("onclick").match(/'([^']+)'/)[1]); b.style.display = hwHit(m, v) ? "" : "none"; });
}
/** 前の区分で同じ班だった人の組 { メンバーID: Set(同じ班だった人) } */
function hwMates(){
  const prev = hwPrevKubun(), mates = {};
  if(prev) (HW.info.hans[prev.id] || []).forEach(h => h.memberIds.forEach(x => { mates[x] = mates[x] || new Set(); h.memberIds.forEach(y => { if(x !== y) mates[x].add(y); }); }));
  return mates;
}
function hwFromCurrent(){
  HW.groups = (HW.info.hans[HW.kubun] || []).map(h => ({ han: h.han, ids: h.memberIds.filter(id => HW.info.members.some(m => m.id === id)), leader: h.leaderId || "" }));
  HW.issues = []; HW.dup = []; HW.guessed = []; HW.autoNote = ""; hwRender();
}
function hwAddGroup(){
  const used = new Set(HW.groups.map(g => g.han)), pre = (HW.mode === "manual" && HW.man ? HW.man.prefix : HW.auto && HW.auto.prefix) || hwPrefix();
  let i = HW.groups.length + 1, nm; do { nm = pre + String(i++).padStart(2, "0"); } while(used.has(nm));
  HW.groups.push({ han: nm, ids: [], leader: "" });
  if(HW.mode === "manual") HW.target = HW.groups.length - 1;
  hwKeep(); hwRender(); toast(HW.mode === "manual" ? `${nm}班を足しました。入れる先を${nm}班にしています` : `${nm}班を足しました。名前をタップして移してください`);
}
function hwDelGroup(i){ HW.groups.splice(i, 1); if(HW.target > i || HW.target >= HW.groups.length) HW.target = Math.max(0, (HW.target || 0) - 1); hwKeep(); hwRender(); }
// ----- 回答状況のタイルを押したら、そのアンケートの一覧をポップアップで出す -----
// 一覧のカードを押すと回答一覧に切り替わり、それを閉じると元の一覧のポップアップに戻る。
let TILE_KIND = null, TILE_BACK = null;
function openTileList(kind){
  TILE_KIND = kind;
  const open = DATA.filter(s => inTab(s) && s.status === "受付中");
  const rows = (kind === "notall" ? open.filter(s => !s.optional && s.total > 0 && s.answered < s.total) : open)
    .slice().sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)));
  const title = kind === "notall" ? `${ic("clock")}未回答者がいるアンケート` : `${ic("inbox")}受付中のアンケート`;
  const note = kind === "notall" ? "まだ全員が答えていない受付中のアンケートです。締め切りが近い順に並んでいます。" : "いま回答を受け付けているアンケートです。締め切りが近い順に並んでいます。";
  const body = `<div class="tile-pop"><p class="muted" style="margin-top:0">${note}${tab === "all" ? "" : `（${tab === "none" ? "役職が未設定" : esc(roleName(tab))}のみ）`}　カードを押すと回答一覧を開きます。</p>
    ${rows.length ? `<div class="list">${rows.map(rowHtml).join("")}</div>` : `<div class="empty">${kind === "notall" ? "未回答者がいるアンケートはありません" : "受付中のアンケートはありません"}</div>`}</div>`;
  sheetOpen(1, `${title}<span class="cnt">（${rows.length}件）</span>`, body, "", () => { TILE_KIND = null; });
}
// ----- 回答の詳細（回答一覧のいちばん下。1人1行のカード、押すとその人の答えを全部出す） -----
let showResp = true, RESP_Q = "";
function respPanelHtml(m, id){
  const btns = respBtns(id);
  if(!m.responses) return `<div class="panel"><h2>回答の詳細</h2><p class="muted">「作り直す」を押すと表示されます。</p>${btns}</div>`;
  const list = m.responses, n = list.length;
  return `<div class="panel fold resp"><details ${showResp ? "open" : ""} ontoggle="showResp=this.open"><summary><span class="sl">${ic("file")}回答の詳細<span class="cnt">（${n}件）</span></span></summary><div class="in">
    ${n > 8 ? `<div class="search resp-q">${ic("search")}<input type="search" placeholder="名前・班・答えで探す" value="${esc(RESP_Q)}" oninput="RESP_Q=this.value;respFilter()"></div>` : ""}
    ${n ? `<p class="muted" style="margin-top:0">新しい回答が上です。押すと、その方の答えをすべて見られます。</p><div class="list resp-list">${list.map((r, i) => respCardHtml(r, i)).join("")}</div><div class="empty resp-none" hidden>条件に合う回答はありません</div>` : `<div class="empty">まだ回答はありません</div>`}
    ${btns}
  </div></details></div>`;
}
function respCardHtml(r, i){
  const who = r.han && SUM.unit !== "班ごと" ? `<span class="resp-han">${esc(r.han)}</span>` : "";
  const title = SUM.unit === "班ごと" ? `${esc(r.han || "")}班<small>（${esc(r.name)}さんが回答）</small>` : `${who}${esc(r.name)}`;
  const hay = [r.label, r.name, r.han].concat((r.items || []).map(x => x.a)).join(" ").toLowerCase();
  return `<div class="li resp-card" role="button" tabindex="0" data-q="${esc(hay)}" onclick="respOpen(${i})" onkeydown="if(event.key==='Enter')respOpen(${i})">
    <div class="resp-name">${title}${r.kind === "リスト外" ? '<span class="guest">リスト外</span>' : ""}${r.edited ? '<span class="resp-ed">修正済み</span>' : ""}</div>
    <div class="resp-at">${r.at ? fmt(r.at) : ""}</div><span class="resp-go">${ic("forward")}</span></div>`;
}
function respFilter(){
  const q = RESP_Q.trim().toLowerCase();
  let shown = 0;
  document.querySelectorAll(".resp-card").forEach(el => { const ok = !q || el.dataset.q.includes(q); el.hidden = !ok; if(ok) shown++; });
  const none = document.querySelector(".resp-none"); if(none) none.hidden = shown > 0;
}
function respOpen(i){
  const r = SUM && SUM.responses && SUM.responses[i]; if(!r) return;
  const head = SUM.unit === "班ごと" ? `${esc(r.han || "")}班（${esc(r.name)}さん）` : `${r.han ? esc(r.han) + "｜" : ""}${esc(r.name)}さん`;
  modal(`<h3>${ic("file")}${head}の回答</h3>
    <p class="muted" style="margin-top:0">${r.at ? `回答日時 ${fmt(r.at)}` : ""}${r.edited ? "　・修正済み（最新の内容）" : ""}${r.kind === "リスト外" ? "　・リスト外の回答" : ""}</p>
    ${(r.items || []).length ? `<div class="resp-qa">${r.items.map(x => `<div class="resp-row"><div class="resp-qt">${esc(x.q)}</div><div class="resp-av${x.a === "（未記入）" ? " muted" : ""}">${esc(x.a).replace(/\n/g, "<br>")}</div></div>`).join("")}</div>` : `<div class="empty">お名前以外の質問はありません</div>`}
    <div>${i > 0 ? `<button class="btn gray" onclick="respOpen(${i - 1})">${ic("back")}前の回答</button>` : ""}${i < SUM.responses.length - 1 ? ` <button class="btn gray" onclick="respOpen(${i + 1})">次の回答${ic("forward")}</button>` : ""} <button class="btn gray" onclick="closeModal()">閉じる</button></div>`);
}
load();

// ----- デモ（FLAPUP版を商談で使うとき） -----
// 【理由】商談で相手に触ってもらうと、アンケートが増えて散らかる。商談のあとは、アンケートを全部消して
//  見せる用の4件を作り直す（全部入れ替える。2026/12/14 ひろみんの指定）。config.js の demo: true のときだけメニューに出る
function demoResetModal(){
  modal(`<h3 style="margin-top:0">${ic("refresh")}デモを最初の状態に戻す</h3>
    <p>今あるアンケートを<b>すべて削除</b>して（Googleフォームもゴミ箱に移ります）、見せる用のアンケート4件を作り直します。</p>
    <p class="muted">フォームを1件ずつ作って回答を入れるため、5分ほどかかります。終わるまでこの画面を閉じないでください。</p>
    <button class="btn danger" onclick="demoReset()">${ic("refresh")}戻す</button> <button class="btn gray" onclick="closeModal()">やめる</button>`);
}
async function demoReset(){
  const names = ["1月定例会の出欠確認", "12月定例会の振り返り（班ごと）", "忘年会の希望調査", "2月の勉強会テーマ募集"];
  const step = t => modal(`<div class="loading">${esc(t)}</div>`);
  const fails = [];
  try {
    step("今あるアンケートを削除しています…");
    await api("apiDemoReset");
  } catch(e){ toast("削除できませんでした：" + errMsg(e)); closeModal(); return; }
  for(let i = 0; i < names.length; i++){
    step(`見せる用のアンケートを作っています（${i + 1}/${names.length}）：${names[i]}`);
    try { await api("apiSeedDemo", i, CUR_KI); } catch(e){ fails.push(names[i] + "（" + errMsg(e) + "）"); }
  }
  closeModal();
  await load();
  toast(fails.length ? "作れなかったもの：" + fails.join("、") : "デモを最初の状態に戻しました");
}
