// Demo data for testing: fills the current month up to yesterday.
// Called from Settings → "For testing". Not used in normal operation.
window.DEMO = (function () {
  "use strict";
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
  const diff = (a, b) => Math.round((parse(a) - parse(b)) / 864e5);

  function photoBlob(c1, c2) {
    const cv = document.createElement("canvas");
    cv.width = 480; cv.height = 480;
    const g = cv.getContext("2d");
    const gr = g.createLinearGradient(0, 0, 480, 480);
    gr.addColorStop(0, c1); gr.addColorStop(1, c2);
    g.fillStyle = gr; g.fillRect(0, 0, 480, 480);
    g.fillStyle = "rgba(255,255,255,.35)";
    g.beginPath(); g.arc(340, 150, 70, 0, Math.PI * 2); g.fill();
    return new Promise((r) => cv.toBlob(r, "image/jpeg", 0.8));
  }

  // routines/books are copies; the function updates their last/read.
  async function build({ routines, books, categories, today }) {
    const r = rng(Number(today.replace(/-/g, "")));
    const monthStart = today.slice(0, 8) + "01";
    const log = [], reads = [], days = [], photos = [];
    routines.forEach((x) => { if (x.every) x.last = addDays(monthStart, -1 - Math.floor(r() * x.every)); });
    const tones = [["#f4b860", "#e5989b"], ["#8ab6d6", "#b5a6e0"], ["#a7c957", "#84c7b8"]];
    let photoN = 0;

    for (let ds = monthStart; ds < today; ds = addDays(ds, 1)) {
      const wd = parse(ds).getDay();
      routines.forEach((x) => {
        let due = false;
        if (x.days) due = x.days.includes(wd);
        else if (x.every) due = !x.last || diff(ds, x.last) >= x.every;
        if (x.from && ds < x.from) due = false;
        if (!due || r() > 0.78) return;
        log.push({
          id: `${ds}_${x.id}`, date: ds, routineId: x.id, name: x.name, group: x.group,
          quality: r() < 0.15 ? null : 3 + Math.floor(r() * 3),
          prevLast: x.every ? x.last : null, ts: parse(ds).getTime() + 9 * 36e5
        });
        if (x.every) x.last = ds;
      });
      if (categories.length && r() < 0.35) {
        const c = categories[Math.floor(r() * categories.length)];
        const ts = parse(ds).getTime() + 15 * 36e5;
        log.push({ id: `${ds}_x${ts}`, date: ds, routineId: c.routineId || null, name: c.label, group: c.group, quality: null, extra: true, category: c.label, ts });
      }
      books.forEach((b, i) => {
        if (b.done || b.read >= b.total) return;
        if (r() < (i === 0 ? 0.75 : 0.5)) {
          const p = Math.min(b.total - b.read, 6 + Math.floor(r() * 22));
          if (p <= 0) return;
          reads.push({ id: `${ds}_${b.id}`, bookId: b.id, date: ds, pages: p });
          b.read += p;
        }
      });
      if (r() < 0.85) {
        const ph = [];
        if (photoN < 3 && r() < 0.35) {
          const id = `demo_${ds}`;
          photos.push({ id, date: ds, blob: await photoBlob(...tones[photoN++]) });
          ph.push(id);
        }
        days.push({ date: ds, mood: 2 + Math.floor(r() * 4), energy: 1 + Math.floor(r() * 5), note: "", photos: ph });
      }
    }
    return { log, reads, days, photos, routines, books };
  }

  return { build };
})();
