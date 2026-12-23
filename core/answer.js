// ===== 回答する人の画面 =====
// 選んだ名前はこの端末に覚えておき、次からは一覧をすぐに出す
// 前回の一覧と名前の一覧もこの端末に保存しておき、開いた瞬間はそれを出して、裏で最新に差し替える
const ME_KEY = "surveyMe", MEMBERS_KEY = "surveyMembers";
const store = {
  get(k){ try { return JSON.parse(localStorage.getItem(k) || "null"); } catch(e){ return null; } },
  set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} },
  del(k){ try { localStorage.removeItem(k); } catch(e){} },
};
const me = () => store.get(ME_KEY);
const listKey = () => "surveyList:" + me().id;
let updating = false;
const ROWS = [["あ","あいうえお"],["か","かきくけこがぎぐげご"],["さ","さしすせそざじずぜぞ"],["た","たちつてとだぢづでど"],
  ["な","なにぬねの"],["は","はひふへほばびぶべぼぱぴぷぺぽ"],["ま","まみむめも"],["や","やゆよ"],["ら","らりるれろ"],["わ","わをん"]];
let DATA = [];
let showPast = false;

/** 名前を選ぶ画面 */
async function renderPick(){
  const app = document.getElementById("app");
  const cached = store.get(MEMBERS_KEY);
  if(cached) showPick(cached); else app.innerHTML = `<div class="loading">名前の一覧を読み込み中…</div>`;
  try {
    const ms = await call("apiMembers");
    store.set(MEMBERS_KEY, ms);
    const q = document.getElementById("whoQ");
    if(q && q.value){ window._members = ms; return; } // 入力している途中なら画面は差し替えない（候補だけ新しくする）
    showPick(ms);
  } catch(e) { if(!cached) app.innerHTML = `<div class="empty">読み込みに失敗しました：${esc(errMsg(e))}<br><br><button class="btn" onclick="renderPick()">もう一度読み込む</button></div>`; }
}
/** 名前を入れると候補が出る欄を出す（ひらがな・カタカナ・漢字のどれで入れても探せる） */
let PICKED = null;
function showPick(ms){
  const app = document.getElementById("app");
  window._members = ms; PICKED = null;
  app.innerHTML = `<div class="hello">ようこそ<small>はじめに、一覧からお名前を選ぶか、お名前を入れて候補から選んでください。次回からは自動で表示されます。</small></div>
    <div class="panel pick">
      <label for="whoQ">お名前</label>
      <div class="combo">
        <input id="whoQ" type="text" placeholder="例：やまだ・山田" autocomplete="off" autocapitalize="off" spellcheck="false"
          role="combobox" aria-expanded="false" aria-controls="whoList" aria-autocomplete="list"
          oninput="whoInput()" onkeydown="whoKey(event)" oncompositionstart="WHO_IME=true" oncompositionend="setTimeout(()=>{WHO_IME=false},30)" onfocus="whoInput()" onclick="whoInput()">
        <button type="button" class="combo-btn" aria-label="名前の一覧を開く" onmousedown="event.preventDefault()" onclick="whoToggle()">${ic("down")}</button>
        <ul id="whoList" class="sugg" role="listbox" hidden></ul>
      </div>
      <p id="whoMsg" class="muted pick-msg">一覧から選ぶか、名字の読みを入れて絞り込んでください</p>
      <button class="btn" id="pickBtn" onclick="pickMe()" disabled>決定</button>
    </div>`;
}
/** 探しやすいように文字をそろえる（全角・半角、カタカナ→ひらがな、空白を除く） */
function normName(t){
  return String(t || "").normalize("NFKC").toLowerCase().replace(/[\s\u3000]/g, "")
    .replace(/[\u30a1-\u30f6]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}
let WHO_HL = -1, WHO_HITS = [];
function whoInput(){
  const q = normName(document.getElementById("whoQ").value);
  const list = document.getElementById("whoList"), msg = document.getElementById("whoMsg");
  const ms = window._members || [];
  // 入力が選んだ名前から変わったら、選び直してもらう
  if(PICKED && document.getElementById("whoQ").value !== PICKED.name) setPicked(null);
  const kanaKey = m => String(m.kana || m.name);
  let groups;
  if(!q || (PICKED && document.getElementById("whoQ").value === PICKED.name)){
    // 何も入れていないときは、全員を「あ行・か行…」に分けて出す（選択肢として選べる）
    const all = ms.slice().sort((a, b) => kanaKey(a).localeCompare(kanaKey(b), "ja"));
    groups = ROWS.map(([label, chars]) => [label + "行", all.filter(m => chars.includes(normName(m.kana)[0]))]).filter(g => g[1].length);
    const rest = all.filter(m => !ROWS.some(([, chars]) => chars.includes(normName(m.kana)[0])));
    if(rest.length) groups.push(["その他", rest]);
  } else {
    const score = m => {
      const n = normName(m.name), k = normName(m.kana);
      if(k.startsWith(q) || n.startsWith(q)) return 0;
      if(k.includes(q) || n.includes(q)) return 1;
      return -1;
    };
    const hits = ms.map(m => ({ m: m, sc: score(m) })).filter(x => x.sc >= 0)
      .sort((a, b) => a.sc - b.sc || kanaKey(a.m).localeCompare(kanaKey(b.m), "ja")).slice(0, 8).map(x => x.m);
    groups = hits.length ? [["", hits]] : [];
  }
  WHO_HITS = [].concat.apply([], groups.map(g => g[1]));
  WHO_HL = q && WHO_HITS.length === 1 ? 0 : -1;
  if(!WHO_HITS.length){
    list.hidden = true; msg.textContent = q ? "見つかりません。ひらがなで名字の読みを入れてみてください" : "名前の一覧を読み込めませんでした";
    return;
  }
  if(!PICKED) msg.textContent = q ? "候補から自分の名前を選んでください" : "一覧から選ぶか、名字の読みを入れて絞り込んでください";
  let i = 0;
  list.innerHTML = groups.map(([label, arr]) => (label ? `<li class="grp" role="presentation">${esc(label)}</li>` : "")
    + arr.map(m => { const k = i++; return `<li role="option" id="who_${k}" class="${k === WHO_HL ? "hl" : ""}${PICKED && PICKED.id === m.id ? " sel" : ""}" onmousedown="event.preventDefault()" onclick="whoChoose(${k})">${esc(m.name)}${m.kana ? `<small>${esc(m.kana)}</small>` : ""}</li>`; }).join("")).join("");
  list.hidden = false;
  document.getElementById("whoQ").setAttribute("aria-expanded", "true");
}
/** 右の▼：一覧を開く・閉じる */
function whoToggle(){
  const list = document.getElementById("whoList");
  if(!list.hidden){ list.hidden = true; return; }
  document.getElementById("whoQ").focus();
  whoInput();
}
let WHO_IME = false; // 日本語入力の変換中か（変換を決める Enter で名前を選ばないため）
function whoKey(e){
  // 変換を決めるための Enter・矢印は、日本語入力に任せる（ここで名前を選ぶと「松本 裕美松本」のように文字が重なる）
  if(e.isComposing || e.keyCode === 229 || WHO_IME) return;
  const list = document.getElementById("whoList");
  if(e.key === "ArrowDown" || e.key === "ArrowUp"){
    if(list.hidden || !WHO_HITS.length) return;
    e.preventDefault();
    WHO_HL = (WHO_HL + (e.key === "ArrowDown" ? 1 : -1) + WHO_HITS.length) % WHO_HITS.length;
    list.querySelectorAll('[role="option"]').forEach((li, i) => li.classList.toggle("hl", i === WHO_HL));
    const cur = document.getElementById("who_" + WHO_HL); if(cur) cur.scrollIntoView({ block: "nearest" });
  } else if(e.key === "Enter"){
    e.preventDefault();
    if(!list.hidden && WHO_HL >= 0) whoChoose(WHO_HL);
    else if(PICKED) pickMe();
  } else if(e.key === "Escape"){ list.hidden = true; }
}
function whoChoose(i){
  const m = WHO_HITS[i]; if(!m) return;
  document.getElementById("whoQ").value = m.name;
  setPicked(m);
  const list = document.getElementById("whoList"); list.hidden = true;
  document.getElementById("whoQ").setAttribute("aria-expanded", "false");
}
function setPicked(m){
  PICKED = m;
  const b = document.getElementById("pickBtn"), msg = document.getElementById("whoMsg");
  if(b) b.disabled = !m;
  if(msg && m) msg.textContent = `「${m.name}」さんで決定します`;
}
document.addEventListener("click", e => { const l = document.getElementById("whoList"); if(l && !e.target.closest(".combo")) l.hidden = true; });
function pickMe(){
  const m = PICKED;
  if(!m){ toast("お名前を入れて、候補から選んでください"); return; }
  store.set(ME_KEY, { id: m.id, name: m.name });
  btnBusy(document.getElementById("pickBtn"), "読み込み中…");
  DATA = [];
  load();
}
function changeMe(){ store.del(ME_KEY); DATA = []; document.body.classList.remove("pc-layout"); renderPick(); }

/** 開閉できるパネルの状態（最初は開いておく。閉じた状態は端末に覚える） */
const foldOpen = k => store.get("surveyFold_" + k) !== false;
const foldSet = (k, v) => store.set("surveyFold_" + k, v);

/** PC（幅1000px以上）は左のメニューで画面を切り替える（todo・done・past）。選んだ画面は端末に覚える */
const ASEC_KEY = "surveyAnsSec";
let aSec = store.get(ASEC_KEY) || "todo";
const PC_MQ = matchMedia("(min-width:1000px)");
const isPC = () => PC_MQ.matches;
PC_MQ.addEventListener("change", () => { if(me() && DATA.length) render(); else document.body.classList.remove("pc-layout"); });
function setASec(k){ aSec = k; store.set(ASEC_KEY, k); render(); window.scrollTo(0, 0); }

/** 一覧を読み込む */
async function load(){
  if(!me()) return renderPick();
  const app = document.getElementById("app");
  if(!DATA.length){ const c = store.get(listKey()); if(c) DATA = c; }
  updating = true;
  if(DATA.length) render(); else app.innerHTML = `<div class="loading">読み込み中…</div>`;
  try {
    DATA = await call("apiMySurveys", me().id);
    store.set(listKey(), DATA);
    updating = false; render();
  } catch(e) {
    updating = false;
    if(DATA.length){ render(); toast("最新の情報を読み込めませんでした。少し待ってから上の帯を押してください"); }
    else app.innerHTML = `<div class="empty">読み込みに失敗しました：${esc(errMsg(e))}<br><br><button class="btn" onclick="load()">もう一度読み込む</button></div>`;
  }
}

const byDl = (a, b) => String(a.deadline).localeCompare(String(b.deadline));
/** 回答した日時が新しい順 */
const byAnsweredDesc = (a, b) => String(b.answeredAt).localeCompare(String(a.answeredAt));
/** 役職のタグ（どの役職からのアンケートか） */
const roleTag = s => s.roleName ? `<span class="role">${esc(s.roleName)}</span>` : "";
/** タイトルの下に出す補足（役職のタグ、班ごとなら「A01班として」など） */
function sub(s){
  let text = "";
  const missed = s.status === "締め切り" && s.state === "未回答";
  if(s.unit === "班ごと" && missed){
    text = `${esc(s.han)}班として回答するアンケートでした`;
  } else if(s.unit === "班ごと"){
    text = s.state === "回答済み" ? `${esc(s.han)}班として回答済み（${esc(s.answeredBy)}さんが回答）`
      : `${esc(s.han)}班として回答します（班の誰か1人が答えればOK）`;
  }
  const lock = s.secret && !missed ? `<span class="secret-note">${ic("lock")}回答は管理者だけが見られます</span>` : "";
  return (s.roleName || text || lock) ? `<small>${roleTag(s)}${text}${lock}</small>` : "";
}
function render(){
  const list = DATA.filter(s => s.state !== "対象外（退会）");
  // 回答が任意のアンケートは「まだ答えていない」に入れず、別の欄に出す。締め切り後に答えていなくても「未回答」にしない
  const todo = list.filter(s => s.status === "受付中" && s.state === "未回答" && !s.optional).sort(byDl);
  const opt = list.filter(s => s.status === "受付中" && s.state === "未回答" && s.optional).sort(byDl);
  const doneOpen = list.filter(s => s.status === "受付中" && s.state === "回答済み").sort(byAnsweredDesc);
  const past = list.filter(s => s.status === "締め切り" && (s.state === "回答済み" || (s.state === "未回答" && !s.optional)));
  const pastMiss = past.filter(s => s.state === "未回答").length;
  const first = me().name.split(/[\s　]/)[0];
  // カード全体を押して開く（ボタンは置かない）。回答が見られるものは「回答を見る」（中に「修正する」）、非表示のものは「答え直す」
  const tapAttr = fn => ` role="button" tabindex="0" onclick="${fn}" onkeydown="if(event.key==='Enter'){${fn}}"`;
  const go = `<span class="go" aria-hidden="true">${ic("forward")}</span>`;
  const row = (s, open) => { const fn = s.secret ? (open && s.formUrl ? `redoMine('${s.id}')` : "") : `cardView(event,'${s.id}')`; return `<div class="li r3${fn ? " tap" : ""}"${fn ? tapAttr(fn) : ""}>
      <div class="t">${esc(s.title)}${sub(s)}</div>
      <div class="dl">締め切り ${fmtDl(s.deadline)}${open ? leftHtml(s.deadline) : ""}</div>
      <div class="at">回答 ${fmt(s.answeredAt)}${s.edited ? '<span class="edited">修正済み</span>' : ""}</div>
      <div class="acts">${fn ? go : ""}</div></div>`; };

  const pc = isPC();
  const on = k => !pc || k === aSec;          // PCは左のメニューで選んだ画面だけ出す
  const op = k => pc || foldOpen(k);           // PCは開いたまま出す
  if(aSec === "opt" && !opt.length) aSec = "todo";
  const secName = { todo: "まだ答えていないアンケート", opt: "答えてもいいアンケート", done: "回答済み・締め切り前", past: "締め切り済み" }[aSec];
  const side = pc ? `<aside class="adm-side">
      <div class="side-me"><b>${esc(me().name)}さん</b><small>あなたではない場合は <a href="#" onclick="changeMe();return false;">名前を選び直す</a></small></div>
      <nav class="side-nav">
        ${[["todo", "pencil", "まだ答えていない", todo.length]].concat(opt.length ? [["opt", "comment", "答えてもいい（任意）", opt.length]] : [], [["done", "check", "回答済み・締め切り前", doneOpen.length], ["past", "lock", "締め切り済み", past.length]]).map(x =>
          `<button class="side-item${aSec === x[0] ? " on" : ""}" onclick="setASec('${x[0]}')">${ic(x[1])}<span>${x[2]}</span><small>${x[3]}</small></button>`).join("")}
      </nav>
    </aside>` : "";
  let h = (pc ? `<div class="adm-wrap">${side}<div class="adm-main"><div class="hello">${esc(secName)}${updating ? '<small><span class="muted">最新の情報を確認中…</span></small>' : ""}</div>` : `<div class="hello">こんにちは ${esc(first)}さん
    <small>あなたではない場合は <a href="#" onclick="changeMe();return false;">名前を選び直す</a>${updating ? '　<span class="muted">最新の情報を確認中…</span>' : ""}</small></div>`);
  if(on("todo")){ h += `
    <div class="panel fold"><details ${op("todo") ? "open" : ""} ontoggle="foldSet('todo',this.open)"><summary><span class="sl">${ic("pencil")}まだ答えていないアンケート<span class="cnt">（${todo.length}件）</span></span></summary><div class="in">`;
  h += todo.length ? `<p class="sec-note">締め切りが近い順に並んでいます。押すと回答のフォームが開きます</p><div class="list">` + todo.map(s => `<div class="li r1 tap"${tapAttr(`answer('${s.id}')`)}>
      <div class="t">${esc(s.title)}${sub(s)}</div>
      <div class="dl">締め切り ${fmtDl(s.deadline)}${leftHtml(s.deadline)}</div>
      <div class="acts">${go}</div></div>`).join("") + `</div>`
    : `<div class="empty">すべて回答済みです。ありがとうございます！</div>`;
  h += `</div></details></div>`; }
  if(on("opt") && opt.length) h += `<div class="panel fold optsec"><details ${op("opt") ? "open" : ""} ontoggle="foldSet('opt',this.open)"><summary><span class="sl">${ic("comment")}答えてもいいアンケート<span class="cnt">（任意・${opt.length}件）</span></span></summary><div class="in">
      <p class="sec-note">答えるかどうかは自由です。答えなくても「未回答」にはなりません。押すと回答のフォームが開きます</p><div class="list">${opt.map(s => `<div class="li r1 tap"${tapAttr(`answer('${s.id}')`)}>
      <div class="t">${esc(s.title)}${sub(s)}</div>
      <div class="dl">締め切り ${fmtDl(s.deadline)}${leftHtml(s.deadline)}</div>
      <div class="acts">${go}</div></div>`).join("")}</div></div></details></div>`;
  if(pc && aSec === "done" && !doneOpen.length) h += `<div class="panel"><div class="empty">締め切り前で回答済みのアンケートはありません</div></div>`;
  if(pc && aSec === "past" && !past.length) h += `<div class="panel"><div class="empty">締め切り済みのアンケートはありません</div></div>`;
  if(on("done") && doneOpen.length) h += `<div class="panel fold done"><details ${op("done") ? "open" : ""} ontoggle="foldSet('done',this.open)"><summary><span class="sl">${ic("check")}回答済み・締め切り前<span class="cnt">（${doneOpen.length}件）</span></span></summary><div class="in">
      <p class="sec-note">新しく回答した順に並んでいます。押すと回答を見られ、締め切りまでは修正・答え直しできます</p><div class="list">${doneOpen.map(s => row(s, true)).join("")}</div></div></details></div>`;
  if(on("past") && past.length) h += `<div class="panel past"><details ${showPast || pc ? "open" : ""} ontoggle="showPast=this.open"><summary><span>${ic("lock")}締め切り済み<span class="cnt">（${past.length}件${pastMiss ? `・<span class="past-miss">うち未回答 ${pastMiss}件</span>` : ""}）</span></span></summary>
      <div class="in">${toolHtml()}<div id="pastList">${pastListHtml()}</div></div></details></div>`;
  h += `<p class="muted" style="text-align:center">回答を送ったあと、この画面に戻ると「回答済み」に変わります（反映まで1分ほどかかることがあります）</p>`;
  if(pc) h += `</div></div>`;
  document.getElementById("app").innerHTML = h;
  document.body.classList.toggle("pc-layout", pc);
  const hd = document.querySelector("header"); if(hd) document.documentElement.style.setProperty("--hdr-h", hd.offsetHeight + "px");
}
const find = id => DATA.find(s => s.id === id);

// ----- 締め切り済みの一覧（検索・絞り込み・並び替えは、作る人の画面の締め切り済みと同じ形） -----
const P0 = () => ({ kw: "", st: "", sort: "deadline", dir: "desc" });
let P = P0(), showFilt = false;
const PAST_SORT = { deadline: "締め切り", title: "アンケート名", state: "未回答を先に" };
function pastRows(){
  let rows = DATA.filter(s => s.status === "締め切り" && (s.state === "回答済み" || s.state === "未回答"));
  const kw = P.kw.trim();
  if(kw) rows = rows.filter(s => s.title.includes(kw));
  if(P.st) rows = rows.filter(s => s.state === P.st);
  const ja = (a, b) => a.title.localeCompare(b.title, "ja", { numeric: true });
  const by = {
    deadline: (a, b) => String(a.deadline).localeCompare(String(b.deadline)) || ja(a, b),
    title: ja,
    state: (a, b) => (a.state === "未回答" ? 0 : 1) - (b.state === "未回答" ? 0 : 1) || String(b.deadline).localeCompare(String(a.deadline)),
  };
  rows.sort(by[P.sort] || by.deadline);
  if(P.dir === "desc" && P.sort !== "state") rows.reverse();
  return rows;
}
/** 締め切り済みの1行。左に「回答済み／未回答」のタグ、未回答の行は赤く目立たせる */
function pastRowHtml(s){
  const miss = s.state === "未回答";
  const tap = !miss && !s.secret;
  return `<div class="li c${miss ? " miss" : ""}${tap ? " tap" : ""}"${tap ? ` role="button" tabindex="0" onclick="cardView(event,'${s.id}')" onkeydown="if(event.key==='Enter')cardView(event,'${s.id}')"` : ""}>
      <div class="tg">${miss ? '<span class="tag miss">未回答</span>' : '<span class="tag done">回答済み</span>'}</div>
      <div class="t">${esc(s.title)}${sub(s)}</div>
      <div class="prog pr">${miss ? "締め切りまでに回答がありませんでした" : `回答 ${fmt(s.answeredAt)}${s.edited ? '<span class="edited">修正済み</span>' : ""}`}</div>
      <div class="dl">締め切り ${fmtDl(s.deadline)}</div>
      <div class="acts"></div></div>`;
}
const monthOfDl = s => { const m = String(s.deadline).match(/^(\d{4})-(\d{2})/); return m ? `${m[1]}年${Number(m[2])}月締め切り` : "締め切り日なし"; };
function pastListHtml(){
  const rows = pastRows(), all = DATA.filter(s => s.status === "締め切り" && (s.state === "回答済み" || s.state === "未回答")).length;
  let h = `<p class="hit">該当 <b>${rows.length}</b> / ${all}件</p>`;
  if(!rows.length) return h + `<div class="empty">条件に合うアンケートはありません</div>`;
  if(P.sort === "deadline"){
    const groups = [];
    rows.forEach(s => { const m = monthOfDl(s); const g = groups[groups.length - 1]; if(g && g.m === m) g.rows.push(s); else groups.push({ m: m, rows: [s] }); });
    return h + groups.map(g => `<div class="month">${esc(g.m)}<small>${g.rows.length}件</small></div><div class="list">${g.rows.map(pastRowHtml).join("")}</div>`).join("");
  }
  return h + `<div class="list">${rows.map(pastRowHtml).join("")}</div>`;
}
function toolHtml(){
  return `<div class="tool">
      <div class="search">${ic("search")}<input placeholder="アンケート名で検索" value="${esc(P.kw)}" oninput="P.kw=this.value;updatePast()"></div>
      <button id="filtBtn" class="btn gray sm filtbtn${showFilt ? " on" : ""}" onclick="showFilt=!showFilt;updatePast()">${filtBtnLabel()}</button>
    </div><div id="filtBox">${filtBoxHtml()}</div>`;
}
function filtCount(){ const d = P0(); return (P.st ? 1 : 0) + (P.sort !== d.sort || P.dir !== d.dir ? 1 : 0); }
function filtBtnLabel(){ const n = filtCount(); return `${ic("sliders")}絞り込み<span class="wide">・並び替え</span>${n ? `<span class="fc">${n}</span>` : ""}${showFilt ? ic("up") : ic("down")}`; }
function filtBoxHtml(){
  if(!showFilt) return "";
  const o = (v, t, cur) => `<option value="${v}" ${cur === v ? "selected" : ""}>${t}</option>`;
  return `<div class="filtbox">
    <label>回答状況<select onchange="P.st=this.value;updatePast()">${o("", "すべて", P.st)}${o("未回答", "未回答だけ", P.st)}${o("回答済み", "回答済みだけ", P.st)}</select></label>
    <label>並び順<select onchange="P.sort=this.value;updatePast()">${Object.keys(PAST_SORT).map(k => o(k, PAST_SORT[k], P.sort)).join("")}</select></label>
    ${P.sort !== "state" ? `<button class="btn gray sm" onclick="P.dir=P.dir==='asc'?'desc':'asc';updatePast()">${P.dir === "asc" ? ic("arrowUp") + "昇順" : ic("arrowDown") + "降順"}</button>` : ""}
    ${filtCount() || P.kw ? `<a href="#" class="clr" onclick="P=P0();render();return false;">× 条件をクリア</a>` : ""}
  </div>`;
}
/** 締め切り済みの一覧とボタンだけを書き直す（検索欄は書き直さないので、入力中でも途切れない） */
function updatePast(){
  const btn = document.getElementById("filtBtn"), box = document.getElementById("filtBox"), list = document.getElementById("pastList");
  if(btn){ btn.innerHTML = filtBtnLabel(); btn.classList.toggle("on", showFilt); }
  if(box) box.innerHTML = filtBoxHtml();
  if(list) list.innerHTML = pastListHtml();
}

// ----- フォームを別ウィンドウで開く -----
// フォームは右から出るパネルに開く。送信を確かめたら「回答を終えて戻る」が押せるようになる。閉じると一覧を最新にする。
// スマホなどでウィンドウを止められたときは、別タブで開く（戻ってきたら自動で最新になる）。

/**
 * フォームを、画面の右からスライドして出すパネルの中に開く（Googleフォームの埋め込み表示）。
 * PCは右側に幅760pxまで、スマホは画面いっぱい。一覧は後ろに残す。
 * 送信したかどうかはフォームの中を見られないので、閉じたら一覧を最新にする（1分後にもう一度）。
 * 【理由】別ウィンドウだと、スマホでは画面が切り替わって戻り方が分かりにくく、PCでもウィンドウが後ろに隠れることがあったため
 */
function embedUrl(url){
  try { const u = new URL(url); u.searchParams.set("embedded", "true"); return u.href; } catch(e){ return url; }
}
function openFormWin(url, title, mode, id){
  closeModal();
  closeFormPanel(true);
  const s0 = id ? find(id) : null;
  FP = { id: id || "", sig: fpSig(s0), loads: 0, done: !id, gen: 0, timer: 0 };
  const wrap = document.createElement("div");
  wrap.id = "formPanel"; wrap.className = "fp-ov";
  wrap.innerHTML = `<div class="fp" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="fp-edge" title="左右に動かすと幅を変えられます。右へ大きく動かすと閉じます" aria-hidden="true"><span></span></div>
      <div class="fp-head" title="右へ動かすと閉じます">
        <button type="button" class="sh-btn" aria-label="閉じて一覧に戻る" onclick="finishForm()">${ic("forward")}</button>
        <div class="fp-title"><small>${mode === "edit" ? "回答を修正中" : "回答中"}</small>${esc(title)}</div>
        <a class="sh-btn" href="${esc(url)}" target="_blank" rel="noopener" aria-label="別のタブで開く" title="別のタブで開く">${ic("link")}</a>
      </div>
      <div class="fp-note">フォームに答えて「送信」を押すと、下の「回答を終えて戻る」が押せるようになります。送信せずに閉じるときは、左上の「＞」を押してください。</div>
      <div class="fp-body"><div class="loading">フォームを読み込み中…</div><iframe src="${esc(embedUrl(url))}" title="${esc(title)}" onload="fpLoaded(this)"></iframe></div>
      <div class="fp-foot"><span class="fp-hint" aria-live="polite">フォームの「送信」を押すと押せるようになります</span><button class="btn fp-done" onclick="finishForm()" disabled>回答を終えて戻る</button></div>
    </div>`;
  wrap.addEventListener("click", e => { if(e.target === wrap && !fpDrag.moved) finishForm(); });
  const w = fpSavedWidth(); if(w) wrap.firstElementChild.style.width = w + "px";
  document.body.appendChild(wrap);
  fpBindDrag(wrap);
  document.body.classList.add("fp-open");
  if(FP.done) fpUnlock(false);   // どのアンケートか分からないときは、送信を確かめられないので最初から押せるようにする
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add("in")));
}
// ----- 送信したかを確かめて「回答を終えて戻る」を押せるようにする -----
// 「回答を終えて戻る」が送信ボタンと間違えられ、送らずに閉じてしまうことがあった（ひろみんの指摘）。
// そこで、送信を確かめるまでは押せないようにする。フォームの中はGoogleの別サイトなので、送信ボタンを押したかは直接は分からない。
// 代わりに、フォームの枠（iframe）が読み込み直されたら（送信・次のページへ・修正の送信で起きる）、GASに自分の回答の状態を聞き、
// 開いたときから状態・回答日時・修正済み・答えた人のどれかが変わっていたら「送信を確認しました」として押せるようにする。
// 【理由】読み込み直しだけで判断すると、ページが分かれたフォームの「次へ」でも押せてしまうため。GASに聞くのは読み込み直しのあとだけにし、
//  開いているあいだずっと聞き続けない（一斉に答えるときにGASが混まないように）。
// 左上の「＞」・Esc・左はしからのスワイプ・外側を押して閉じるのは、これまでどおりいつでもできる（送らずにやめたいとき用）。
let FP = null;
const fpSig = s => s ? [s.state, s.answeredAt, s.edited ? 1 : 0, s.answeredBy].join("|") : "";
const FP_WAITS = [1500, 2500, 4000, 6000, 8000, 10000, 15000, 15000, 20000, 30000, 30000, 30000, 60000, 60000]; // 合わせて5分ほど
function fpLoaded(ifr){
  const ld = ifr.previousElementSibling; if(ld && ld.classList.contains("loading")) ld.remove();
  const f = FP; if(!f || f.done) return;
  f.loads++;
  if(f.loads >= 2) fpWatch(f);   // 1回目はフォームを開いただけ。2回目からは送信したかもしれない
}
/** 読み込み直しのあと、間をあけながらGASに自分の回答の状態を聞く（新しく読み込み直されたら最初から聞き直す） */
function fpWatch(f){
  const gen = ++f.gen; let i = 0;
  clearTimeout(f.timer);
  const tick = async () => {
    if(FP !== f || f.done || f.gen !== gen) return;
    try {
      const list = await call("apiMySurveys", me().id);
      if(FP !== f || f.done) return;
      const s = (list || []).find(x => x.id === f.id);
      if(s && fpSig(s) !== f.sig){
        DATA = list; store.set(listKey(), DATA); render();   // 後ろの一覧も「回答済み」にしておく
        fpUnlock(true); return;
      }
    } catch(e){ /* 聞けなかったときは次の回に聞き直す */ }
    if(FP === f && !f.done && f.gen === gen && i < FP_WAITS.length) f.timer = setTimeout(tick, FP_WAITS[i++]);
  };
  f.timer = setTimeout(tick, FP_WAITS[i++]);
}
/** 「回答を終えて戻る」を押せるようにする。sent＝送信を確かめられた */
function fpUnlock(sent){
  if(FP){ FP.done = true; FP.sent = sent; clearTimeout(FP.timer); }
  const w = document.getElementById("formPanel"); if(!w) return;
  const b = w.querySelector(".fp-done"), h = w.querySelector(".fp-hint"), n = w.querySelector(".fp-note");
  if(b) b.disabled = false;
  if(sent){
    if(h){ h.classList.add("ok"); h.innerHTML = `${ic("check")}送信を確認しました`; }
    if(n) n.textContent = "回答の送信を確認しました。下の「回答を終えて戻る」で一覧に戻ってください。";
  } else if(h) h.textContent = "";
}
/** パネルを閉じる（右へスライドして消える）。now＝動きなしですぐ消す */
function closeFormPanel(now){
  if(FP){ clearTimeout(FP.timer); FP.gen++; }
  const w = document.getElementById("formPanel"); if(!w) return false;
  w.id = ""; document.body.classList.remove("fp-open");
  if(now || matchMedia("(prefers-reduced-motion: reduce)").matches){ w.remove(); return true; }
  const p = w.firstElementChild; if(p){ p.style.transition = ""; p.style.transform = ""; } w.style.background = ""; w.classList.remove("fp-drag");
  w.classList.remove("in"); setTimeout(() => w.remove(), 300);
  return true;
}
function finishForm(){
  const sent = !!(FP && FP.sent);
  if(!closeFormPanel()) return;
  FP = null;
  toast(sent ? "回答を受け付けました。ありがとうございました" : "送信した回答は、1分ほどで「回答済み」に変わります");
  load();
  setTimeout(load, 60000);  // 反映に時間がかかったときのために、1分後にもう一度最新にする
}
document.addEventListener("keydown", e => { if(e.key === "Escape" && document.getElementById("formPanel")) finishForm(); });
// ----- 回答パネルの幅を変える・右へ動かして閉じる -----
// 左はしのつまみを左右に動かすと幅が変わり、次に開いたときも同じ幅で出す。
// つまみや上の帯をつかんで右へ大きく動かす（またはさっと払う）と、パネルが右へ戻って閉じる。
// フォームの中（iframe）はGoogleの画面なのでつかめない。そのため、つかめるのは左はし・上の帯・説明の行・下の帯にしている。
const FP_KEY = "spFormPanelWidth", FP_MIN = 380;
const fpDrag = { moved: false };
function fpSavedWidth(){
  if(innerWidth < 700) return 0;
  let w = 0; try { w = parseInt(localStorage.getItem(FP_KEY), 10) || 0; } catch(e){}
  return w ? Math.max(FP_MIN, Math.min(w, innerWidth - 120)) : 0;
}
function fpBindDrag(wrap){
  const panel = wrap.firstElementChild;
  const start = (e, mode) => {
    if(e.button > 0) return;
    if(mode === "move" && e.target.closest("button, a")) return;
    e.preventDefault();
    const w0 = panel.getBoundingClientRect().width, x0 = e.clientX, t0 = Date.now();
    let off = 0, w = w0, lastX = x0, lastT = t0, vx = 0;
    fpDrag.moved = false;
    wrap.classList.add("fp-drag");
    const mv = ev => {
      const dx = ev.clientX - x0; if(Math.abs(dx) > 4) fpDrag.moved = true;
      const now = Date.now(); if(now > lastT){ vx = (ev.clientX - lastX) / (now - lastT); lastX = ev.clientX; lastT = now; }
      if(mode === "edge" && innerWidth >= 700){
        const want = innerWidth - ev.clientX;                     // つまみの位置から幅を決める
        w = Math.max(FP_MIN, Math.min(want, innerWidth - 120));
        off = Math.max(0, FP_MIN - want);                          // 最小より細くしようとしたら、閉じる方向に動かす
        panel.style.width = w + "px";
      } else off = Math.max(0, dx);
      panel.style.transform = off ? `translateX(${off}px)` : "translateX(0)";
      wrap.style.background = `rgba(0,0,0,${(.35 * Math.max(0, 1 - off / panel.offsetWidth)).toFixed(3)})`;
    };
    const up = () => {
      removeEventListener("pointermove", mv); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
      wrap.classList.remove("fp-drag");
      const pw = panel.offsetWidth;
      if(off > pw * .3 || (off > 40 && vx > .6)){ finishForm(); }
      else {
        panel.style.transform = ""; wrap.style.background = "";
        if(mode === "edge" && innerWidth >= 700 && Math.abs(w - w0) > 2){ try { localStorage.setItem(FP_KEY, String(Math.round(w))); } catch(e){} }
      }
      setTimeout(() => { fpDrag.moved = false; }, 0);
    };
    addEventListener("pointermove", mv); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  };
  panel.querySelector(".fp-edge").addEventListener("pointerdown", e => start(e, "edge"));
  panel.querySelectorAll(".fp-head, .fp-note, .fp-foot").forEach(el => el.addEventListener("pointerdown", e => start(e, "move")));
}

