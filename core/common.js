// ===== 画面共通の道具 =====
/** サーバー（GAS）の関数を呼ぶ（Promiseで返す）
 *  GitHub Pagesから、GASのウェブアプリ（doPost）に fetch で送る。
 *  Content-Type を text/plain にしているのは、ブラウザの事前確認（CORS）を起こさないため。 */
function call(fn){
  const args = Array.prototype.slice.call(arguments, 1);
  return fetch(SP.gasUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ fn: fn, args: args })
  })
  .then(function(r){
    if(!r.ok) throw new Error("サーバーにつながりませんでした（" + r.status + "）。少し待ってからもう一度お試しください。");
    return r.json();
  })
  .then(function(d){
    if(!d || !d.ok) throw new Error((d && d.error) || "サーバーでエラーが起きました。");
    return d.result;
  }, function(e){
    if(e instanceof SyntaxError) throw new Error("サーバーの返事を読めませんでした。GASのURLと公開設定を確かめてください。");
    // 通信が途中で切れたとき（iPhoneの「Load failed」、Chromeの「Failed to fetch」）。fetch はこのとき TypeError を出す。
    // 【理由】返事だけが届かず、裏では登録や変更が済んでいることがある。英語のまま出すと分からないうえ、
    //  「失敗した」と思って同じものをもう一度足してしまうため、日本語で伝え、呼んだ側で確かめられるよう印（netLost）を付ける
    if(e instanceof TypeError){
      const n = new Error("返事を受け取れませんでした（通信が途中で切れました）。裏では済んでいることがあるので、画面を最新にして確かめてください。");
      n.netLost = true;
      throw n;
    }
    throw e;
  });
}
/** 文字を画面に安全に出す */
const esc = t => String(t ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
/** 日時を「11/9 15:00」の形にする */
const fmt = s => { if(!s) return ""; const d = new Date(s); return `${d.getMonth()+1}/${d.getDate()} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`; };
/** 締め切りを「2026/11/20」または「2026/11/20 18:00」の形にする */
const fmtDl = s => { if(!s) return ""; if(/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.replace(/-/g,"/"); const d = new Date(s); return `${d.getFullYear()}/${d.getMonth()+1}/${d.getDate()} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`; };
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
/** 締め切りまであと何日か（日付の部分で数える） */
const daysLeft = s => Math.round((Date.parse(String(s).slice(0,10)+"T00:00:00") - Date.parse(todayStr()+"T00:00:00")) / 86400000);
function leftHtml(s){ const n = daysLeft(s); if(n < 0) return ""; return `<span class="left ${n<=3?"soon":""}">（${n===0?"今日まで":"あと"+n+"日"}）</span>`; }
function toast(t){ const d = document.createElement("div"); d.className = "toast"; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2500); }
/** ボタンを押したあと、読み込み中と分かるように黒くして押せなくする */
function btnBusy(btn, label){
  if(!btn) return;
  btn.disabled = true; btn.classList.add("busy");
  btn.innerHTML = `<span class="spin"></span>${esc(label || "読み込み中…")}`;
}
const errMsg = e => (e && e.message ? e.message : String(e)).replace(/^Error:\s*/, "");

// ===== 線のアイコン（絵文字の代わり。色は文字の色に合わせる） =====
const ICONS = {
 "refresh": "<path d=\"M21 12a9 9 0 1 1-2.6-6.4L21 8\"/><path d=\"M21 3v5h-5\"/>",
 "lock": "<rect x=\"4\" y=\"11\" width=\"16\" height=\"10\" rx=\"2\"/><path d=\"M8 11V7a4 4 0 0 1 8 0v4\"/>",
 "unlock": "<rect x=\"4\" y=\"11\" width=\"16\" height=\"10\" rx=\"2\"/><path d=\"M8 11V7a4 4 0 0 1 7.9-1\"/>",
 "pencil": "<path d=\"M12 20h9\"/><path d=\"M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z\"/>",
 "sheet": "<rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M3 9h18M3 15h18M9 3v18\"/>",
 "file": "<path d=\"M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z\"/><path d=\"M14 3v6h6\"/><path d=\"M8 13h8M8 17h5\"/>",
 "check": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"m8 12 3 3 5-6\"/>",
 "search": "<circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"m20 20-3.5-3.5\"/>",
 "sliders": "<path d=\"M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12\"/><circle cx=\"16\" cy=\"6\" r=\"2\"/><circle cx=\"10\" cy=\"12\" r=\"2\"/><circle cx=\"18\" cy=\"18\" r=\"2\"/>",
 "down": "<path d=\"m6 9 6 6 6-6\"/>",
 "up": "<path d=\"m6 15 6-6 6 6\"/>",
 "arrowUp": "<path d=\"M12 19V5M5 12l7-7 7 7\"/>",
 "arrowDown": "<path d=\"M12 5v14M19 12l-7 7-7-7\"/>",
 "plus": "<path d=\"M12 5v14M5 12h14\"/>",
 "inbox": "<path d=\"M22 12h-6l-2 3h-4l-2-3H2\"/><path d=\"M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6Z\"/>",
 "clock": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3 2\"/>",
 "users": "<circle cx=\"9\" cy=\"8\" r=\"3.5\"/><path d=\"M2.5 20a6.5 6.5 0 0 1 13 0\"/><path d=\"M16 4.5a3.5 3.5 0 0 1 0 7\"/><path d=\"M18 14a6 6 0 0 1 3.5 6\"/>",
 "bell": "<path d=\"M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9\"/><path d=\"M10.3 21a1.9 1.9 0 0 0 3.4 0\"/>",
 "link": "<path d=\"M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7\"/><path d=\"M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7\"/>",
 "undo": "<path d=\"M3 7v6h6\"/><path d=\"M21 17a9 9 0 0 0-15-6.7L3 13\"/>",
 "copy": "<rect x=\"8\" y=\"8\" width=\"13\" height=\"13\" rx=\"2\"/><path d=\"M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3\"/>",
 "trash": "<path d=\"M3 6h18\"/><path d=\"M8 6V4h8v2\"/><path d=\"M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6\"/>",
 "chart": "<path d=\"M3 3v18h18\"/><path d=\"M8 17v-4M13 17V8M18 17v-7\"/>",
 "comment": "<path d=\"M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12Z\"/>",
 "user": "<circle cx=\"12\" cy=\"8\" r=\"4\"/><path d=\"M4 21a8 8 0 0 1 16 0\"/>",
 "userplus": "<circle cx=\"10\" cy=\"8\" r=\"4\"/><path d=\"M2 21a8 8 0 0 1 13.3-6\"/><path d=\"M19 14v6M16 17h6\"/>",
 "calendar": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M16 3v4M8 3v4M3 10h18\"/>",
 "gear": "<circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z\"/>",
 "book": "<path d=\"M4 19.5A2.5 2.5 0 0 1 6.5 17H20\"/><path d=\"M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z\"/>",
 "list": "<path d=\"M8 6h13M8 12h13M8 18h13\"/><path d=\"M3 6h.01M3 12h.01M3 18h.01\"/>",
 "download": "<path d=\"M12 3v12\"/><path d=\"m7 10 5 5 5-5\"/><path d=\"M5 21h14\"/>",
 "close": "<path d=\"M18 6 6 18M6 6l12 12\"/>",
 "expand": "<path d=\"M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7\"/>",
 "shrink": "<path d=\"M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7\"/>",
 "back": "<path d=\"M15 18l-6-6 6-6\"/>",
 "forward": "<path d=\"M9 18l6-6-6-6\"/>",
 "send": "<path d=\"M22 2 11 13\"/><path d=\"M22 2 15 22l-4-9-9-4 20-7z\"/>",
 "help": "<circle cx=\"12\" cy=\"12\" r=\"9.5\"/><path d=\"M9.2 9.2a2.9 2.9 0 0 1 5.6 1c0 1.9-2.8 2.6-2.8 2.6\"/><path d=\"M12 16.8h.01\"/>",
 "menu": "<path d=\"M4 6h16M4 12h16M4 18h16\"/>",
};
/** アイコンのSVGを返す。ic("lock") のように使う */
function ic(name){
  return `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}

// アプリとしてホーム画面に追加できるようにする（サービスワーカーの登録）
if("serviceWorker" in navigator && location.protocol === "https:"){
  const reg = () => navigator.serviceWorker.register("sw.js").catch(() => {}); // sw.js は会社ごとのサイトに置く
  if(document.readyState === "complete") reg(); else window.addEventListener("load", reg);
}

// ===== ポップアップ（共通ルール「アプリのポップアップの動きと操作」に合わせる） =====
// 段は2つ：1＝詳しい画面（回答一覧など）、2＝その上に重ねる確認・編集など（modal() で開く）。
// PC は真ん中、スマホ（幅600px以下）は下からせり上がる。つまみと見出しの帯を上へスライドで画面いっぱい、下へで閉じる。
// 閉じる：右上の×・まわりの暗い所・下へスライド・Esc・画面の左はしからの右スワイプ。人が閉じたときは書きかけを残す。
const SH = {};      // 段ごとの { ov, box, title, timer }
const DRAFTS = {};  // 見出しごとの書きかけ { 入力欄のid: 値 }
const isPhone = () => matchMedia("(max-width:600px)").matches;
const lessMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
function sheetHost(lv){
  if(lv === 2) return document.getElementById("layer");
  let h = document.getElementById("sheet1");
  if(!h){ h = document.createElement("div"); h.id = "sheet1"; document.body.appendChild(h); }
  return h;
}
const sheetIsOpen = lv => !!(SH[lv] && SH[lv].ov && SH[lv].ov.isConnected && !SH[lv].closing);
/** ポップアップを開く（同じ段が開いていれば、動きなしで中身だけ入れ替える） */
function sheetOpen(lv, title, body, foot, onClose, menu){
  const cur = SH[lv];
  if(cur && cur.timer){ clearTimeout(cur.timer); cur.timer = null; }
  const swap = cur && cur.ov && cur.ov.isConnected;
  // 中身の入れ替え（保存中の表示など）では書きかけを残さない。残すのは人が閉じたときだけ
  const host = sheetHost(lv);
  if(!swap){
    host.innerHTML = `<div class="sh-ov lv${lv}"><div class="sh" role="dialog" aria-modal="true">
      <div class="sh-grab"><span></span></div>
      <div class="sh-head"><button type="button" class="sh-btn sh-full" aria-label="画面いっぱいに広げる" onclick="sheetFull(${lv})">${ic("expand")}</button>
        <div class="sh-title"></div><button type="button" class="sh-btn sh-menu" aria-label="メニュー" style="display:none">${ic("menu")}</button><button type="button" class="sh-btn sh-x" aria-label="閉じる" onclick="sheetClose(${lv}, true)">${ic("close")}</button></div>
      <div class="sh-body"></div><div class="sh-foot"></div></div></div>`;
    const ov = host.firstElementChild;
    SH[lv] = { ov: ov, box: ov.firstElementChild, title: title, timer: null, closing: false, onClose: onClose || null, minH: 0, dragging: false };
    ov.addEventListener("click", e => { if(e.target === ov) sheetClose(lv, true); });
    sheetDrag(lv);
    sheetKeepHeight(lv);
    if(!lessMotion()){ ov.classList.add("in"); requestAnimationFrame(() => requestAnimationFrame(() => ov.classList.remove("in"))); }
  }
  const s = SH[lv];
  s.title = title; s.onClose = onClose || s.onClose; s.closing = false;
  const h0 = swap ? s.box.getBoundingClientRect().height : 0;
  // 開いているあいだは高さを縮めない（sheetKeepHeight）。中身を入れ替えても、今より大きくなるときだけ伸ばす
  // 初めから読み込み中の1行だけのとき（「作成中…」など）は、そのあとに出る完了の画面と同じくらいの高さにしておく（大きさが変わって見にくいため）
  if(!swap && /class="loading/.test(body) && body.length < 400) s.box.style.setProperty("--shmin", "min(46vh, 480px)");
  s.box.querySelector(".sh-title").innerHTML = title || "";
  const mb = s.box.querySelector(".sh-menu");
  // menu は、押したときの動き（文字）か、アイコンも決めるとき { act, icon, label }
  if(menu){
    const m = typeof menu === "string" ? { act: menu, icon: "menu", label: "メニュー" } : menu;
    mb.setAttribute("onclick", m.act); mb.innerHTML = ic(m.icon); mb.setAttribute("aria-label", m.label); mb.title = m.label; mb.style.display = "";
  } else { mb.removeAttribute("onclick"); mb.style.display = "none"; }
  s.box.querySelector(".sh-body").innerHTML = body;
  const f = s.box.querySelector(".sh-foot");
  f.innerHTML = foot || ""; f.style.display = foot ? "" : "none";
  restoreDraft(lv);
  if(swap) sheetGrow(s.box, h0);
  return s.box;
}
/** 開いているあいだ、ポップアップの高さを縮めない（大きくなるときだけ伸ばす）。閉じて開き直すと元に戻る
 *  【理由】中身（保存中の表示・しぼりこみ・タブの切り替え・入れ替えた画面）に合わせて高さが伸び縮みすると、
 *  ボタンや入力欄の位置が行ったり来たりして使いにくい（ひろみんの指摘）。共通仕様「ポップアップの高さ」
 *  一度いちばん大きくなった高さを --shmin に覚え、CSSの min-height にする（画面より大きくはしない）。
 *  画面いっぱいのとき・指でスライドしているあいだの高さは覚えない（元の大きさに戻せなくなるため） */
function sheetKeepHeight(lv){
  const s = SH[lv], box = s.box;
  if(typeof ResizeObserver === "undefined") return;
  const ro = new ResizeObserver(() => {
    if(!box.isConnected){ ro.disconnect(); return; }
    if(s.dragging || s.closing || box.classList.contains("full")) return;
    const h = Math.round(box.getBoundingClientRect().height);
    if(h > s.minH + 1){ s.minH = h; box.style.setProperty("--shmin", h + "px"); }
  });
  ro.observe(box);
}
/** 閉じる。byUser＝人が閉じたとき（書きかけを残す） */
function sheetClose(lv, byUser){
  const s = SH[lv];
  if(!s || !s.ov || !s.ov.isConnected || s.closing) return;
  if(byUser) saveDraft(lv); else delete DRAFTS[s.title];
  const menu = document.getElementById("actMenu"); if(menu) menu.remove();
  s.closing = true;
  const done = () => { s.timer = null; if(s.closing){ sheetHost(lv).innerHTML = ""; s.ov = null; const cb = s.onClose; s.onClose = null; if(cb) cb(); } };
  if(lessMotion()) return done();
  s.ov.classList.add("out");
  s.timer = setTimeout(done, 260);
}
/** 中身を入れ替えて高さが変わるときは、ぱっと変えずに伸び縮みさせる */
function sheetGrow(box, h0){
  if(lessMotion() || box.classList.contains("full") || !h0) return;
  const h1 = box.getBoundingClientRect().height;
  if(Math.abs(h1 - h0) < 4) return;
  box.style.transition = "none"; box.style.height = h0 + "px";
  box.getBoundingClientRect();
  box.style.transition = "height .3s cubic-bezier(.2,.8,.2,1)"; box.style.height = h1 + "px";
  const done = () => { box.style.transition = ""; box.style.height = ""; box.removeEventListener("transitionend", done); };
  box.addEventListener("transitionend", done); setTimeout(done, 400);
}
function sheetFull(lv){
  const s = SH[lv]; if(!s) return;
  const on = s.box.classList.toggle("full");
  s.box.style.height = "";
  s.box.querySelector(".sh-full").innerHTML = ic(on ? "shrink" : "expand");
  s.box.querySelector(".sh-full").setAttribute("aria-label", on ? "元の大きさに戻す" : "画面いっぱいに広げる");
}
function saveDraft(lv){
  const s = SH[lv]; if(!s || !s.title) return;
  const d = {};
  s.box.querySelectorAll(".sh-body input[id], .sh-body textarea[id], .sh-body select[id]").forEach(el => {
    if(el.type === "password") return;
    d[el.id] = (el.type === "checkbox" || el.type === "radio") ? el.checked : el.value;
  });
  if(Object.keys(d).length) DRAFTS[s.title] = d;
}
function restoreDraft(lv){
  const s = SH[lv], d = s && DRAFTS[s.title]; if(!d) return;
  Object.keys(d).forEach(id => {
    const el = s.box.querySelector("#" + CSS.escape(id)); if(!el || el.disabled) return;
    if(el.type === "checkbox" || el.type === "radio") el.checked = d[id]; else el.value = d[id];
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
/** つまみと見出しの帯のスライド（上へ＝画面いっぱい、下へ＝閉じる） */
function sheetDrag(lv){
  const s = SH[lv], box = s.box, ov = s.ov;
  let y0 = 0, t0 = 0, h0 = 0, dy = 0, on = false;
  const start = e => {
    if(!isPhone() || e.target.closest(".sh-btn")) return;
    on = true; s.dragging = true; dy = 0; y0 = e.touches[0].clientY; t0 = Date.now(); h0 = box.getBoundingClientRect().height;
    box.style.transition = "none"; ov.style.transition = "none";
  };
  const move = e => {
    if(!on) return;
    dy = e.touches[0].clientY - y0;
    if(dy > 0){
      // 下へ動かし始めたら、開いているメニュー（≡）は閉じる
      const menu = document.getElementById("actMenu"); if(menu) menu.remove();
      box.style.transform = `translateY(${dy}px)`; ov.style.backgroundColor = `rgba(0,0,0,${Math.max(0, .45 * (1 - dy / h0))})`; }
    else if(!box.classList.contains("full")){ box.style.transform = ""; box.style.height = Math.min(window.innerHeight, h0 - dy) + "px"; }
    e.preventDefault();
  };
  const end = () => {
    if(!on) return; on = false; setTimeout(() => { s.dragging = false; }, 350); // 元の高さに戻る動きが終わるまで覚えない
    const fast = Date.now() - t0 < 250 && Math.abs(dy) > 30;
    box.style.transition = ""; ov.style.transition = "";
    if(dy > 90 || (fast && dy > 0)){ box.style.transform = ""; ov.style.backgroundColor = ""; return sheetClose(lv, true); }
    if(dy < -60 || (fast && dy < 0)){ box.style.height = ""; if(!box.classList.contains("full")) sheetFull(lv); }
    else { box.style.height = ""; }
    box.style.transform = ""; ov.style.backgroundColor = "";
  };
  [box.querySelector(".sh-grab"), box.querySelector(".sh-head")].forEach(el => {
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end); el.addEventListener("touchcancel", end);
  });
}
const topSheet = () => sheetIsOpen(2) ? 2 : sheetIsOpen(1) ? 1 : 0;
document.addEventListener("keydown", e => { if(e.key === "Escape" && topSheet()) sheetClose(topSheet(), true); });
// 画面の左はし（28px以内）からの右スワイプで戻る（いちばん上のポップアップを閉じる）
(function(){
  let x0 = 0, y0 = 0, on = false, mark = null;
  document.addEventListener("touchstart", e => {
    const t = e.touches[0]; on = t.clientX <= 28 && !!topSheet(); x0 = t.clientX; y0 = t.clientY;
    if(on){ mark = document.createElement("div"); mark.className = "swipeback"; mark.innerHTML = ic("back"); document.body.appendChild(mark); }
  }, { passive: true });
  document.addEventListener("touchmove", e => {
    if(!on) return; const t = e.touches[0], dx = t.clientX - x0;
    if(Math.abs(t.clientY - y0) > 40 && dx < 30){ on = false; mark.remove(); return; }
    mark.style.transform = `translateX(${Math.min(dx, 90) - 44}px)`; mark.style.top = (t.clientY - 22) + "px";
    mark.classList.toggle("go", dx >= 80);
  }, { passive: true });
  document.addEventListener("touchend", () => {
    if(!on) return; on = false;
    const go = mark.classList.contains("go"); mark.remove();
    if(go && topSheet()) sheetClose(topSheet(), true);
  });
})();
/** 確認・編集などの小さなポップアップ（2段目）。最初の <h3> を見出しに、最後に並ぶボタンを下の帯に移す。menu は見出しの右上に出すボタン（sheetOpen と同じ） */
function modal(html, menu){
  const tmp = document.createElement("div"); tmp.innerHTML = html.trim();
  let title = "";
  const first = tmp.firstElementChild;
  if(first && first.tagName === "H3" && tmp.firstChild === first){ title = first.innerHTML; first.remove(); }
  const btns = [];
  const onlyBtns = el => el.nodeType === 1 && el.tagName !== "BUTTON" && el.children.length > 0 &&
    [].every.call(el.childNodes, c => (c.nodeType === 3 && !c.textContent.trim()) || (c.nodeType === 1 && c.tagName === "BUTTON"));
  for(;;){
    const n = tmp.lastChild;
    if(!n) break;
    if(n.nodeType === 3 && !n.textContent.trim()){ n.remove(); continue; }
    if(n.nodeType === 1 && n.tagName === "BUTTON"){ n.remove(); btns.unshift(n.outerHTML); continue; }
    if(onlyBtns(n)){ n.remove(); [].slice.call(n.children).reverse().forEach(b => btns.unshift(b.outerHTML)); }
    break;
  }
  sheetOpen(2, title, tmp.innerHTML, btns.join(" "), null, menu);
}
function closeModal(){ sheetClose(2, false); }

// （しぼりこみの欄で高さを固定していた処理は、sheetKeepHeight に含めた：開いているあいだは縮まない）
