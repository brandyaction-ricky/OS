/* eslint-disable @typescript-eslint/no-require-imports -- playwright is found through NODE_PATH, which import does not read */
// 최신정보형 [글 n] 원문 캡처: 원고의 출처 주소를 열어 원문이 적힌 자리를 찍고, 원문 줄과 둘레 글줄의 자리를 잰다. 자르는 것은 r16.py take_sources.
//   node source_shot.js <폴더>   jobs.json [{key, url, quotes: [[조각, …], …]}]  →  <key>.json {shots: [{img, scale, rows, marks, q}], missing, pdf, error}
// 엔진의 capture.js 는 문단(p · li …) 안의 한 문장만 찾는다: 통째로 <pre> 인 옛 편지(1989 주주 편지)와 PDF 는 못 찍어 따로 둔다.
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const DIR = process.argv[2], WIDTH = 860, HEIGHT = 1500, SCALE = 2, FAR = 620;   // the two quotes of one picture are at most FAR apart

/** In the page: where each quote stands (letters and digits only, so quotation marks, dashes and line breaks do not matter). */
function find(quotes) {
  for (const e of document.querySelectorAll('body *')) if (['fixed', 'sticky'].includes(getComputedStyle(e).position)) e.style.setProperty('display', 'none', 'important');
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.parentElement.closest('script, style, noscript, template') || !n.parentElement.getClientRects().length ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  let flat = ''; const at = [];
  for (let n; (n = walk.nextNode());) for (let i = 0; i < n.data.length; i++) for (const c of n.data[i].normalize('NFKD').toLowerCase()) if (/[\p{L}\p{N}]/u.test(c)) { flat += c; at.push([n, i]); }
  const box = (r) => [r.left + scrollX, r.top + scrollY, r.width, r.height];
  const rects = (from, to) => { const r = document.createRange(); r.setStart(from[0], from[1]); r.setEnd(to[0], to[1] + 1); return [...r.getClientRects()].filter((q) => q.width > 2 && q.height > 4).map(box); };
  const spots = quotes.map((parts) => {
    let pos = 0; const marks = []; let el = null;
    for (const part of parts) {
      const want = [...part.normalize('NFKD').toLowerCase()].filter((c) => /[\p{L}\p{N}]/u.test(c)).join(''), a = flat.indexOf(want, pos);
      if (!want || a < 0) return null;
      pos = a + want.length; el ??= at[a][0].parentElement;
      // the marks that close the sentence belong to it
      const end = [...at[pos - 1]]; while (/["'”’.,!?)%]/.test(end[0].data[end[1] + 1] ?? '')) end[1]++;
      marks.push(...rects(at[a], end));
    }
    while (el.parentElement && getComputedStyle(el).display.startsWith('inline')) el = el.parentElement;
    const { left, right } = el.getBoundingClientRect();
    return { marks, left: left + scrollX, right: right + scrollX, q: parts.join(' … ') };
  });
  // every line of text on the page, to be cut between lines
  const rows = []; let last = null;
  for (const [n] of at) if (n !== last) { last = n; const r = document.createRange(); r.selectNodeContents(n); rows.push(...[...r.getClientRects()].filter((q) => q.width > 2 && q.height > 4).map(box)); }
  return { spots, rows };
}
/** One mark a line: a link or a bold word in the sentence splits its rectangle. */
const lines = (marks) => Object.values(marks.reduce((out, [x, y, w, h]) => { const k = Object.keys(out).find((q) => Math.abs(q - (y + h / 2)) < h / 2) ?? y + h / 2, o = out[k]; out[k] = o ? [Math.min(o[0], x), Math.min(o[1], y), Math.max(o[0] + o[2], x + w) - Math.min(o[0], x), Math.max(o[3], h)] : [x, y, w, h]; return out; }, {})).sort((a, b) => a[1] - b[1]);

(async () => {
  const b = await chromium.launch(process.env.PW_EXE ? { executablePath: process.env.PW_EXE } : {});
  try {
    const ctx = await b.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: SCALE, locale: 'en-US', userAgent: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${b.version().split('.')[0]}.0.0.0 Safari/537.36` });
    for (const { key, url, quotes } of JSON.parse(fs.readFileSync(path.join(DIR, 'jobs.json'), 'utf8'))) {
      const out = (value) => fs.writeFileSync(path.join(DIR, `${key}.json`), JSON.stringify(value));
      try {
        if (/\.pdf$/i.test(new URL(url).pathname)) {
          const res = await ctx.request.get(url, { timeout: 60000 });
          if (!res.ok()) throw new Error(String(res.status()));
          fs.writeFileSync(path.join(DIR, `${key}.pdf`), await res.body());
          out({ pdf: true }); continue;
        }
        const page = await ctx.newPage();
        const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
        if (res && res.status() >= 400) throw new Error(String(res.status()));
        await page.waitForTimeout(2500);
        const { spots, rows } = await page.evaluate(find, quotes), found = spots.filter(Boolean).map((s) => ({ ...s, marks: lines(s.marks) })).filter((s) => s.marks.length).sort((p, q) => p.marks[0][1] - q.marks[0][1]);
        const groups = [];
        for (const s of found) { const g = groups.at(-1), end = s.marks.at(-1); if (g && end[1] + end[3] - g[0].marks[0][1] < FAR) g.push(s); else groups.push([s]); }
        const shots = [];
        for (const g of groups) {
          const marks = lines(g.flatMap((s) => s.marks)), left = Math.min(...g.map((s) => s.left)) - 4, right = Math.max(...g.map((s) => s.right)) + 4, img = `${key}_page${shots.length + 1}.png`;
          const top = await page.evaluate((y) => { scrollTo({ top: Math.max(0, y), behavior: 'instant' }); return scrollY; }, marks[0][1] - 300);
          await page.waitForTimeout(400);
          await page.screenshot({ path: path.join(DIR, img), animations: 'disabled' });
          const here = ([x, y, w, h]) => [x, y - top, w, h];
          shots.push({ img, scale: SCALE, q: g.map((s) => s.q).join(' / '), marks: marks.map(here), rows: rows.filter(([x, y, w, h]) => x >= left && x + w <= right && y >= top && y + h <= top + HEIGHT).map(here) });
        }
        await page.close();
        out(shots.length ? { shots, missing: quotes.length - found.length } : { error: '원고의 원문이 그 페이지에 없어요' });
      } catch (e) { console.error(`r16: 원문 ${key} — ${String(e.message || e).slice(0, 160)}`); out({ error: '출처 페이지를 열지 못했어요' }); }
    }
  } finally { await b.close(); }
})().catch((e) => { console.error('r16: 원문 캡처를 하지 못했습니다 — ' + String(e.message || e).slice(0, 200)); process.exit(1); });