// 画面の左はしからの右スワイプでも閉じる（共通ルール）
(function(){
  let x0 = 0, y0 = 0, on = false;
  document.addEventListener("touchstart", e => { const t = e.touches[0]; on = !!document.getElementById("formPanel") && t.clientX <= 28; x0 = t.clientX; y0 = t.clientY; }, { passive: true });
  document.addEventListener("touchend", e => { if(!on) return; on = false; const t = e.changedTouches[0]; if(t.clientX - x0 > 80 && Math.abs(t.clientY - y0) < 60) finishForm(); });
})();

/** 回答済みのカードを押したら、自分（自分の班）の回答を出す。カードの中のボタンはそのボタンの動きだけ */
function cardView(ev, id){
  if(ev.target.closest("button, a")) return;
  viewMine(id);
}
/** 名前が入った状態でフォームを開く */
function answer(id){
  const s = find(id);
  openFormWin(s.formUrl, s.title, "answer", s.id);
}
/** 修正用のリンクを開く（班ごとのときは名前を変えてもらう案内を出す） */
function editMine(id){
  const s = find(id);
  if(s.unit === "班ごと"){
    modal(`<h3 style="margin-top:0">${esc(s.title)}</h3>
      <p>班の回答を修正します。開いたフォームの<b>「お名前」をご自身のお名前に変えてから</b>送信してください。誰が修正したかを記録するためです。</p>
      <button class="btn" onclick="openFormWin(find('${s.id}').editUrl, find('${s.id}').title, 'edit', '${s.id}')">修正画面を開く</button>
      <button class="btn gray" onclick="closeModal()">キャンセル</button>`);
  } else openFormWin(s.editUrl, s.title, "edit", s.id);
}
/** 回答を非公開にしているアンケートを、空のフォームから答え直す（いちばん新しい送信が答えになる） */
function redoMine(id){
  const s = find(id);
  modal(`<h3 style="margin-top:0">${esc(s.title)}</h3>
    <p>このアンケートの回答は管理者だけが見られるため、前の答えを開いて直すことはできません。</p>
    <p><b>最初からもう一度答えて送信してください。</b>新しく送った答えが、${s.unit === "班ごと" ? esc(s.han) + "班の" : "あなたの"}回答になります。</p>
    <button class="btn" onclick="openFormWin(find('${s.id}').formUrl, find('${s.id}').title, 'answer', '${s.id}')">答え直す</button>
    <button class="btn gray" onclick="closeModal()">キャンセル</button>`);
}
/** 自分（自分の班）の回答を見る */
async function viewMine(id){
  const s = find(id);
  modal(`<h3 style="margin-top:0">${esc(s.title)}</h3><div class="loading">読み込み中…</div>`);
  try {
    const qa = await call("apiMyAnswer", s.id, s.responseId);
    modal(`<h3 style="margin-top:0">${esc(s.title)}</h3>
      <p class="muted">${roleTag(s)}${s.unit === "班ごと" ? esc(s.han) + "班の回答" : "あなたの回答"}（${fmt(s.answeredAt)}${s.edited ? "・修正済み" : ""}）</p>
      ${qa.length ? qa.map(x => `<div class="q"><div class="ql">${esc(x.q)}</div><div class="ans">${esc(x.a)}</div></div>`).join("") : '<p class="muted">お名前以外の質問はありません</p>'}
      ${s.status === "受付中" && s.editUrl ? `<button class="btn" onclick="editMine('${s.id}')">修正する</button> ` : `<p class="muted">締め切り済みのため修正できません。</p>`}
      <button class="btn gray" onclick="closeModal()">閉じる</button>`);
  } catch(e) { modal(`<p>読み込みに失敗しました：${esc(errMsg(e))}</p><button class="btn gray" onclick="closeModal()">閉じる</button>`); }
}
// 別タブで答えて戻ってきたときも、自動で最新にする
document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible" && me() && !document.getElementById("formPanel")) load(); });
load();
