// ===== Routine Tracker =====
// App core: in-memory state, every change is written to IndexedDB (db.js).
// For testing: ?date=YYYY-MM-DD and ?time=HH:MM override "today" and "now".
(async function () {
  "use strict";

  // ---------- Dates ----------
  const params = new URLSearchParams(location.search);
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
  const diffDays = (a, b) => {
    const [ay, am, ad] = a.split("-").map(Number), [by, bm, bd] = b.split("-").map(Number);
    return Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 864e5);
  };
  const daysInMonth = (s) => { const d = parse(s); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); };
  function nowDate() {
    const d = new Date();
    const pd = params.get("date"), pt = params.get("time");
    if (pd && /^\d{4}-\d{2}-\d{2}$/.test(pd)) { const [y, m, dd] = pd.split("-").map(Number); d.setFullYear(y, m - 1, dd); }
    if (pt && /^\d{1,2}:\d{2}$/.test(pt)) { const [h, mi] = pt.split(":").map(Number); d.setHours(h, mi, 0, 0); }
    return d;
  }
  const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  let today = ymd(nowDate());
  const yesterday = () => addDays(today, -1);
  const monthPrefix = () => today.slice(0, 7);

  // ---------- State ----------
  const S = { settings: null, routines: [], books: [], log: {}, reads: {}, days: {} };
  const cfg = () => S.settings.config;
  const ui = {
    view: "day",
    extraOpen: false, extraDay: "today", extraName: "",
    bookDraft: {},
    edit: null,                 // { kind: "routine"|"book"|"cat", id }
    openSec: new Set(),         // open settings sections
    confirm: null               // action waiting for a confirming second tap
  };
  const photoURLs = new Map();

  // ---------- i18n ----------
  let L = window.I18N.en;
  function t(key, vars) {
    let s = L.s[key] ?? window.I18N.en.s[key] ?? key;
    if (vars) for (const k in vars) s = s.split(`{${k}}`).join(vars[k]);
    return s;
  }
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (id) => document.getElementById(id);
  const fmtDate = (s) => { const d = parse(s); return `${d.getDate()} ${L.monthsGen[d.getMonth()]}`; };

  // ---------- Persistence ----------
  let saveErrShown = 0;
  function onSaveError(e) {
    console.warn(e);
    if (Date.now() - saveErrShown > 4000) { saveErrShown = Date.now(); toast(t("saveError")); }
  }
  const save = (store, value) => DB.put(store, value).catch(onSaveError);
  const remove = (store, key) => DB.del(store, key).catch(onSaveError);
  const saveSettings = () => save("settings", S.settings);
  const byKey = (arr, k) => Object.fromEntries(arr.map((x) => [x[k], x]));

  // ---------- Config: seeding and merging ----------
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const routineDef = (r) => { const { last, pos, ...d } = r; return d; };
  const bookDef = (b) => { const { read, done, pos, ...d } = b; return d; };
  // IndexedDB returns records by id; pos keeps the order from the config / settings.
  const withPos = (list) => list.map((x, i) => Object.assign(x, { pos: i }));
  const byPos = (list) => list.sort((a, b) => (a.pos ?? 1e9) - (b.pos ?? 1e9));
  const splitConfig = (c) => { const rest = { ...c }; delete rest.routines; delete rest.books; return rest; };
  function fileConfig() {
    const c = JSON.parse(JSON.stringify(window.APP_CONFIG || {}));
    c.routines = c.routines || []; c.books = c.books || [];
    c.groups = c.groups || []; c.extraCategories = c.extraCategories || [];
    c.schedule = c.schedule || {};
    return c;
  }
  // Three-way merge: what changed in the file since its previous version is applied;
  // edits made in the app and state (last, read) are kept.
  function mergeList(list, fileList, prevList, defFn, init) {
    const prev = new Map(prevList.map((x) => [x.id, x]));
    const file = new Map(fileList.map((x) => [x.id, x]));
    const out = [];
    list.forEach((x) => {
      if (prev.has(x.id) && !file.has(x.id)) return;                 // removed from the file
      const f = file.get(x.id);
      if (f && !same(defFn(f), defFn(prev.get(x.id) || {}))) {        // changed in the file
        const state = { ...x };
        Object.keys(defFn(x)).forEach((k) => delete state[k]);
        out.push({ ...state, ...defFn(f) });
      } else out.push(x);
    });
    fileList.forEach((f) => { if (!list.some((x) => x.id === f.id) && !prev.has(f.id)) out.push(init(f)); });
    return out;
  }
  const initRoutine = (r) => ({ ...r, last: r.last ?? null });
  const initBook = (b) => ({ read: 0, ...b });

  async function load() {
    const fc = fileConfig();
    const [settings, routines, books, log, reads, days] = await Promise.all(
      ["settings", "routines", "books", "log", "reads", "days"].map((s) => (s === "settings" ? DB.get(s, "settings") : DB.getAll(s)))
    );
    S.log = byKey(log, "id"); S.reads = byKey(reads, "id"); S.days = byKey(days, "date");
    if (!settings) {
      S.settings = { key: "settings", config: splitConfig(fc), fileConfig: fc, theme: "auto", lastBackup: null };
      S.routines = withPos(fc.routines.map(initRoutine));
      S.books = withPos(fc.books.map(initBook));
      await Promise.all([DB.replaceAll("routines", S.routines), DB.replaceAll("books", S.books), DB.put("settings", S.settings)]);
      return false;
    }
    S.settings = settings; S.routines = byPos(routines); S.books = byPos(books);
    const prev = settings.fileConfig || { routines: [], books: [] };
    if (same(prev, fc)) return false;
    const conf = S.settings.config;
    const keys = new Set([...Object.keys(splitConfig(fc)), ...Object.keys(splitConfig(prev))]);
    keys.forEach((k) => {
      if (same(fc[k], prev[k])) return;
      if (k in fc) conf[k] = fc[k]; else delete conf[k];
    });
    S.routines = mergeList(S.routines, fc.routines, prev.routines || [], routineDef, initRoutine);
    S.books = withPos(mergeList(S.books, fc.books, prev.books || [], bookDef, initBook));
    withPos(S.routines);
    S.settings.fileConfig = fc;
    await Promise.all([DB.replaceAll("routines", S.routines), DB.replaceAll("books", S.books), DB.put("settings", S.settings)]);
    return true;
  }

  // ---------- Routine logic ----------
  function isScheduled(r, date, last) {
    if (r.from && date < r.from) return false;
    if (r.days && r.days.length) return r.days.includes(parse(date).getDay());
    if (r.every) return !last || diffDays(date, last) >= r.every;
    return false;
  }
  function overdueBy(r, date, last) {
    if (!r.every || !last) return 0;
    return Math.max(0, diffDays(date, last) - r.every);
  }
  function todayRoutines() {
    return S.routines
      .map((r, idx) => {
        const entry = S.log[`${today}_${r.id}`];
        const last = entry ? entry.prevLast ?? null : r.last;
        const due = isScheduled(r, today, last);
        return { r, idx, entry, due, overdue: due ? overdueBy(r, today, last) : 0 };
      })
      .filter((x) => x.due || x.entry);
  }
  function toggleRoutine(id) {
    const r = S.routines.find((x) => x.id === id);
    const key = `${today}_${id}`;
    if (S.log[key]) {
      if (r.every) { r.last = S.log[key].prevLast ?? null; save("routines", r); }
      delete S.log[key]; remove("log", key);
    } else {
      S.log[key] = { id: key, date: today, routineId: id, name: r.name, group: r.group, quality: null, prevLast: r.every ? r.last ?? null : null, ts: Date.now() };
      save("log", S.log[key]);
      if (r.every) { r.last = today; save("routines", r); }
    }
  }
  function monthTarget(r) {
    if (r.target) return r.target;
    const dim = daysInMonth(today);
    if (r.days && r.days.length) return Math.max(1, Math.round((dim * r.days.length) / 7));
    if (r.every) return Math.max(1, Math.round(dim / r.every));
    return 0;
  }
  function routineSummary(r) {
    if (r.every) return t("everyShort", { n: r.every });
    if (r.days && r.days.length === 7) return t("daily");
    return orderedWeekdays().filter((d) => (r.days || []).includes(d)).map((d) => L.weekdaysShort[d]).join(", ");
  }
  const orderedWeekdays = () => { const s = cfg().weekStartsOn ?? 1; return [0, 1, 2, 3, 4, 5, 6].map((i) => (i + s) % 7); };

  // ---------- Schedule ----------
  // byWeekday replaces default for that weekday; overrides add/replace blocks by time.
  function scheduleFor(date) {
    const sc = cfg().schedule || {};
    const wd = String(parse(date).getDay());
    const base = (sc.byWeekday && sc.byWeekday[wd]) || sc.default || [];
    const ov = (sc.overrides && sc.overrides[date]) || [];
    const map = new Map(base.map(([tm, what]) => [tm, what]));
    ov.forEach(([tm, what]) => map.set(tm, what));
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }
  function currentIndex(list) {
    const cur = hhmm(nowDate());
    let idx = -1;
    list.forEach(([tm], i) => { if (tm <= cur) idx = i; });
    return idx;
  }

  // ---------- Header ----------
  function ringSVG(done, total) {
    const R = 40, C = 2 * Math.PI * R;
    const frac = total ? done / total : 0;
    return `<svg class="ring" viewBox="0 0 100 100" role="img" aria-label="${esc(total ? t("ringLabel", { done, total }) : t("ringNone"))}">
      <circle class="track" cx="50" cy="50" r="${R}"/>
      <circle class="bar" cx="50" cy="50" r="${R}" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - frac)).toFixed(1)}"/>
      <text x="50" y="50" text-anchor="middle" dominant-baseline="central" font-size="22">${total ? `${done}/${total}` : "—"}</text>
    </svg>`;
  }
  function renderHeader() {
    const list = todayRoutines();
    const done = list.filter((x) => x.entry).length;
    const extras = Object.values(S.log).filter((e) => e.extra && e.date === today).length;
    const d = parse(today);
    $("header").innerHTML = `
      ${ringSVG(done, list.length)}
      <div>
        <h1 class="day">${esc(L.weekdays[d.getDay()])}</h1>
        <p class="date">${d.getDate()} ${esc(L.monthsGen[d.getMonth()])} ${d.getFullYear()}</p>
        ${extras ? `<span class="extra-pill">${esc(t("ringExtra", { n: extras }))}</span>` : ""}
      </div>
      <button class="icon-btn" data-action="settings-open" aria-label="${esc(t("settingsOpen"))}">⚙️</button>`;
  }

  // ---------- Now / next ----------
  function renderNowNext() {
    const list = scheduleFor(today);
    const i = currentIndex(list);
    const cur = list[i], nxt = list[i + 1];
    $("nownext").innerHTML = `
      <div class="card ${cur ? "is-now" : ""}">
        <div class="label">${esc(t("now"))}</div>
        <div class="what">${esc(cur ? cur[1] : t("nowEmpty"))}</div>
        ${cur ? `<div class="when">${esc(t("since", { time: cur[0] }))}</div>` : ""}
      </div>
      <div class="card">
        <div class="label">${esc(t("next"))}</div>
        <div class="what">${esc(nxt ? nxt[1] : t("nextEmpty"))}</div>
        ${nxt ? `<div class="when">${esc(nxt[0])}</div>` : ""}
      </div>`;
  }

  // ---------- Routines ----------
  function renderRoutines() {
    const list = todayRoutines();
    const groups = (cfg().groups || []).concat([...new Set(list.map((x) => x.r.group))].filter((g) => !(cfg().groups || []).includes(g)));
    let html = `<h2 id="routines-h">${esc(t("routinesTitle"))}<span class="muted small">${esc(t("countOf", { done: list.filter((x) => x.entry).length, total: list.length }))}</span></h2>`;
    if (!list.length) html += `<p class="empty">${esc(t("routinesEmpty"))}</p>`;
    groups.forEach((g) => {
      const items = list
        .filter((x) => x.r.group === g)
        .sort((a, b) => (b.overdue - a.overdue) || ((a.r.order ?? 999) - (b.r.order ?? 999)) || (a.idx - b.idx));
      if (!items.length) return;
      const gd = items.filter((x) => x.entry).length;
      html += `<div class="group"><h3 class="group-h"><span>${esc(g)}</span><span>${gd}/${items.length}</span></h3><ul class="rlist">`;
      items.forEach(({ r, entry, overdue }) => {
        const q = entry ? entry.quality : null;
        html += `<li class="ritem ${entry ? "is-done" : ""}">
          <div class="rrow">
            <button class="check" data-action="toggle" data-id="${esc(r.id)}" aria-pressed="${!!entry}"
              aria-label="${esc(t(entry ? "unmark" : "markDone", { name: r.name }))}">✓</button>
            <div class="rname"><div class="t">${esc(r.name)}</div>${r.desc ? `<div class="d">${esc(r.desc)}</div>` : ""}</div>
            ${overdue && !entry ? `<span class="badge" aria-label="${esc(t("overdueAria", { n: overdue }))}">${esc(t("overdue", { n: overdue }))}</span>` : ""}
          </div>
          ${entry ? `<div class="stars" role="group" aria-label="${esc(t("rateGroup", { name: r.name }))}">${[1, 2, 3, 4, 5].map((n) =>
            `<button class="star ${q && n <= q ? "on" : ""}" data-action="rate" data-id="${esc(r.id)}" data-q="${n}" aria-pressed="${q === n}" aria-label="${esc(t("rate", { name: r.name, n }))}">★</button>`).join("")}</div>` : ""}
        </li>`;
      });
      html += `</ul></div>`;
    });
    $("routines").innerHTML = html;
  }

  // ---------- Unplanned ----------
  function renderExtra() {
    const items = Object.values(S.log)
      .filter((e) => e.extra && (e.date === today || e.date === yesterday()))
      .sort((a, b) => b.ts - a.ts);
    let html = `<h2 id="extra-h">${esc(t("extraTitle"))}</h2>`;
    if (!ui.extraOpen) {
      html += `<button class="btn primary block" data-action="extra-open" aria-expanded="false" aria-label="${esc(t("extraAdd"))}">${esc(t("extraAdd"))}</button>`;
    } else {
      html += `<div class="panel">
        <div class="seg" role="group" aria-label="${esc(t("extraDayGroup"))}">
          <button data-action="extra-day" data-day="today" aria-pressed="${ui.extraDay === "today"}" aria-label="${esc(t("extraToday"))}">${esc(t("extraToday"))}</button>
          <button data-action="extra-day" data-day="yesterday" aria-pressed="${ui.extraDay === "yesterday"}" aria-label="${esc(t("extraYesterday"))}">${esc(t("extraYesterday"))}</button>
        </div>
        <input class="field" id="extra-name" type="text" autocomplete="off" enterkeyhint="done"
          placeholder="${esc(t("extraNamePh"))}" aria-label="${esc(t("extraNamePh"))}" value="${esc(ui.extraName)}">
        <div class="chips">${(cfg().extraCategories || []).map((c, i) =>
          `<button class="chip" data-action="extra-add" data-i="${i}" aria-label="${esc(c.label)}">${esc(c.label)}</button>`).join("")}</div>
        <p class="hint">${esc(t("extraPick"))}</p>
        <button class="btn block" style="margin-top:10px" data-action="extra-close" aria-label="${esc(t("extraClose"))}">${esc(t("extraClose"))}</button>
      </div>`;
    }
    if (items.length) {
      html += `<ul class="xlist">${items.map((e) => `<li>
        <span class="n">${esc(e.name)}${e.name !== e.category ? ` <span class="tag">${esc(e.category)}</span>` : ""}${e.date !== today ? ` <span class="tag">· ${esc(t("yesterdayTag"))}</span>` : ""}</span>
        <button class="x" data-action="extra-del" data-id="${esc(e.id)}" aria-label="${esc(t("extraRemove", { name: e.name }))}">×</button>
      </li>`).join("")}</ul>`;
    } else if (!ui.extraOpen) {
      html += `<p class="hint">${esc(t("extraEmpty"))}</p>`;
    }
    $("extra").innerHTML = html;
    if (ui.extraOpen) $("extra-name").addEventListener("input", (e) => { ui.extraName = e.target.value; });
  }
  function addExtra(i) {
    const c = cfg().extraCategories[i];
    const date = ui.extraDay === "today" ? today : yesterday();
    const ts = Date.now();
    const name = ui.extraName.trim() || c.label;
    const id = `${date}_x${ts}`;
    S.log[id] = { id, date, routineId: c.routineId || null, name, group: c.group, quality: null, extra: true, category: c.label, ts };
    save("log", S.log[id]);
    ui.extraOpen = false; ui.extraName = ""; ui.extraDay = "today";
    toast(t(date === today ? "extraSavedToday" : "extraSavedYesterday", { name }));
  }

  // ---------- Books ----------
  const clampPage = (b, v) => Math.max(0, Math.min(b.total, Math.round(Number(v) || 0)));
  function bookCard(b) {
    const draft = ui.bookDraft[b.id];
    const shown = draft != null && draft !== "" ? clampPage(b, draft) : b.read;
    const pct = Math.round((shown / b.total) * 100);
    const left = b.total - shown;
    const todayPages = S.reads[`${today}_${b.id}`]?.pages || 0;
    return `<div class="book" data-book="${esc(b.id)}">
      <div class="title">${esc(b.title)}</div>
      ${b.kind ? `<div class="kind">${esc(b.kind)}</div>` : ""}
      <div class="meta"><span class="pp">${esc(t("bookPages", { page: shown, total: b.total, pct }))}</span>
        <span class="muted lf">${esc(left > 0 ? t("bookLeft", { n: left }) : t("bookDone"))}</span></div>
      <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${b.total}" aria-valuenow="${shown}" aria-label="${esc(b.title)}">
        <span class="ghost" style="width:${pct}%"></span><span class="real" style="width:${Math.min((b.read / b.total) * 100, pct)}%"></span>
      </div>
      ${todayPages ? `<div class="today">${esc(t("bookToday", { n: todayPages }))}</div>` : ""}
      ${b.read >= b.total
        ? `<button class="btn block" style="margin-top:10px" data-action="book-hide" data-id="${esc(b.id)}" aria-label="${esc(t("bookHideAria", { title: b.title }))}">${esc(t("bookHide"))}</button>`
        : `<form data-form="book-page" data-id="${esc(b.id)}">
        <label>${esc(t("bookInputLabel"))}
          <input class="field" type="number" inputmode="numeric" min="0" max="${b.total}" placeholder="${b.read}" value="${esc(draft ?? "")}" data-book-input="${esc(b.id)}">
        </label>
        <button class="btn primary" type="submit" aria-label="${esc(t("bookSaveAria", { title: b.title }))}">${esc(t("bookSave"))}</button>
      </form>`}
    </div>`;
  }
  function renderBooks() {
    const books = S.books.filter((b) => !b.done).sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    $("books").innerHTML = `<h2 id="books-h">${esc(t("booksTitle"))}</h2>${books.length ? books.map(bookCard).join("") : `<p class="empty">${esc(t("booksEmpty"))}</p>`}`;
  }
  function previewBook(id, value) {
    const b = S.books.find((x) => x.id === id);
    ui.bookDraft[id] = value;
    const el = document.querySelector(`.book[data-book="${CSS.escape(id)}"]`);
    const shown = value === "" ? b.read : clampPage(b, value);
    const pct = Math.round((shown / b.total) * 100);
    el.querySelector(".pp").textContent = t("bookPages", { page: shown, total: b.total, pct });
    el.querySelector(".lf").textContent = b.total - shown > 0 ? t("bookLeft", { n: b.total - shown }) : t("bookDone");
    el.querySelector(".ghost").style.width = pct + "%";
    el.querySelector(".real").style.width = Math.min((b.read / b.total) * 100, pct) + "%";
    el.querySelector(".progress").setAttribute("aria-valuenow", shown);
  }
  function saveBookPage(id) {
    const b = S.books.find((x) => x.id === id);
    const draft = ui.bookDraft[id];
    if (draft == null || draft === "") return;
    const page = clampPage(b, draft);
    const delta = page - b.read;
    const key = `${today}_${id}`;
    const pages = Math.max(0, (S.reads[key]?.pages || 0) + delta);
    if (pages) { S.reads[key] = { id: key, bookId: id, date: today, pages }; save("reads", S.reads[key]); }
    else if (S.reads[key]) { delete S.reads[key]; remove("reads", key); }
    b.read = page; save("books", b);
    delete ui.bookDraft[id];
    if (delta > 0) toast(t("bookSaved", { title: b.title, n: delta }));
  }

  // ---------- Reflection ----------
  const moodEmoji = ["😞", "🙁", "😐", "🙂", "😄"];
  function dayRec() {
    if (!S.days[today]) S.days[today] = { date: today, mood: null, energy: null, note: "", photos: [] };
    return S.days[today];
  }
  const saveDay = () => save("days", dayRec());
  async function photoURL(id) {
    if (photoURLs.has(id)) return photoURLs.get(id);
    const rec = await DB.get("photos", id);
    if (!rec || !rec.blob) return "";
    const url = URL.createObjectURL(rec.blob);
    photoURLs.set(id, url);
    return url;
  }
  function hydratePhotos(root) {
    root.querySelectorAll("img[data-photo]").forEach(async (img) => {
      const url = await photoURL(img.dataset.photo);
      if (url) img.src = url;
    });
  }
  async function compressImage(file) {
    const src = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = src;
      await img.decode();
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement("canvas");
      cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      return await new Promise((r) => cv.toBlob(r, "image/jpeg", 0.8));
    } finally { URL.revokeObjectURL(src); }
  }
  function renderReflection() {
    const d = S.days[today] || { mood: null, energy: null, note: "", photos: [] };
    const evening = nowDate().getHours() >= (cfg().reflectionHour ?? 21);
    const sec = $("reflection");
    sec.classList.toggle("is-evening", evening);
    sec.innerHTML = `
      <h2 id="refl-h">${esc(t("reflTitle"))}${evening ? `<span class="now-badge">${esc(t("reflNow"))}</span>` : ""}</h2>
      <div class="scale-h" id="mood-h">${esc(t("reflMood"))}</div>
      <div class="scale" role="group" aria-labelledby="mood-h">${moodEmoji.map((e, i) =>
        `<button data-action="mood" data-v="${i + 1}" aria-pressed="${d.mood === i + 1}" aria-label="${esc(t("reflMoodAria", { n: i + 1 }))}">${e}</button>`).join("")}</div>
      <div class="scale-h" id="energy-h">${esc(t("reflEnergy"))}</div>
      <div class="scale energy" role="group" aria-labelledby="energy-h">${[1, 2, 3, 4, 5].map((n) =>
        `<button data-action="energy" data-v="${n}" aria-pressed="${d.energy === n}" aria-label="${esc(t("reflEnergyAria", { n }))}">${"▮".repeat(n)}</button>`).join("")}</div>
      <textarea class="field" id="note" aria-label="${esc(t("reflNoteLabel"))}" placeholder="${esc(t("reflNotePh"))}">${esc(d.note)}</textarea>
      <div class="photos" aria-label="${esc(t("reflPhotos"))}">
        ${d.photos.map((id, i) => `<div class="ph"><img data-photo="${esc(id)}" alt=""><button class="rm" data-action="photo-del" data-i="${i}" aria-label="${esc(t("reflRemovePhoto", { n: i + 1 }))}">×</button></div>`).join("")}
        ${d.photos.length < 4 ? `<label class="ph-add">${esc(t("reflAddPhoto"))}<input type="file" accept="image/*" multiple id="photo-in" aria-label="${esc(t("reflAddPhotoAria"))}"></label>` : ""}
      </div>
      <p class="saved" id="refl-saved" aria-live="polite"></p>`;
    hydratePhotos(sec);
    let noteTimer;
    $("note").addEventListener("input", (e) => {
      dayRec().note = e.target.value;
      clearTimeout(noteTimer); noteTimer = setTimeout(() => { saveDay(); flashSaved(); }, 400);
    });
    const pin = $("photo-in");
    if (pin) pin.addEventListener("change", async (e) => {
      const rec = dayRec();
      const files = [...e.target.files].slice(0, 4 - rec.photos.length);
      for (const f of files) {
        try {
          const blob = await compressImage(f);
          const id = `p${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          await DB.put("photos", { id, date: today, blob });
          rec.photos.push(id);
        } catch (err) { console.warn(err); toast(t("photoError")); }
      }
      saveDay(); renderReflection(); renderMonth(); flashSaved();
    });
  }
  let savedTimer;
  function flashSaved() {
    const el = $("refl-saved"); if (!el) return;
    el.textContent = t("reflSaved");
    clearTimeout(savedTimer); savedTimer = setTimeout(() => { el.textContent = ""; }, 1500);
    renderMonthLight();
  }

  // ---------- My month ----------
  function monthData() {
    const mp = monthPrefix();
    const entries = Object.values(S.log).filter((e) => e.date.startsWith(mp));
    const byGroup = {};
    entries.forEach((e) => { byGroup[e.group] = (byGroup[e.group] || 0) + 1; });
    const pages = Object.values(S.reads).filter((r) => r.date.startsWith(mp)).reduce((s, r) => s + r.pages, 0);
    const moods = Object.values(S.days).filter((d) => d.date.startsWith(mp) && d.mood);
    const avgMood = moods.length ? moods.reduce((s, d) => s + d.mood, 0) / moods.length : null;
    return { total: entries.length, byGroup, pages, avgMood };
  }
  function chartSVG() {
    const dim = daysInMonth(today), mp = monthPrefix();
    const W = 320, H = 120, padL = 4, padB = 16, top = 6;
    const cw = (W - padL * 2) / dim;
    const y = (v) => top + (H - padB - top) * (1 - v / 5);
    let bars = "", dots = "", labels = "";
    for (let i = 1; i <= dim; i++) {
      const ds = `${mp}-${pad(i)}`;
      const d = S.days[ds];
      const x = padL + (i - 1) * cw;
      if (d && d.mood) bars += `<rect x="${(x + cw * 0.18).toFixed(1)}" y="${y(d.mood).toFixed(1)}" width="${(cw * 0.64).toFixed(1)}" height="${(H - padB - y(d.mood)).toFixed(1)}" rx="1.5" fill="var(--accent)" opacity="${ds === today ? 1 : 0.55}"/>`;
      if (d && d.energy) dots += `<circle cx="${(x + cw / 2).toFixed(1)}" cy="${y(d.energy).toFixed(1)}" r="2.6" fill="var(--accent-2)"/>`;
      if (i === 1 || i % 5 === 0) labels += `<text x="${(x + cw / 2).toFixed(1)}" y="${H - 3}" text-anchor="middle" font-size="8" fill="var(--muted)">${i}</text>`;
      if (ds === today) labels += `<rect x="${x.toFixed(1)}" y="${top - 4}" width="${cw.toFixed(1)}" height="${H - padB - top + 4}" fill="none" stroke="var(--line)" stroke-dasharray="2 2" rx="2"/>`;
    }
    const grid = [1, 3, 5].map((v) => `<line x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="0.6"/>`).join("");
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t("chartAria", { month: L.months[parse(today).getMonth()] }))}">${grid}${bars}${dots}${labels}</svg>`;
  }
  function tilesHTML(m) {
    const show = (k) => (cfg().monthStats || ["total", "byGroup", "pages", "avgMood"]).includes(k);
    let h = "";
    if (show("total")) h += `<div class="tile"><div class="v">${m.total}</div><div class="k">${esc(t("tileDone"))}</div></div>`;
    if (show("pages")) h += `<div class="tile"><div class="v">${m.pages}</div><div class="k">${esc(t("tilePages"))}</div></div>`;
    if (show("avgMood")) h += `<div class="tile"><div class="v">${m.avgMood ? `${moodEmoji[Math.round(m.avgMood) - 1]} ${m.avgMood.toFixed(1)}` : t("noData")}</div><div class="k">${esc(t("tileMood"))}</div></div>`;
    if (show("byGroup")) {
      const gs = Object.entries(m.byGroup).sort((a, b) => b[1] - a[1]);
      h += `<div class="tile ${show("avgMood") ? "" : "wide"}"><div class="k">${esc(t("tileGroups"))}</div><div class="gchips">${gs.map(([g, n]) => `<span class="gchip">${esc(g)} <b>${n}</b></span>`).join("") || esc(t("noData"))}</div></div>`;
    }
    return h;
  }
  function renderMonth() {
    const mp = monthPrefix();
    const photos = Object.values(S.days)
      .filter((d) => d.date.startsWith(mp))
      .sort((a, b) => b.date.localeCompare(a.date))
      .flatMap((d) => d.photos.map((id) => ({ id, date: d.date })));
    const sec = $("month");
    sec.innerHTML = `
      <h2 id="month-h">${esc(t("monthTitle"))}<span class="muted small">${esc(L.months[parse(today).getMonth()])}</span></h2>
      <div class="tiles" id="month-tiles">${tilesHTML(monthData())}</div>
      <div class="chart">
        <h3>${esc(t("chartTitle"))}</h3>
        <div id="chart-box">${chartSVG()}</div>
        <div class="legend"><span><i style="background:var(--accent)"></i>${esc(t("chartMood"))}</span><span class="e"><i style="background:var(--accent-2)"></i>${esc(t("chartEnergy"))}</span></div>
      </div>
      <div class="gallery">
        <h3>${esc(t("galleryTitle"))}</h3>
        ${photos.length ? `<div class="grid">${photos.map((p) => `<button class="ph" data-action="photo-open" data-id="${esc(p.id)}" aria-label="${esc(t("photoOpen", { date: fmtDate(p.date) }))}"><img data-photo="${esc(p.id)}" alt=""></button>`).join("")}</div>` : `<p class="hint">${esc(t("galleryEmpty"))}</p>`}
      </div>`;
    hydratePhotos(sec);
  }
  function renderMonthLight() {
    const tiles = $("month-tiles"), box = $("chart-box");
    if (tiles) tiles.innerHTML = tilesHTML(monthData());
    if (box) box.innerHTML = chartSVG();
  }
  async function openPhoto(id) {
    const url = await photoURL(id);
    if (!url) return;
    const lb = $("lightbox");
    lb.innerHTML = `<img src="${esc(url)}" alt=""><button class="lb-close" data-action="photo-close" aria-label="${esc(t("closeAria"))}">×</button>`;
    lb.hidden = false;
    lb.querySelector(".lb-close").focus();
  }

  // ---------- Schedule and "This month" ----------
  function renderSchedule() {
    const el = $("schedule");
    const open = el.open;
    const list = scheduleFor(today);
    const i = currentIndex(list);
    el.innerHTML = `<summary>${esc(t("scheduleTitle"))}</summary>
      <div class="body">${list.length ? `<ol class="timeline">${list.map(([tm, what], k) =>
        `<li class="${k === i ? "cur" : k < i ? "past" : ""}" ${k === i ? 'aria-current="true"' : ""}><span class="tm">${esc(tm)}</span><span>${esc(what)}</span></li>`).join("")}</ol>` : `<p class="hint">${esc(t("scheduleEmpty"))}</p>`}</div>`;
    el.open = open;
  }
  function renderThisMonth() {
    const el = $("thismonth");
    const open = el.open;
    const entries = Object.values(S.log).filter((e) => e.date.startsWith(monthPrefix()) && e.routineId);
    const rows = S.routines.map((r) => {
      const mine = entries.filter((e) => e.routineId === r.id);
      const qs = mine.map((e) => e.quality).filter(Boolean);
      const avg = qs.length ? (qs.reduce((s, q) => s + q, 0) / qs.length).toFixed(1) : null;
      const target = monthTarget(r);
      const pct = target ? Math.min(100, (mine.length / target) * 100) : 0;
      return `<div class="mrow"><div class="top"><span>${esc(r.name)}</span>
        <span class="nums">${esc(t("thisMonthRow", { fact: mine.length, target }))}${avg ? ` · ${esc(t("avgQuality", { q: avg }))}` : ""}</span></div>
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${mine.length}" aria-label="${esc(r.name)}"><span style="width:${pct}%"></span></div></div>`;
    }).join("");
    el.innerHTML = `<summary>${esc(t("thisMonthTitle"))}</summary><div class="body">${rows}</div>`;
    el.open = open;
  }

  // ---------- Settings ----------
  const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(v) === String(cur) ? "selected" : ""}>${esc(label)}</option>`;
  function sec(id, title, body) {
    return `<details class="card fold" data-sec="${id}" ${ui.openSec.has(id) ? "open" : ""}><summary>${esc(title)}</summary><div class="body">${body}</div></details>`;
  }
  function confirmBtn(action, label, extraCls = "") {
    const armed = ui.confirm === action;
    return `<button class="btn block ${extraCls} ${armed ? "armed" : ""}" data-action="${action}" aria-label="${esc(armed ? t("confirmAgain") : label)}">${esc(armed ? t("confirmAgain") : label)}</button>`;
  }
  function itemRow(kind, id, name, sub) {
    return `<li class="srow"><div class="sname"><div>${esc(name)}</div>${sub ? `<div class="d">${esc(sub)}</div>` : ""}</div>
      <button class="btn small-btn" data-action="edit" data-kind="${kind}" data-id="${esc(id)}" aria-label="${esc(t("editAria", { name }))}">${esc(t("edit"))}</button></li>`;
  }
  const formFoot = (kind, id, name) => `<p class="ferr" aria-live="polite"></p><div class="frow">
    <button type="submit" class="btn primary" aria-label="${esc(t("save"))}">${esc(t("save"))}</button>
    <button type="button" class="btn" data-action="edit-cancel" aria-label="${esc(t("cancel"))}">${esc(t("cancel"))}</button>
    ${id != null ? `<button type="button" class="btn ghost-btn ${ui.confirm === `del:${kind}:${id}` ? "armed" : ""}" data-action="item-del" data-kind="${kind}" data-id="${esc(id)}" aria-label="${esc(ui.confirm === `del:${kind}:${id}` ? t("confirmAgain") : t("delAria", { name }))}">${esc(ui.confirm === `del:${kind}:${id}` ? t("confirmAgain") : t("del"))}</button>` : ""}
  </div>`;
  function groupOptions(cur) {
    const gs = [...(cfg().groups || [])];
    if (cur && !gs.includes(cur)) gs.push(cur);
    if (!gs.length) gs.push("Other");
    return gs.map((g) => opt(g, g, cur)).join("");
  }
  function routineForm(r) {
    const every = r ? !!r.every : false;
    const days = r && r.days ? r.days : [0, 1, 2, 3, 4, 5, 6];
    return `<form class="sform" data-form="routine" data-id="${r ? esc(r.id) : ""}" novalidate>
      <label>${esc(t("fName"))}<input class="field" name="name" value="${esc(r?.name)}" autocomplete="off"></label>
      <label>${esc(t("fGroup"))}<select class="field" name="group">${groupOptions(r?.group)}</select></label>
      <fieldset><legend>${esc(t("fType"))}</legend>
        <label class="radio"><input type="radio" name="type" value="days" ${every ? "" : "checked"}> ${esc(t("typeDays"))}</label>
        <label class="radio"><input type="radio" name="type" value="every" ${every ? "checked" : ""}> ${esc(t("typeEvery"))}</label>
      </fieldset>
      <fieldset class="show-days"><legend>${esc(t("fDays"))}</legend><div class="daypick">
        ${orderedWeekdays().map((d) => `<label><input type="checkbox" name="days" value="${d}" ${days.includes(d) ? "checked" : ""}><span>${esc(L.weekdaysShort[d])}</span></label>`).join("")}
      </div></fieldset>
      <label class="show-every">${esc(t("fEvery"))}<input class="field" type="number" inputmode="numeric" min="1" name="every" value="${esc(r?.every ?? 2)}"></label>
      <label>${esc(t("fDesc"))}<input class="field" name="desc" value="${esc(r?.desc)}" autocomplete="off"></label>
      <label>${esc(t("fTarget"))}<input class="field" type="number" inputmode="numeric" min="1" name="target" value="${esc(r?.target)}"></label>
      <label>${esc(t("fFrom"))}<input class="field" type="date" name="from" value="${esc(r?.from)}"></label>
      ${formFoot("routine", r ? r.id : null, r?.name)}
    </form>`;
  }
  function bookForm(b) {
    return `<form class="sform" data-form="book" data-id="${b ? esc(b.id) : ""}" novalidate>
      <label>${esc(t("fTitle"))}<input class="field" name="title" value="${esc(b?.title)}" autocomplete="off"></label>
      <label>${esc(t("fKind"))}<input class="field" name="kind" value="${esc(b?.kind)}" autocomplete="off"></label>
      <label>${esc(t("fTotal"))}<input class="field" type="number" inputmode="numeric" min="1" name="total" value="${esc(b?.total)}"></label>
      <label>${esc(t("fRead"))}<input class="field" type="number" inputmode="numeric" min="0" name="read" value="${esc(b?.read ?? 0)}"></label>
      <label class="radio"><input type="checkbox" name="done" ${b?.done ? "checked" : ""}> ${esc(t("fDone"))}</label>
      ${formFoot("book", b ? b.id : null, b?.title)}
    </form>`;
  }
  function catForm(c, i) {
    const gs = [...new Set([...(cfg().groups || []), "Other", c?.group].filter(Boolean))];
    return `<form class="sform" data-form="cat" data-id="${i ?? ""}" novalidate>
      <label>${esc(t("fLabel"))}<input class="field" name="label" value="${esc(c?.label)}" autocomplete="off"></label>
      <label>${esc(t("fGroup"))}<select class="field" name="group">${gs.map((g) => opt(g, g, c?.group)).join("")}</select></label>
      <label>${esc(t("fRoutineLink"))}<select class="field" name="routineId">${opt("", t("noLink"), c?.routineId || "")}${S.routines.map((r) => opt(r.id, r.name, c?.routineId || "")).join("")}</select></label>
      ${formFoot("cat", i ?? null, c?.label)}
    </form>`;
  }
  function listSection(kind, items, form, addLabel) {
    const e = ui.edit;
    let h = `<ul class="slist">`;
    items.forEach(({ id, name, sub, obj }) => {
      h += e && e.kind === kind && String(e.id) === String(id) ? `<li class="srow editing">${form(obj, id)}</li>` : itemRow(kind, id, name, sub);
    });
    h += `</ul>`;
    h += e && e.kind === kind && e.id == null ? form(null) : `<button class="btn block" data-action="add" data-kind="${kind}" aria-label="${esc(addLabel)}">${esc(t("add"))}</button>`;
    return h;
  }
  function renderSettings() {
    const c = cfg();
    const lb = S.settings.lastBackup;
    const schedText = (c.schedule?.default || []).map(([tm, w]) => `${tm} ${w}`).join("\n");
    const langs = Object.keys(window.I18N);
    $("settings").innerHTML = `
      <header class="sheader">
        <button class="btn" data-action="settings-close" aria-label="${esc(t("backAria"))}">‹ ${esc(t("back"))}</button>
        <h1 id="settings-h">${esc(t("settingsTitle"))}</h1>
      </header>
      ${sec("look", t("secAppearance"), `
        <label class="flabel">${esc(t("themeLabel"))}<select class="field" data-setting="theme">
          ${opt("auto", t("themeAuto"), S.settings.theme)}${opt("light", t("themeLight"), S.settings.theme)}${opt("dark", t("themeDark"), S.settings.theme)}</select></label>
        <label class="flabel">${esc(t("localeLabel"))}<select class="field" data-setting="locale">
          ${langs.map((l) => opt(l, l === "uk" ? "Українська" : l === "en" ? "English" : l, c.locale || "en")).join("")}</select></label>`)}
      ${sec("routines", t("secRoutines"), listSection("routine",
        S.routines.map((r) => ({ id: r.id, name: r.name, sub: `${r.group} · ${routineSummary(r)}`, obj: r })), routineForm, t("addRoutine")))}
      ${sec("books", t("secBooks"), listSection("book",
        S.books.map((b) => ({ id: b.id, name: b.title, sub: `${b.read} / ${b.total}${b.done ? " · ✓" : ""}`, obj: b })), bookForm, t("addBook")))}
      ${sec("cats", t("secCategories"), listSection("cat",
        (c.extraCategories || []).map((x, i) => ({ id: i, name: x.label, sub: x.group + (x.routineId ? ` → ${S.routines.find((r) => r.id === x.routineId)?.name || x.routineId}` : ""), obj: x })), catForm, t("addCategory")))}
      ${sec("groups", t("secGroups"), `
        <form data-form="groups"><textarea class="field" name="groups" rows="5" aria-label="${esc(t("secGroups"))}">${esc((c.groups || []).join("\n"))}</textarea>
        <p class="hint">${esc(t("groupsHint"))}</p><button class="btn primary block" type="submit" aria-label="${esc(t("save"))}">${esc(t("save"))}</button></form>`)}
      ${sec("schedule", t("secSchedule"), `
        <form data-form="schedule"><textarea class="field mono" name="schedule" rows="9" aria-label="${esc(t("secSchedule"))}">${esc(schedText)}</textarea>
        <p class="hint">${esc(t("scheduleHint"))}</p><p class="ferr" aria-live="polite"></p><button class="btn primary block" type="submit" aria-label="${esc(t("save"))}">${esc(t("save"))}</button></form>`)}
      ${sec("general", t("secGeneral"), `
        <label class="flabel">${esc(t("reflectionHourLabel"))}<select class="field" data-setting="reflectionHour">
          ${Array.from({ length: 24 }, (_, h) => opt(h, `${pad(h)}:00`, c.reflectionHour ?? 21)).join("")}</select></label>
        <label class="flabel">${esc(t("weekStartsLabel"))}<select class="field" data-setting="weekStartsOn">
          ${opt(1, L.weekdays[1], c.weekStartsOn ?? 1)}${opt(0, L.weekdays[0], c.weekStartsOn ?? 1)}</select></label>`)}
      <section class="card">
        <h2>${esc(t("secBackup"))}</h2>
        <p class="hint" style="margin-top:0">${esc(t("backupHint"))}</p>
        <p class="small"><b>${esc(lb ? t("lastBackup", { date: `${fmtDate(lb.slice(0, 10))} ${lb.slice(0, 4)}` }) : t("noBackup"))}</b></p>
        <div class="frow">
          <button class="btn primary" data-action="export" aria-label="${esc(t("exportBtn"))}">${esc(t("exportBtn"))}</button>
          <label class="btn filebtn">${esc(t("importBtn"))}<input type="file" accept="application/json,.json" id="import-in" aria-label="${esc(t("importBtn"))}"></label>
        </div>
        <button class="btn block" style="margin-top:12px" data-action="config-download" aria-label="${esc(t("configBtn"))}">${esc(t("configBtn"))}</button>
        <p class="hint">${esc(t("configHint"))}</p>
      </section>
      ${sec("testing", t("secTesting"), `
        ${confirmBtn("demo", t("demoBtn"))}<p class="hint">${esc(t("demoHint"))}</p>
        <div style="height:12px"></div>
        ${confirmBtn("reset", t("resetBtn"), "ghost-btn")}<p class="hint">${esc(t("resetHint"))}</p>`)}
    `;
    const imp = $("import-in");
    imp.addEventListener("change", (e) => { const f = e.target.files[0]; if (f) importJSON(f); e.target.value = ""; });
  }
  function openSettings() {
    ui.view = "settings"; ui.edit = null; ui.confirm = null;
    $("app").hidden = true; $("settings").hidden = false;
    renderSettings(); window.scrollTo(0, 0);
  }
  function closeSettings() {
    ui.view = "day"; ui.edit = null; ui.confirm = null;
    $("settings").hidden = true; $("app").hidden = false;
    renderAll(); window.scrollTo(0, 0);
  }
  function persistConfig() { saveSettings(); }
  const newId = (p) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

  function submitForm(form) {
    const kind = form.dataset.form;
    const fd = new FormData(form);
    const err = (k) => { form.querySelector(".ferr").textContent = t(k); };
    const id = form.dataset.id;
    const c = cfg();
    if (kind === "routine") {
      const name = String(fd.get("name") || "").trim();
      if (!name) return err("errName");
      const type = fd.get("type");
      const r = id ? S.routines.find((x) => x.id === id) : { id: newId("r"), last: null };
      const next = { id: r.id, name, group: fd.get("group") };
      if (type === "every") {
        const ev = Math.round(Number(fd.get("every")));
        if (!(ev >= 1)) return err("errEvery");
        next.every = ev; next.last = r.every ? r.last ?? null : null;
      } else {
        const days = fd.getAll("days").map(Number);
        if (!days.length) return err("errDays");
        next.days = days.sort();
      }
      const desc = String(fd.get("desc") || "").trim(); if (desc) next.desc = desc;
      const target = Math.round(Number(fd.get("target"))); if (target >= 1) next.target = target;
      const from = fd.get("from"); if (from) next.from = from;
      if (r.order != null) next.order = r.order;
      next.pos = id ? r.pos : S.routines.length;
      if (id) S.routines[S.routines.indexOf(r)] = next; else S.routines.push(next);
      save("routines", next);
    } else if (kind === "book") {
      const title = String(fd.get("title") || "").trim();
      if (!title) return err("errName");
      const total = Math.round(Number(fd.get("total")));
      if (!(total >= 1)) return err("errTotal");
      const b = id ? S.books.find((x) => x.id === id) : { id: newId("b") };
      const next = { id: b.id, title, total, read: Math.max(0, Math.min(total, Math.round(Number(fd.get("read")) || 0))) };
      const kindTxt = String(fd.get("kind") || "").trim(); if (kindTxt) next.kind = kindTxt;
      if (fd.get("done")) next.done = true;
      if (b.order != null) next.order = b.order;
      next.pos = id ? b.pos : S.books.length;
      if (id) S.books[S.books.indexOf(b)] = next; else S.books.push(next);
      save("books", next);
    } else if (kind === "cat") {
      const label = String(fd.get("label") || "").trim();
      if (!label) return err("errName");
      const next = { label, group: fd.get("group") };
      const rid = fd.get("routineId"); if (rid) next.routineId = rid;
      c.extraCategories = c.extraCategories || [];
      if (id !== "") c.extraCategories[Number(id)] = next; else c.extraCategories.push(next);
      persistConfig();
    } else if (kind === "groups") {
      c.groups = [...new Set(String(fd.get("groups") || "").split("\n").map((s) => s.trim()).filter(Boolean))];
      persistConfig();
    } else if (kind === "schedule") {
      const lines = String(fd.get("schedule") || "").split("\n").map((s) => s.trim()).filter(Boolean);
      const out = [];
      for (const ln of lines) {
        const m = ln.match(/^(\d{1,2})[:.](\d{2})\s+(.+)$/);
        if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) { form.querySelector(".ferr").textContent = `«${ln}»?`; return; }
        out.push([`${pad(Number(m[1]))}:${m[2]}`, m[3]]);
      }
      c.schedule = { ...(c.schedule || {}), default: out.sort((a, b) => a[0].localeCompare(b[0])) };
      persistConfig();
    }
    ui.edit = null; ui.confirm = null;
    renderSettings();
    toast(t("savedToast"));
  }
  function deleteItem(kind, id) {
    if (kind === "routine") { S.routines = S.routines.filter((r) => r.id !== id); remove("routines", id); }
    else if (kind === "book") { S.books = S.books.filter((b) => b.id !== id); remove("books", id); }
    else if (kind === "cat") { cfg().extraCategories.splice(Number(id), 1); persistConfig(); }
    ui.edit = null; ui.confirm = null;
    renderSettings(); toast(t("deletedToast"));
  }

  // ---------- Export / import ----------
  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  const blobToDataURL = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
  function dataURLToBlob(url) {
    const [head, b64] = url.split(",");
    const type = (head.match(/data:([^;]+)/) || [])[1] || "image/jpeg";
    const bin = atob(b64); const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type });
  }
  async function exportJSON() {
    S.settings.lastBackup = new Date().toISOString();
    await DB.put("settings", S.settings);
    const photos = await DB.getAll("photos");
    const data = {
      app: "my-day", version: 1, exportedAt: S.settings.lastBackup,
      settings: S.settings, routines: S.routines, books: S.books,
      log: Object.values(S.log), reads: Object.values(S.reads), days: Object.values(S.days),
      photos: await Promise.all(photos.map(async (p) => ({ id: p.id, date: p.date, data: await blobToDataURL(p.blob) })))
    };
    download(`my-day-backup-${today}.json`, JSON.stringify(data), "application/json");
    renderSettings(); toast(t("exportDone"));
  }
  async function importJSON(file) {
    let data;
    try { data = JSON.parse(await file.text()); } catch (e) { data = null; }
    if (!data || data.app !== "my-day" || !data.settings || !Array.isArray(data.routines)) { toast(t("importError")); return; }
    const settings = { ...data.settings, key: "settings", fileConfig: fileConfig() }; // the backup takes priority over config.js
    await DB.clearAll();
    await Promise.all([
      DB.put("settings", settings),
      DB.replaceAll("routines", data.routines || []),
      DB.replaceAll("books", data.books || []),
      DB.replaceAll("log", data.log || []),
      DB.replaceAll("reads", data.reads || []),
      DB.replaceAll("days", data.days || []),
      DB.replaceAll("photos", (data.photos || []).map((p) => ({ id: p.id, date: p.date, blob: dataURLToBlob(p.data) })))
    ]);
    photoURLs.forEach((u) => URL.revokeObjectURL(u)); photoURLs.clear();
    await load(); applyLocale(); applyTheme();
    renderSettings(); toast(t("importDone"));
  }
  function downloadConfig() {
    const c = { ...cfg(), routines: S.routines.map(routineDef), books: S.books.map((b) => { const { done, pos, ...x } = b; return x; }) };
    const head = "// Routine Tracker config, saved from the app. Put it in the repo root in place of the old config.js.\n";
    download("config.js", `${head}window.APP_CONFIG = ${JSON.stringify(c, null, 2)};\n`, "text/javascript");
  }
  async function fillDemo() {
    const res = await window.DEMO.build({
      routines: S.routines.map((r) => ({ ...r })), books: S.books.map((b) => ({ ...b })),
      categories: cfg().extraCategories || [], today
    });
    const mp = monthPrefix();
    const keep = (e) => !(e.date.startsWith(mp) && e.date < today);
    // Today's records stay; for every-routines done today, prevLast is recalculated.
    const log = Object.values(S.log).filter(keep);
    log.filter((e) => e.date === today && e.routineId && !e.extra).forEach((e) => {
      const r = res.routines.find((x) => x.id === e.routineId);
      if (r && r.every) { e.prevLast = r.last; r.last = today; }
    });
    const allLog = log.concat(res.log);
    const reads = Object.values(S.reads).filter(keep).concat(res.reads);
    const days = Object.values(S.days).filter(keep).concat(res.days);
    const oldPhotos = (await DB.getAll("photos")).filter(keep);
    await Promise.all([
      DB.replaceAll("log", allLog), DB.replaceAll("reads", reads), DB.replaceAll("days", days),
      DB.replaceAll("photos", oldPhotos.concat(res.photos)),
      DB.replaceAll("routines", res.routines), DB.replaceAll("books", res.books)
    ]);
    S.log = byKey(allLog, "id"); S.reads = byKey(reads, "id"); S.days = byKey(days, "date");
    S.routines = byPos(res.routines); S.books = byPos(res.books);
    toast(t("demoDone"));
  }
  async function resetAll() {
    await DB.clearAll();
    toast(t("resetDone"));
    setTimeout(() => location.reload(), 600);
  }

  // ---------- Theme, language, toast ----------
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  function applyTheme() {
    const root = document.documentElement;
    const th = S.settings?.theme || "auto";
    root.dataset.theme = th;
    root.classList.toggle("is-dark", th === "dark" || (th === "auto" && mq.matches));
  }
  if (mq.addEventListener) mq.addEventListener("change", applyTheme);
  function applyLocale() {
    const loc = cfg().locale || "en";
    L = window.I18N[loc] || window.I18N.en;
    document.documentElement.lang = loc;
    document.title = t("appTitle");
  }
  let toastTimer;
  function toast(msg) {
    const el = $("toast");
    el.textContent = msg; el.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
  }

  // ---------- Render everything ----------
  function renderAll() {
    applyTheme();
    renderHeader(); renderNowNext(); renderRoutines(); renderExtra(); renderBooks();
    renderReflection(); renderMonth(); renderSchedule(); renderThisMonth();
    $("footer-settings").textContent = t("footerSettings");
    $("footer-settings").setAttribute("aria-label", t("footerSettings"));
  }

  // ---------- Events ----------
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-action]");
    if (!b) {
      if (e.target.id === "lightbox") $("lightbox").hidden = true;
      return;
    }
    const a = b.dataset.action;
    // Actions confirmed by a second tap
    const needsConfirm = a === "demo" || a === "reset" || a === "item-del";
    const confirmKey = a === "item-del" ? `del:${b.dataset.kind}:${b.dataset.id}` : a;
    if (needsConfirm && ui.confirm !== confirmKey) { ui.confirm = confirmKey; renderSettings(); return; }
    if (a !== "edit-cancel" && !needsConfirm) ui.confirm = null;

    if (a === "toggle") {
      toggleRoutine(b.dataset.id);
      renderHeader(); renderRoutines(); renderMonthLight(); renderThisMonth();
      const again = document.querySelector(`[data-action="toggle"][data-id="${CSS.escape(b.dataset.id)}"]`);
      if (again) again.focus({ preventScroll: true });
    } else if (a === "rate") {
      const entry = S.log[`${today}_${b.dataset.id}`];
      const q = Number(b.dataset.q);
      entry.quality = entry.quality === q ? null : q; // tapping the same star again clears the rating
      save("log", entry);
      renderRoutines(); renderThisMonth();
    } else if (a === "extra-open") {
      ui.extraOpen = true; renderExtra(); $("extra-name").focus({ preventScroll: true });
    } else if (a === "extra-close") {
      ui.extraOpen = false; ui.extraName = ""; renderExtra();
    } else if (a === "extra-day") {
      ui.extraDay = b.dataset.day; renderExtra();
    } else if (a === "extra-add") {
      addExtra(Number(b.dataset.i));
      renderHeader(); renderExtra(); renderMonthLight(); renderThisMonth();
    } else if (a === "extra-del") {
      delete S.log[b.dataset.id]; remove("log", b.dataset.id);
      renderHeader(); renderExtra(); renderMonthLight(); renderThisMonth();
    } else if (a === "book-hide") {
      const bk = S.books.find((x) => x.id === b.dataset.id); bk.done = true; save("books", bk); renderBooks();
    } else if (a === "mood" || a === "energy") {
      const rec = dayRec(); const v = Number(b.dataset.v);
      rec[a] = rec[a] === v ? null : v;
      saveDay(); renderReflection(); flashSaved();
    } else if (a === "photo-del") {
      const rec = dayRec(); const [id] = rec.photos.splice(Number(b.dataset.i), 1);
      remove("photos", id);
      if (photoURLs.has(id)) { URL.revokeObjectURL(photoURLs.get(id)); photoURLs.delete(id); }
      saveDay(); renderReflection(); renderMonth();
    } else if (a === "photo-open") {
      openPhoto(b.dataset.id);
    } else if (a === "photo-close") {
      $("lightbox").hidden = true;
    } else if (a === "settings-open") {
      openSettings();
    } else if (a === "settings-close") {
      closeSettings();
    } else if (a === "add") {
      ui.edit = { kind: b.dataset.kind, id: null }; renderSettings(); focusForm();
    } else if (a === "edit") {
      ui.edit = { kind: b.dataset.kind, id: b.dataset.id }; renderSettings(); focusForm();
    } else if (a === "edit-cancel") {
      ui.edit = null; ui.confirm = null; renderSettings();
    } else if (a === "item-del") {
      deleteItem(b.dataset.kind, b.dataset.id);
    } else if (a === "export") {
      exportJSON();
    } else if (a === "config-download") {
      downloadConfig();
    } else if (a === "demo") {
      ui.confirm = null; await fillDemo(); renderSettings();
    } else if (a === "reset") {
      resetAll();
    }
  });
  function focusForm() { const f = document.querySelector(".sform input, .sform select"); if (f) f.focus({ preventScroll: false }); }

  document.addEventListener("input", (e) => {
    const id = e.target.dataset && e.target.dataset.bookInput;
    if (id) previewBook(id, e.target.value);
  });
  document.addEventListener("change", (e) => {
    const k = e.target.dataset && e.target.dataset.setting;
    if (!k) return;
    if (k === "theme") { S.settings.theme = e.target.value; applyTheme(); }
    else if (k === "locale") { cfg().locale = e.target.value; applyLocale(); }
    else cfg()[k] = Number(e.target.value);
    saveSettings(); renderSettings();
  });
  document.addEventListener("submit", (e) => {
    const f = e.target;
    e.preventDefault();
    if (f.dataset.form === "book-page") {
      saveBookPage(f.dataset.id);
      renderBooks(); renderMonthLight();
      if (document.activeElement) document.activeElement.blur(); // hide the keyboard
    } else if (f.dataset.form) submitForm(f);
  });
  document.addEventListener("toggle", (e) => {
    const s = e.target.dataset && e.target.dataset.sec;
    if (s) { if (e.target.open) ui.openSec.add(s); else ui.openSec.delete(s); }
  }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("lightbox").hidden = true; });

  // New day or returning to the app: re-render.
  function tick() {
    const d = ymd(nowDate());
    if (d !== today) { today = d; ui.bookDraft = {}; if (ui.view === "day") renderAll(); return; }
    if (ui.view === "day") { renderNowNext(); renderSchedule(); renderReflectionHighlight(); }
  }
  function renderReflectionHighlight() {
    const evening = nowDate().getHours() >= (cfg().reflectionHour ?? 21);
    if ($("reflection").classList.contains("is-evening") !== evening) renderReflection();
  }
  setInterval(tick, 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });

  // ---------- Start ----------
  const persistent = await DB.init();
  if (!persistent) { $("storage-warn").hidden = false; }
  let merged = false;
  try { merged = await load(); } catch (e) { console.error(e); }
  applyLocale();
  if (!persistent) $("storage-warn").textContent = t("storageWarn");
  renderAll();
  if (merged) toast(t("configMerged"));
  document.documentElement.classList.add("ready");

  // Offline mode: only over https or localhost (GitHub Pages qualifies).
  if ("serviceWorker" in navigator && (location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname))) {
    navigator.serviceWorker.register("sw.js").catch((e) => console.warn("SW:", e));
  }
})();
