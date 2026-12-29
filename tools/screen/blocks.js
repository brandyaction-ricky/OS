// 「익숙한 화면」 부품 조립 (2026-12-23): one scene = one to four columns of parts, each part a list of rows, all as data (the OS checks it:
// lib/screen-storyboard.ts). This file only turns that data into the 베이직한 생각 engine's own pieces (engine.js · lib.js · parts.js, kept
// outside the repository), so everything looks as the hand-made videos do. Times are seconds; `on` names a part, row or message by its id.
{
const TN = { red: "#f0202c", blue: "#2f6bff", gray: "#8e8e93", black: "#111", white: "#fff", yellow: "#ffd400", green: "#1f9d57" };
const TC = { red: "hh", blue: "blu", gray: "mut", green: "grn" };
const px = (v, d) => typeof v == "number" ? v : ({ s: 32, m: 42, l: 56, xl: 84, xxl: 130 })[v] || d;
const tx = (x) => hx(x).replace(/~~(.+?)~~/g, '<s style="color:#aaa;font-weight:500">$1</s>');
const io = (r, fx = "up") => r.at == null && r.out == null ? "" : `data-fx="${fx}" ${r.at != null ? `data-in="${r.at}"` : ""} ${r.out != null ? `data-out="${r.out}"` : ""}`;
const ident = (r) => r.id ? `id="${r.id}"` : "";
const toned = (html, tone) => TC[tone] ? `<span class="${TC[tone]}">${html}</span>` : html;
// A changing text sits in a data-tx attribute, which the engine cuts at ; and : — those characters are swapped for look-alikes.
const inAttr = (c) => toned(hx(String(c.text).replace(/[;<>&"]/g, (m) => ({ ";": ",", "<": "〈", ">": "〉", "&": "＆", '"': "”" })[m])), c.tone).replace(/"/g, "'");
const chg = (x, list, tone) => list?.length ? `<span data-tx="${list.map((c) => `${c.at}:${inAttr(c)}`).join(";")}">${toned(tx(x), tone)}</span>` : toned(tx(x), tone);
const crossed = (html, r) => r.strike == null && r.dim == null ? html
  : `<span data-cls="${[r.strike != null ? `${r.strike}:mk` : "", r.dim != null ? `${r.dim}:dm` : ""].filter(Boolean).join(";")}">${html}</span>`;
const counting = (v) => `<span data-num="${v.at},${+(v.at + (v.for || 0.9)).toFixed(2)},${v.from ?? 0},${v.to},${v.decimals || 0}">${v.from ?? 0}</span>${tx(v.unit || "")}`;
const typing = (list, more = "") => `<span class="f1" data-types='${JSON.stringify(list.map((x) => [x.at, x.text, x.for])).replace(/&/g, "&amp;").replace(/'/g, "&#39;")}' data-caret0="${list[0].at - 0.3}" ${more}></span>`;
// A value at the right end of a row: a word, one that appears or changes, or a number that counts.
const value = (v) => { if (v == null) return ""; const o = typeof v == "object" ? v : { text: v };
  return `<span style="white-space:nowrap;${o.size ? `font-size:${px(o.size)}px;font-weight:900;` : ""}" ${o.to == null ? io(o) : ""}>${o.to != null ? toned(counting(o), o.tone) : chg(o.text, o.change, o.tone)}</span>`; };
const thumb = (r, s) => r.image ? `<img class="im" src="a/${r.image}" style="width:${s}px;height:${s}px;border-radius:${Math.round(s * 0.14)}px;flex:none">` : "";
const face = (r, s) => r.face ? av2(hx(r.face), s, r.face === "나" ? "#444" : undefined) : "";
const toggle = (w) => `<span class="tg ${w.on ? "on" : ""}" ${w.on ? 'data-hon="1"' : ""} ${w.at != null ? `data-cls="${w.at}:${w.on ? "-" : ""}on"` : ""}></span>`;
const check = (c) => `<span class="ck ${c === true ? "on" : ""}" style="border-color:${c === true ? "" : "#b5b5bb"}" ${c && c.at != null ? `data-cls="${c.at}:on"` : ""}></span>`;
const mark = (m) => `<span class="${m.text === "x" ? "hh" : "grn"}" ${io({ at: m.at }, "big")} style="font-size:1.25em;font-weight:900;line-height:1">${m.text === "x" ? "✕" : "✓"}</span>`;
const small = (t) => tag(tx(t.text), t.tone === "yellow" || t.tone === "white" ? "#111" : "#fff", TN[t.tone] || TN.red, io(t, "big"), px(t.size, 34));
const isItem = (r) => (r.row || "text") === "text" && ["right", "check", "image", "face", "switch", "mark", "tag"].some((k) => r[k] != null);

// a settings row (이름 · 값이나 스위치) of a phone goes into the phone's white group
const isSetting = (r) => (r.row || "text") === "text" && (r.right != null || r.switch) && !["check", "image", "face"].some((k) => r[k] != null);

const ROW = {
  // The usual row. c: { fs text size, center, group: settings rows }
  text: (r, c) => {
    const item = isItem(r), fs = px(r.size, item ? Math.min(c.fs, 44) : c.fs), center = r.center ?? (c.center && !item);
    const words = `${crossed(r.typed ? typing(r.typed) : chg(r.text, r.change, r.tone), r)}`;
    const end = value(r.right) + (r.switch ? toggle(r.switch) : "") + (r.mark && r.check != null ? mark(r.mark) : "") + (r.tag ? small(r.tag) : "");
    if (c.group && isSetting(r)) return sr(words, end, { id: r.id, at: io(r), s: r.sub && `<span ${io({ at: r.subAt }, "none")}>${tx(r.sub)}</span>` });
    return `<div ${ident(r)} class="row" ${io(r)} style="margin:0 ${c.side}px;padding:${item ? (c.paper ? 13 : 20) : 12}px 0;gap:24px;font-size:${fs}px;font-weight:${r.size === "s" ? 600 : fs > 50 ? 900 : 700};line-height:1.3;${center ? "text-align:center;" : ""}${c.line ? "border-bottom:2px solid #eaeaee;" : ""}">${
      r.check != null ? check(r.check) : r.mark ? mark(r.mark) : ""}${thumb(r, 96)}${face(r, 76)}<span class="f1">${words}${r.sub ? `<div style="font-size:${Math.round(Math.max(26, fs * 0.68))}px;color:#777;font-weight:600;margin-top:4px" ${io({ at: r.subAt }, "none")}>${tx(r.sub)}</div>` : ""}</span>${end}</div>`;
  },
  hr: (r, c) => `<hr ${ident(r)} ${io(r)} style="border:0;border-top:${c.paper ? "3px dashed #bbb" : "2px solid #e4e4ea"};margin:18px ${c.side}px">`,
  post: (r) => post(tx(r.who), chg(r.text, r.change), tx(r.ago || ""), `${ident(r)} ${io(r)}`),
  chips: (r, c) => `<div ${ident(r)} class="row" ${io(r)} style="margin:0 ${c.side}px;padding:14px 0;gap:14px;flex-wrap:wrap">${r.items.map((x) =>
    `<span class="chip" ${ident(x)} ${x.at != null ? io(x) : ""} style="font-size:34px" ${x.on != null || x.dim != null ? `data-cls="${x.on != null ? `${x.on}:on` : `${x.dim}:dm`}"` : ""}>${tx(x.text)}</span>`).join("")}</div>`,
  input: (r, c) => `<div ${ident(r)} ${io(r)} style="margin:0 ${c.side}px;padding:12px 0">${r.label ? `<div style="font-size:32px;font-weight:700;color:#555;margin-bottom:8px">${tx(r.label)}</div>` : ""}<div class="inp row" style="font-size:38px;font-weight:600;background:#fff;color:#111;border-color:#c9c9cf;${r.search ? "border-radius:44px" : ""}">${
    r.search ? ic(I.s, 34, "#888") : ""}${r.typed ? typing(r.typed, `data-ph="${tx(r.text || "")}"`) : `<span class="${r.empty ? "mut" : ""}">${tx(r.text)}</span>`}</div></div>`,
  button: (r, c) => `<div ${r.items ? ident(r) : ""} ${io(r)} class="row" style="margin:0 ${c.side}px;padding:16px 0;gap:18px">${(r.items || [r]).map((b) => { const off = b.change?.[0];
    return `<div class="btn f1 ${b.tone === "gray" ? "gh" : ""}" ${ident(b)} style="font-size:36px;padding:20px 26px;${b.tone === "red" ? "background:#f0202c" : ""}" ${off ? `data-cls="${off.at}:${b.dead ? "off" : "gh"}"` : ""}>${chg(b.text, b.change)}</div>`; }).join("")}</div>`,
  // 확인 창의 맨 아래 단추 두 개. gone: that button's words disappear at that second.
  choice: (r) => `<div ${ident(r)} ${io(r)} class="row" style="border-top:3px solid #ddd;gap:0;margin-top:26px">${r.items.map((b, i) => `<div class="f1 ct" ${ident(b)} style="padding:30px 0;font-size:48px;font-weight:800;color:${TN[b.tone] || TN.blue};${i ? "border-left:3px solid #ddd" : ""}"><span ${b.gone != null ? `data-tx="${b.gone}: "` : ""}>${tx(b.text)}</span></div>`).join("")}</div>`,
  stars: (r, c) => `<div ${ident(r)} ${io(r)} class="row" style="margin:0 ${c.side}px;padding:14px 0;gap:26px;font-size:${px(r.size, 44)}px;font-weight:800;${c.center && !r.text ? "justify-content:center" : ""}">${r.text ? `<span class="f1">${tx(r.text)}</span>` : ""}${stars(r.stars, Math.round(px(r.size, 44) * 1.1))}</div>`,
  bar: (r, c) => { const at = r.fillAt ?? r.at ?? 0, col = TN[r.tone] || TN.blue, wide = Math.max(0, Math.min(100, 100 * r.value / (r.max || 100)));
    return `<div ${ident(r)} ${io(r)} style="margin:0 ${c.side}px;padding:16px 0"><div class="row sb" style="font-size:42px;font-weight:800"><span>${tx(r.text)}</span><span style="color:${col};white-space:nowrap">${r.word ? tx(r.word) : counting({ from: 0, to: r.value, at, for: 0.8, unit: r.unit ?? "%", decimals: r.decimals })}</span></div><div class="bar" style="height:26px;border-radius:13px;margin-top:12px;background:#e8e8ee"><i style="background:${col};border-radius:13px" data-kf='[[0,{"wp":0}],[${at},{"wp":${wide}},${r.for || 0.8}]]'></i></div></div>`; },
  num: (r, c) => `<div ${ident(r)} ${io(r)} style="margin:0 ${c.side}px;padding:6px 0;font-size:${px(r.size, 130)}px;font-weight:900;letter-spacing:-.05em;line-height:1.2;color:${TN[r.tone] || "inherit"};white-space:nowrap;${r.center ?? c.center ? "text-align:center" : ""}">${counting({ ...r, at: r.runAt })}</div>`,
  photo: (r) => `<img class="im" ${ident(r)} ${io(r)} src="a/${r.image}" style="width:100%;height:${r.h || 280}px">`,
  tags: (r, c) => `<div ${ident(r)} class="row" style="margin:0 ${c.side}px;padding:16px 0;gap:16px;flex-wrap:wrap;${r.center ?? c.center ? "justify-content:center" : ""}">${r.items.map((x) => `<span ${ident(x)}>${small({ size: 42, ...x })}</span>`).join("")}</div>`,
  bubble: (r, c) => `<div class="col" style="margin:0 ${c.side}px;padding:9px 0"><div ${ident(r)} ${io(r)} style="align-self:${r.me ? "flex-end" : "flex-start"};background:${r.me ? "#fee500" : TN[r.tone] || "#eef0f4"};color:${["red", "blue"].includes(r.tone) ? "#fff" : "#111"};font-size:${px(r.size, 40)}px;font-weight:700;border-radius:24px;padding:16px 26px;line-height:1.3">${tx(r.text)}</div></div>`,
  // 폴더 · 사물 나란히. icon: 이모지, pick: 그때 골라짐
  tiles: (r, c) => `<div ${ident(r)} ${io(r)} class="row" style="justify-content:center;gap:${r.items.length > 2 ? 50 : 120}px;padding:34px ${c.side}px">${r.items.map((x) => `<div ${ident(x)} class="col" style="align-items:center;gap:10px;padding:20px 36px;border-radius:18px" ${x.pick != null ? `data-cls="${x.pick}:pk"` : ""}>${x.image ? thumb(x, 190) : `<div style="font-size:140px;line-height:1.15">${hx(x.icon)}</div>`}<div style="font-size:40px;font-weight:800">${tx(x.text)}</div>${x.sub ? `<div style="font-size:28px;color:#888;font-weight:600">${tx(x.sub)}</div>` : ""}</div>`).join("")}</div>`,
};
const list = (rows, c) => { let out = "", group = "";
  const flush = () => { if (group) out += `<div style="padding:10px 26px">${sg(group, 0).replace("width:0px", "width:100%")}</div>`; group = ""; };
  rows.forEach((r, i) => { const c1 = { ...c, line: isItem(r) && !c.paper && rows[i + 1] && isItem(rows[i + 1]) }, html = ROW[r.row || "text"](r, c1);
    if (c.group && isSetting(r)) group += html; else { flush(); out += html; } });
  flush(); return out; };
// scroll: the rows move up inside a box of `show` pixels; how far is measured once drawn (see build below).
const scrolled = (p, rows, c) => { const pin = p.scroll && rows[0]?.row === "input" ? 1 : 0, html = list(rows.slice(pin), c);   // a search box stays above what scrolls
  return p.scroll ? list(rows.slice(0, pin), c) + `<div style="height:${p.show || 620}px;overflow:hidden"><div class="scr" data-kf='${JSON.stringify([[0, { y: 0 }], ...p.scroll.map((x) => [x.at, { y: -Math.round(x.to * 1000) / 1000 }, x.for || 1.2])])}'>${html}</div></div>` : html; };

// A chat as tall as its messages need, within the screen.
const chatTall = (p, w) => { const wide = Math.min(640, w - 190);
  const lines = p.messages.map((m, i) => m.who === "sys" ? 58 : m.image ? 268 : Math.ceil(String(m.text).split("\n").reduce((n, l) => n + Math.max(1, Math.ceil([...l].length * (m.big ? 46 : 31) / (wide - 44))), 0)) * (m.big ? 74 : 49) + 44 + (m.who !== "me" && p.messages[i - 1]?.who !== m.who ? 32 : 0));
  return Math.max(p.low || 440, Math.min(790, 150 + (p.typing ? 92 : 0) + lines.reduce((a, b) => a + b, 0))); };
const talk = (p, w) => p.messages.map((m, i) => { const text = m.image ? thumb(m, 250) : crossed(tx(m.text), m), o = { id: m.id, tm: m.read && tx(m.read), out: m.out, na: m.who !== "me" && p.messages[i - 1]?.who === m.who ? 1 : 0,
    x: `style="max-width:${Math.min(640, w - 190)}px;${m.big ? "font-size:54px;font-weight:900;" : ""}${m.image ? "background:none;padding:0;" : ""}"` };
  return [m.at ?? -1, m.who === "me" || m.who === "sys" ? m.who : hx(m.who), text, o]; });
const KEYS = ["ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ", "ㅁㄴㅇㄹㅎㅗㅓㅏㅣ", "ㅋㅌㅊㅍㅠㅜㅡ"].map((r) => `<div>${[...r].map((c) => `<span>${c}</span>`).join("")}</div>`).join("");

const W = { window: [1100, 800, 560], phone: [720, 660, 540], chat: [940, 800, 560], paper: [820, 740, 540], card: [860, 700, 530], table: [1360, 900, 760], bars: [1120, 860, 700], lines: [1160, 860, 700], map: [1300, 860, 700], calendar: [1070, 860, 700] };
const SIZE = { wide: [[960, 720], [760, 620], [530, 420]], tall: [[540, 720], [470, 640], [420, 560]], square: [[640, 640], [560, 560], [420, 420]] };
const wideOf = (p, n) => p.w || W[p.kind][Math.min(n, 3) - 1];
const boxOf = (p, n) => p.w && p.h ? [p.w, p.h] : SIZE[p.shape || "wide"][Math.min(n, 3) - 1];
const still = (p, w, h) => p.image ? `<img class="im" src="a/${p.image}" style="width:${w}px;height:${h}px;border-radius:16px">` : G(p.clip, p.count, p.t0, { off: p.start || 0, once: p.once ? 1 : 0, w, h });
const named = (p, fs = 40) => p.name ? `<div class="pcap" style="font-size:${fs}px">${tx(p.name)}</div>` : "";
const picture = (p, n) => { const [w, h] = boxOf(p, n), k = p.cover;
  return `<div class="rel" ${ident(p)} ${io(p, "pop")} style="width:${w}px;height:${h}px;${k ? `margin-right:${Math.round(w * 0.5)}px` : ""}">${still(p, w, h)}${named(p)}${
    // cover: a picture lying over this one that slips off at `at` (가면이 벗겨지는 장면)
    k ? `<div class="abs" style="left:-24px;top:-24px" data-kf='[[0,{"x":0}],[${k.at},{"x":${Math.round(w * 0.6)},"y":30,"r":14},0.9]]'>${still(k, w + 48, h + 48)}${named(k, 48)}</div>` : ""}</div>`; };

const PART = {
  window: (p, n) => { const side = p.left ? "" : `padding:18px 0 26px`, rows = scrolled(p, p.rows || [], { fs: 44, side: p.left ? 0 : 46 });
    return win(tx(p.title || p.url), p.left ? `<div class="row" style="gap:42px;padding:36px;align-items:center">${part({ ...p.left, w: p.left.w || 560, h: p.left.h || 440 }, 2)}<div class="f1">${rows}</div></div>` : `<div style="${side}">${rows}</div>`,
      { w: p.w || (p.left ? 1320 : wideOf(p, n)), l: 1, id: p.id || "", x: io(p, "pop"), url: p.url ? 1 : 0 }); },
  phone: (p, n) => { const rows = p.rows || [], group = p.look ? p.look === "settings" : rows.some((r) => r.switch) || (rows.some((r) => r.right != null) && !rows.some((r) => r.image || r.check != null));
    return ph((p.title || p.face || p.image ? `<div style="font-size:48px;font-weight:900;padding:26px 36px ${p.face || p.image ? 30 : 14}px;${p.center || p.face || p.image ? "text-align:center;" : ""}${p.bar ? `background:${TN[p.bar]};${["red", "blue"].includes(p.bar) ? "color:#fff;" : ""}margin-bottom:16px` : ""}">${p.face || p.image ? `<div style="display:grid;place-items:center;margin-bottom:12px">${p.image ? `<img class="im" src="a/${p.image}" style="width:220px;height:220px;border-radius:50%">` : face(p, 130)}</div>` : ""}${tx(p.title || "")}</div>` : "") + scrolled({ show: 780, ...p }, rows, { fs: 42, side: 36, group, center: p.center }),
      { w: wideOf(p, n), h: 0, id: p.id || "", at: io(p, "pop"), bg: group ? "#f2f2f7" : "#fff", st: `height:auto;min-height:${p.scroll ? 0 : 440}px;padding-bottom:36px` }); },
  paper: (p, n) => paper((p.title ? `<div class="ct" style="font-size:50px;font-weight:900">${tx(p.title)}</div><hr>` : "") + list(p.rows || [], { fs: 42, side: 0, paper: 1 }), wideOf(p, n), `${ident(p)} ${io(p, "pop")}`),
  card: (p, n) => { const bar = p.bar && TN[p.bar];
    return `<div class="wh" ${ident(p)} ${io(p, "pop")} style="border-radius:28px;overflow:hidden;width:${wideOf(p, n)}px;padding-bottom:${p.rows?.at(-1)?.row === "choice" ? 0 : 36}px">${
      bar ? `<div class="ct" style="background:${p.bar === "gray" ? "#5a6272" : bar};color:${p.bar === "yellow" ? "#111" : "#fff"};font-size:44px;font-weight:900;padding:20px 30px;margin-bottom:22px">${tx(p.title)}</div>` : ""}${
      p.image ? `<img class="im" src="a/${p.image}" style="width:100%;height:${p.h || 360}px;margin-bottom:22px">` : ""}${!bar && p.title ? `<div class="ct" style="font-size:38px;color:#888;font-weight:600;padding:${p.image ? 4 : 40}px 30px 0">${tx(p.title)}</div>` : !bar && !p.image ? '<div style="height:34px"></div>' : ""}${
      list(p.rows || [], { fs: n > 2 ? 60 : 80, side: 36, center: p.center ?? true })}</div>`; },
  chat: (p, n) => { const w = wideOf(p, n), send = '<span class="sd">전송</span>';
    if (p.keys) return `<div class="phone" ${ident(p)} ${io(p, "pop")} style="width:${p.w || 680}px;height:860px;display:flex;flex-direction:column"><div class="chat" style="flex:1;border-radius:0"><div class="hd" style="padding-top:14px;height:92px">${tx(p.title)}</div><div class="msgs">${talk(p, 680).map(msg).join("")}</div></div><div class="row" style="background:#1f1f22;justify-content:space-around;padding:20px 8px 8px">${p.keys.map((k, i) => `<span class="chip" ${i ? "" : `id="${p.id || "chat"}keys"`} style="font-size:36px">${tx(k)}</span>`).join("")}</div><div class="kbd">${KEYS}</div></div>`;
    return chat(tx(p.title), p.members || 0, talk(p, w), { w, h: p.h || chatTall(p, w), id: p.id || "", x: io(p, "pop"), inp: p.typing ? typing(p.typing) + send : "" }); },
  say: (p, n) => { const fs = ({ s: 46, m: 64, l: 88, xl: 120, xxl: 180 })[p.size] || (typeof p.size == "number" ? p.size : 64);
    return `<div class="say" ${ident(p)} ${io(p, fs > 100 ? "big" : "up")} style="font-size:${fs}px;font-weight:${fs > 80 ? 900 : 800};color:${TN[p.tone] || "#fff"};${n > 1 && [...String(p.text)].length > 4 ? "max-width:780px;" : ""}${p.align === "left" ? "text-align:left;align-self:flex-start;" : "align-self:center;"}">${p.typed ? typing(p.typed) : crossed(chg(p.text, p.change), p)}</div>`; },
  search: (p) => `<div class="srch" ${ident(p)} ${io(p, "pop")} style="font-size:46px">${ic(I.s, 42, "#8e8e93")}${typing(p.typed, 'data-ph="검색"')}</div>`,
  num: (p) => `<div class="row" ${ident(p)} ${io(p)} style="gap:20px">${p.before ? `<span class="big">${tx(p.before)}</span>` : ""}<span class="big" style="font-size:${px(p.size, 110)}px;color:${TN[p.tone] || TN.red}">${counting({ ...p, at: p.runAt, unit: "" })}</span><span class="big">${tx(p.unit || "")}</span></div>`,
  sign: (p, n) => sign(chg(p.text, p.change), { fs: p.size && px(p.size) || (n > 2 ? 64 : n > 1 ? 96 : 120), bg: TN[p.tone] || "#c8241c", c: p.tone === "yellow" || p.tone === "white" ? "#111" : "#fff", id: p.id || "", at: io(p, "big") }),
  tag: (p) => `<span ${ident(p)}>${small({ size: 52, ...p })}</span>`,
  photo: picture, clip: picture,
  web: (p, n) => shot(p.image, tx(p.url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60)), (p.anchors || []).map((a) => [a.id, a.x, a.y, a.w, a.h]),
    { w: p.w || [1500, 1120, 900][Math.min(n, 3) - 1], h: p.h || [660, 600, 480][Math.min(n, 3) - 1], ox: p.crop.x, oy: p.crop.y, vw: p.crop.w, iw: p.crop.iw, at: `${ident(p)} ${io(p, "pop")}` }),
  // a short answer of mine stands on the line of the question it answers
  bubbles: (p) => { const one = (m) => bub(tx(m.text), m.me ? 1 : 0, `${ident(m)} ${io(m)}`, "font-size:42px"), it = p.items; let out = "";
    for (let i = 0; i < it.length; i++) { const a = it[i], b = it[i + 1]; if (b?.me && !a.me && [...a.text + b.text].length <= 14) { out += `<div class="row" style="justify-content:space-between">${one(a)}${one(b)}</div>`; i++; } else out += one(a); }
    return `<div class="col" ${ident(p)} style="gap:22px;width:${p.w || 700}px">${out}</div>`; },
  notices: (p) => `<div class="col" ${ident(p)} style="gap:18px;width:${p.w || 820}px">${p.items.map((m) => `<div ${ident(m)} ${io(m, "down")} class="row" style="background:#f2f2f7;color:#111;border-radius:30px;padding:22px 28px;gap:22px">${av2(hx(m.who), 78)}<div class="f1"><div style="font-size:27px;font-weight:700;color:#666">${tx(m.who)}</div><div style="font-size:38px;font-weight:700">${tx(m.text)}</div></div></div>`).join("")}</div>`,
  // 사진 여러 장. show: {at, for, from} from장에서 하나씩 늘어남 · only: {at, i} 그 한 장만 남고 커짐
  grid: (p, n) => { const cols = p.cols || (p.images.length > 12 ? 10 : p.images.length > 4 ? 3 : 2), s = Math.min(n > 1 ? (cols > 4 ? 130 : 220) : cols > 6 ? 150 : 250, Math.floor((n > 1 ? 800 : 1640) / cols) - 14), from = p.show?.from ?? 1, k = p.images.length;
    return `<div class="rel" ${ident(p)} ${io(p, "pop")}><div style="display:grid;grid-template-columns:repeat(${cols},${s}px);gap:14px">${p.images.map((f, i) => { const keep = p.only?.i === i, st = `width:${s}px;height:${s}px;border-radius:${Math.round(s * 0.12)}px;`;
      const come = p.show && i >= from ? `data-in="${(p.show.at + (i - from) * (p.show.for || 1.6) / Math.max(1, k - from)).toFixed(2)}"` : "";
      const go = p.only ? `data-kf='${JSON.stringify(keep ? [[0, { s: 1 }], [p.only.at + 0.4, { s: p.only.scale || 2 }, 0.7]] : [[0, { o: 1 }], [+(p.only.at + (i % cols) * 0.07).toFixed(2), { o: 0.06 }, 0.3]])}'` : "";
      return `<img class="im" src="a/${f}" ${keep && p.only.id ? `id="${p.only.id}"` : ""} ${come} ${go} style="${st}${keep ? "position:relative;z-index:4;" : ""}${p.show?.edge && i >= from ? "outline:6px solid #f0202c;" : ""}">`; }).join("")}</div></div>`; },
  // 사람 머리 윤곽. text: 머릿속 글, slot: 들어갈 자리(점선), drop: 그 자리에 내려오는 이름, knock: 못 들어가고 튕기는 이름
  head: (p) => head((p.text ? `<div class="abs ct" ${p.textAt != null ? `data-in="${p.textAt}"` : ""} style="left:80px;right:80px;top:210px;color:#7a4b12;font-size:60px;font-weight:900;line-height:1.25">${tx(p.text)}</div>` : "")
      + (p.slot ? `<div class="abs" ${p.shrinkAt != null ? `data-kf='[[0,{"s":1}],[${p.shrinkAt},{"s":0.6},0.8]]'` : ""} style="left:130px;top:170px;width:360px;height:230px;border:7px dashed #b0651a;border-radius:24px;display:grid;place-items:center;text-align:center;font-size:44px;font-weight:800;color:#b0651a">${tx(p.slot)}</div>` : "")
      + (p.drop ? `<div class="abs ct" ${io(p.drop, "down")} style="left:60px;right:60px;top:210px">${sign(tx(p.drop.text), { fs: 60, st: "display:inline-block" })}</div>` : "")
      + (p.knock ? `<div class="abs" style="right:560px;top:290px;white-space:nowrap" data-kf='[[0,{"x":-60}],[${p.knock.at},{"x":60},0.6],[${(p.knock.at + 0.6).toFixed(2)},{"x":-50,"r":-8},0.4],[${(p.knock.at + 1.2).toFixed(2)},{"x":60,"r":0},0.4],[${(p.knock.at + 1.6).toFixed(2)},{"x":-40,"y":250,"r":-14},0.6]]'>${tag(tx(p.knock.text), "#111", TN.yellow, "", 46)}</div>` : ""), { id: p.id || "hd", at: `${io(p, "pop")}` }).replace('style="width', `style="${p.knock ? "margin-left:640px;" : ""}width`),
  bars: (p, n) => { const max = p.max || Math.max(...p.items.map((x) => x.value)) * 1.15, w = Math.round(Math.min(300, (wideOf(p, n) - 120) / p.items.length - 40));
    return win(tx(p.title), `<div class="row" style="justify-content:center;align-items:flex-end;gap:${p.items.length > 3 ? 34 : 90}px;padding:24px 40px 34px">${p.items.map((x) => { const c = x.tone === "gray" ? "#5a6272" : TN[x.tone] || TN.blue;
      return `<div class="col" ${ident(x)} style="align-items:center;gap:14px;width:${w}px"><div style="font-size:${p.items.length > 3 ? 50 : 72}px;font-weight:900;color:${c};white-space:nowrap">${counting({ from: 0, to: x.value, at: x.fillAt, for: 0.8, unit: p.unit, decimals: p.decimals })}</div><div style="height:320px;display:flex;align-items:flex-end"><div style="width:${Math.min(200, w - 20)}px;background:${c};border-radius:14px 14px 0 0" data-kf='[[0,{"h":4}],[${x.fillAt},{"h":${Math.max(4, Math.round(320 * x.value / max))}},0.8]]'></div></div><div class="ct" style="font-size:36px;font-weight:800;line-height:1.3">${tx(x.text)}</div></div>`; }).join("")}</div>`, { w: wideOf(p, n), l: 1, id: p.id || "", x: io(p, "pop") }); },
  // Each line's name ends where the line ends, above it or below it: wherever no line runs through it.
  lines: (p, n) => { const all = p.items.flatMap((x) => x.points), lo = Math.min(...all), hi = Math.max(...all), Y = (v) => Math.round(430 - 340 * (v - lo) / (hi - lo || 1)), X = (i, k) => Math.round(60 + 1020 * i / (k - 1)), w = wideOf(p, n);
    const run = (x, a, b) => Array.from({ length: 21 }, (_, j) => { const u = (a + (b - a) * j / 20 - 60) / 1020 * (x.points.length - 1), i = Math.max(0, Math.min(x.points.length - 2, Math.floor(u))); return Y(x.points[i] + (x.points[i + 1] - x.points[i]) * (u - i)); });
    const nameAt = (x) => { const a = Math.max(60, 1080 - [...x.text].length * 40), own = run(x, a, 1080), tries = [Math.min(...own) - 28, Math.max(...own) + 56].filter((y) => y > 44 && y < 462);
      return tries.find((y) => p.items.every((o) => run(o, a, 1080).every((v) => v < y - 44 || v > y + 14))) ?? tries[0] ?? 60; };
    const m = p.mark && p.items[0], mx = m && X(p.mark.i, m.points.length), flip = m && mx + 40 + [...p.mark.text].length * 40 > 1130;
    return win(tx(p.title), `<svg width="${w - 40}" height="${Math.round((w - 40) * 0.44)}" viewBox="0 0 1140 500" fill="none" stroke-linecap="round" stroke-linejoin="round" style="display:block;margin:16px 20px"><path d="M40 474H1100" stroke="#ddd" stroke-width="4"/>${p.items.map((x) => { const c = TN[x.tone] || TN.blue, k = x.points.length;
      return `<path ${ident(x)} d="M${x.points.map((v, j) => `${X(j, k)} ${Y(v)}`).join("L")}" stroke="${c}" stroke-width="13"/>${x.text ? `<text x="1080" y="${nameAt(x)}" text-anchor="end" fill="${c}" font-size="42" font-weight="800" font-family="Pretendard">${hx(x.text)}</text>` : ""}`; }).join("")}${
      m ? `<circle cx="${mx}" cy="${Y(m.points[p.mark.i])}" r="20" fill="#111"/><text x="${mx + (flip ? -34 : 34)}" y="${Y(m.points[p.mark.i]) - 26}" text-anchor="${flip ? "end" : "start"}" fill="#111" font-size="42" font-weight="800" font-family="Pretendard">${hx(p.mark.text)}</text>` : ""}</svg>`, { w, l: 1, id: p.id || "", x: io(p, "pop") }); },
  table: (p, n) => { const line = (cells, r = {}, head = 0) => `<div class="row" ${ident(r)} ${io(r)} style="padding:26px 34px;border-bottom:2px solid #e8e8ec;font-size:40px;font-weight:700;gap:0;${head ? "background:#f5f6f9;" : ""}">${cells.map((c, i) => `<span class="${i ? "ct f1" : ""}" style="${i ? "" : "width:26%;"}${i && !head ? "" : "color:#777"}">${tx(c)}</span>`).join("")}</div>`;
    return win(tx(p.title), line(p.heads, {}, 1) + p.rows.map((r) => line(r.cells, r)).join(""), { w: wideOf(p, n), l: 1, id: p.id || "", x: io(p, "pop") }); },
  // 지도. places: [{id,text,x,y,tone}], walk: 파란 점 [{at,x,y}] — 0~100
  map: (p, n) => { const w = wideOf(p, n), h = Math.round(w * 0.49), at = (o) => ({ x: Math.round(w * o.x / 100), y: Math.round(h * o.y / 100) }), s0 = p.walk && at(p.walk[0]);
    return win(tx(p.title || "지도"), `<div class="rel" style="width:${w}px;height:${h}px;background:#e9efe4;overflow:hidden"><svg class="abs" width="${w}" height="${h}" viewBox="0 0 1300 640" preserveAspectRatio="none" fill="none"><path d="M0 330H1300M300 0V640M860 0V640" stroke="#fff" stroke-width="60"/><path d="M0 330H1300" stroke="#ffd98a" stroke-width="44"/><rect x="380" y="60" width="400" height="200" rx="14" fill="#d5dfce"/><rect x="950" y="420" width="260" height="170" rx="14" fill="#d5dfce"/><rect x="60" y="430" width="180" height="150" rx="14" fill="#c4dcb6"/></svg>${
      p.places.map((o) => `<div class="abs" ${ident(o)} style="left:${at(o).x}px;top:${at(o).y}px;transform:translate(-50%,-50%)">${tag(tx(o.text), "#fff", TN[o.tone] || "#e2574a", "", 32)}</div>`).join("")}${
      s0 ? `<div class="abs" style="left:${s0.x - 28}px;top:${s0.y - 28}px;width:56px;height:56px;border-radius:50%;background:#2f6bff;border:8px solid #fff" data-kf='${JSON.stringify([[0, { x: 0, y: 0 }], ...p.walk.slice(1).map((o) => [o.at, { x: at(o).x - s0.x, y: at(o).y - s0.y }, o.for || 1.2])])}'></div>` : ""}</div>`, { w, l: 1, id: p.id || "", x: io(p, "pop") }); },
  calendar: (p, n) => { const w = wideOf(p, n), s = Math.floor((w - 80) / 7) - 12;
    return win(tx(p.title), `<div style="display:grid;grid-template-columns:repeat(7,${s}px);gap:12px;padding:34px 38px">${Array.from({ length: p.days || 28 }, (_, i) => `<div style="height:${Math.round(s * 0.86)}px;border-radius:14px;background:#f3f4f7;font-size:28px;font-weight:700;color:#888;padding:8px 12px;position:relative">${i + 1}${p.on.includes(i + 1) ? `<span style="position:absolute;right:14px;bottom:6px;font-size:${Math.round(s * 0.4)}px">${hx(p.icon || "✓")}</span>` : ""}</div>`).join("")}</div>`, { w, l: 1, id: p.id || "", x: io(p, "pop") }); },
};
const part = (p, n) => { if (!PART[p.kind]) throw Error("모르는 부품 " + p.kind);
  if (!p.then) return PART[p.kind](p, n);
  const all = [p, ...p.then];   // one place, one after another
  const same = all.every((x) => x.kind === p.kind), over = (x) => x?.kind === "bubbles" && ["grid", "photo", "clip"].includes(p.kind);   // speech over pictures: they stay, dimmed
  return `<div style="display:grid;place-items:${same ? "stretch" : "center"}">${all.map((x, i) => `<div class="${same ? "same" : ""}" style="grid-area:1/1;display:grid;justify-items:center${over(all[i + 1]) || over(x) ? ";align-self:center" : ""}" ${over(all[i + 1]) ? `data-kf='[[0,{"o":1}],[${all[i + 1].at},{"o":0.3},0.3]]'` : io({ at: i ? x.at : undefined, out: all[i + 1]?.at }, "none")}>${PART[x.kind]({ ...x, at: i ? undefined : x.at, then: undefined }, n)}</div>`).join("")}</div>`; };
const joiner = (c) => c.length === 1 && ["say", "tag"].includes(c[0].kind) && [...String(c[0].text || "")].length <= 2;
const POSN = { right: "r", left: "l", top: "t", bottom: "b", center: "c" }, SHADE = { white: "w", red: "r", black: "k" };

// Where a label goes when the scene does not say: beside a row or a message (my own bubble: its left), inside the lower edge of a picture.
function labelOf(l, where) { const at = where.get(l.on.split(">")[0]) || {}, inside = at.picture, side = l.side || (inside ? "bottom" : at.me ? "left" : at.row ? "right" : "bottom");
  const gap = l.gap ?? (inside ? (side === "bottom" || side === "top" ? -100 : -60) : side === "right" || side === "left" ? (at.row ? 56 : 34) : 22);
  return [l.at, l.end ?? 1e9, tx(l.text), target(l.on), POSN[side] || "r", (SHADE[l.tone] || "w") + (at.page ? " page" : ""), gap]; }
const target = (on) => on.includes(">") ? "#" + on.split(">")[0] + "_w" + [...on.split(">")[1]].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 99991, 7) : "#" + on;
// 「id>낱말」: that word inside the element gets its own box to point at.
function wordsIn(html, ons) { const t = document.createElement("template"); t.innerHTML = html;
  for (const on of new Set(ons.filter((x) => x.includes(">")))) { const [id, word] = [on.split(">")[0], on.split(">").slice(1).join(">")], root = t.content.querySelector("#" + id); if (!root) continue;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let node;
    while ((node = walk.nextNode())) { const i = node.data.indexOf(word); if (i < 0) continue; const tail = node.splitText(i); tail.splitText(word.length); const b = document.createElement("span"); b.id = target(on).slice(1); tail.replaceWith(b); b.append(tail); break; } }
  return t.innerHTML; }
function placesOf(s) { const m = new Map(), put = (o, x) => o?.id && m.set(o.id, x);
  const visit = (p) => { put(p, { picture: p.kind === "clip" || p.kind === "photo", page: p.kind === "web" }); p.find?.forEach((x) => put(x, { page: 1 })); p.rows?.forEach((r) => { put(r, { row: 1 }); r.items?.forEach((x) => put(x, {})); }); p.messages?.forEach((r) => put(r, { me: r.who === "me", row: r.who !== "me" && r.who !== "sys" })); p.items?.forEach((x) => put(x, {})); p.then?.forEach(visit); if (p.left) visit(p.left); };
  [s.top, ...s.cols.flat(), s.bottom].filter(Boolean).forEach(visit); return m; }

document.head.insertAdjacentHTML("beforeend", "<style>.lb.w.page{box-shadow:0 0 0 3px #111}.same>.win{display:flex;flex-direction:column}.same>.win>:last-child{margin-block:auto}</style>");
window.storyErrors = [];
for (const s of window.SCREEN.scenes) {
  if (s.chapter) { scene(s.from, s.to, C(`<h1 data-type="${s.from + 0.05},.5" data-caret="${s.from + 0.6}">${hx(s.chapter)}</h1>`), { cut: 1 }); continue; }
  try {
    const n = s.cols.filter((c) => !joiner(c)).length || 1, one = (c) => c.length > 1 ? col(c.map((p) => part(p, n)).join(""), 24) : part(c[0], n);
    const solid = s.cols.filter((c) => !joiner(c)), chats = solid.flat().filter((p) => p.kind === "chat" && !p.keys);
    for (const p of chats) p.low = n > 2 ? 440 : n > 1 && !solid.some((c) => c.length > 1) ? 620 : 560;
    if (chats.length > 1) { const h = Math.max(...chats.map((p) => chatTall(p, wideOf(p, n)))); for (const p of chats) p.h ??= h; }
    const level = solid.length > 1 && solid.every((c) => c.length > 1 && ["say", "sign"].includes(c[0].kind));
    const ons = [...(s.labels || []), ...(s.boxes || []), ...(s.cursor || []), ...(s.zoom || [])].map((x) => x.on).filter(Boolean), where = placesOf(s), o = { fit: 1 };
    const html = C((s.top ? part(s.top, 1) : "") + (s.cols.length > 1 ? row(s.cols.map(one).join(""), s.cols.length > 2 ? 40 : 50, s.cols.every((c) => joiner(c) || (c.length === 1 && c[0].kind === "card")) ? "align-items:stretch" : level ? "align-items:flex-start" : "") : one(s.cols[0])) + (s.bottom ? part(s.bottom, 1) : ""));
    if (s.labels?.length) o.lab = s.labels.map((l) => labelOf(l, where));
    if (s.boxes?.length) o.box = s.boxes.map((b) => [b.at, target(b.on), b.end, where.get(b.on)?.row ? 12 : 8]);
    if (s.cursor?.length) { const go = s.cursor.map((c) => [c.at, c.on ? target(c.on) : [1500, 920], c.click ? "c" : 0, c.near ? 140 : 0, c.near ? 90 : 0]); o.cur = s.cursor[0].on ? [[Math.max(s.from, s.cursor[0].at - 1), [1500, 920]], ...go] : go; }
    if (s.zoom?.length) o.cam = [[0, null, 1], ...s.zoom.map((z) => [z.at, z.on ? target(z.on) : null, z.on ? z.scale : 1, 0.6])];
    if (s.source) o.src = hx(s.source);
    scene(s.from, s.to, wordsIn(html, ons), o);
  } catch (e) { storyErrors.push([s.from, String(e.message || e)]); }
}

// The engine only enlarges a scene that is small on the screen. One that is too wide or too tall, or whose label would leave the screen, is
// drawn smaller here (labels keep their size); below 0.72 the words get too small to read, and the check says so.
const drawScene = build;
build = function (s) {
  if (!s.o.fit) return drawScene(s);
  if (s.fit === undefined) {
    const raw = s.html; s.fit = 1;
    for (let turn = 0; turn < 3; turn++) {
      drawScene(s); s.r.style.display = "";
      let need = 1;
      for (const t of [s.a + 0.35, (s.a + s.b) / 2, s.b - 0.06]) { apply(s, t, 1);
        const rs = [...s.c.querySelector(".c").children].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
        need = Math.min(need, 1800 / (Math.max(...rs.map((r) => r.right)) - Math.min(...rs.map((r) => r.left))), (s.o.src ? 960 : 1010) / (Math.max(...rs.map((r) => r.bottom)) - Math.min(...rs.map((r) => r.top)))); }
      let room = 1;   // how much smaller the scene would have to be for its labels to stay on the screen
      for (const l of s.lab) { const x = parseFloat(l.n.style.left), y = parseFloat(l.n.style.top), over = l.pos === "r" ? x + l.w - 1905 : l.pos === "l" ? 15 - x : l.pos === "b" ? y + l.hh - 1066 : l.pos === "t" ? 14 - y : 0;
        const d = l.pos === "r" ? x - l.g - 960 : l.pos === "l" ? 960 - x - l.w - l.g : l.pos === "b" ? y - l.g - 540 : 540 - y - l.hh - l.g; if (over > 0 && d > 60) room = Math.min(room, (d - over) / d); }
      const next = Math.min(s.fit * need, Math.max(s.fit * room, 0.8)); s.r.remove();
      if (next > s.fit * 0.995) break;
      s.fit = next; s.html = raw.replace('<div class="c"', `<div class="c" style="zoom:${next.toFixed(3)}"`);
    }
  }
  drawScene(s); s.r.style.display = "";
  // a label under a row lies below the row's window rather than across its edge
  for (const l of s.lab) { const box = l.pos === "b" && l.q && l.q.parentElement?.closest(".win,.phone,.wh,.paper,.chat"); if (!box) continue;
    apply(s, Math.min(l.t + 0.6, s.b - 0.04), 1); const q = box.getBoundingClientRect(), y = l.q.getBoundingClientRect().bottom + l.g; if (y < q.bottom && y + l.hh > q.bottom - 6) { l.g += q.bottom + 14 - y; l.n.style.top = `${q.bottom + 14}px`; } }
  // a label that still would not fit beside its thing moves in over its edge
  for (const l of s.lab) { const x = parseFloat(l.n.style.left), y = parseFloat(l.n.style.top), over = l.pos === "r" ? x + l.w - 1905 : l.pos === "l" ? 15 - x : l.pos === "b" ? y + l.hh - 1066 : l.pos === "t" ? 14 - y : 0; if (over > 0) l.g -= over; }
  // scroll steps are shares of what does not fit
  for (const k of s.e) if (k.e.classList.contains("scr")) { const far = Math.max(0, k.e.offsetHeight - k.e.parentElement.clientHeight); k.kf = k.kf.map(([t, v, d]) => d === undefined ? [t, v] : [t, { y: v.y * far }, d]); }
};

// What a person would not catch until the video is made: words outside their box or the screen, labels over other words, too small a scene.
window.look = (n) => { const s = S[n], out = new Set(), shown = (e) => { for (let x = e; x && x.id !== "stage"; x = x.parentElement) { const c = getComputedStyle(x); if (c.display === "none" || c.visibility === "hidden" || +c.opacity < 0.5) return false; } return true; };
  if (s.fit < 0.72) out.add(`한 화면에 너무 많아 글자가 작아졌어요(${Math.round(s.fit * 100)}%): 열이나 줄을 줄여 주세요`);
  const times = [...new Set([s.a + 0.7, ...(s.o.lab || []).map((l) => l[0] + 0.5), s.b - 0.08].map((t) => Math.min(Math.max(t, s.a + 0.05), s.b - 0.05)))];
  for (const t of times) { seek(t);
    const words = [...document.querySelectorAll("#stage *")].filter((e) => !e.closest(".lb,.src,svg") && [...e.childNodes].some((c) => c.nodeType === 3 && c.data.trim()) && shown(e));
    for (const e of words) { const r = e.getBoundingClientRect(), box = e.closest(".win,.phone,.wh,.paper,.chat"), q = box?.getBoundingClientRect(), say = e.textContent.trim().slice(0, 20); if (!r.width || e.closest(".scr")) continue;
      if (q && (r.right > q.right + 3 || r.left < q.left - 3 || (!box.matches(".chat") && r.bottom > q.bottom + 3))) out.add(`글자가 창 밖으로 나가요: 「${say}」`);
      if (!box && (r.left < 0 || r.right > 1920 || r.top < 0 || r.bottom > 1080)) out.add(`글자가 화면 밖으로 나가요: 「${say}」`); }
    for (const l of s.lab) { if (l.n.style.display === "none") continue; const r = l.n.getBoundingClientRect(); if (r.left < 0 || r.right > 1920 || r.top < 0 || r.bottom > 1080) out.add(`이름표가 화면 밖으로 나가요: 「${l.n.textContent}」`);
      for (const o of s.lab) if (o !== l && o.n.style.display !== "none") { const a = o.n.getBoundingClientRect(); if (Math.min(a.right, r.right) - Math.max(a.left, r.left) > 8 && Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 8) out.add(`이름표끼리 겹쳐요: 「${[l.n.textContent, o.n.textContent].sort().join("」 · 「")}」`); }
      for (const e of words) { const g = document.createRange(); g.selectNodeContents(e); const a = g.getBoundingClientRect(), w = Math.min(a.right, r.right) - Math.max(a.left, r.left), h = Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top); if (w > 0 && h > 0 && w * h > 0.3 * a.width * a.height) out.add(`이름표 「${l.n.textContent}」가 「${e.textContent.trim().slice(0, 14)}」를 가려요`); } } }
  return [...out]; };
}
