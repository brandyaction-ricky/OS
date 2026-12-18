// 숏폼 웹 렌더러 (2026-11-19, 「롱폼 재활용 숏폼 정본」 §3~§8): one GSAP timeline from a storyboard (story.json) and the design values
// (theme.json). Scene templates own what moves in which order; colours, type, spacing, subtitles and easing come from the theme only,
// so a new design is a theme edit. The page is seeked frame by frame by render.py (window.__seek) and checks itself (window.__qaAll).
(() => {
  const story = window.__STORY, T = window.__THEME, C = T.colors, M = T.motion, G = T.grid;
  // the format (12-08, OS 포맷 선택): classic = the 「롱폼 재활용 숏폼 정본」 look below; the others draw their own frame, subtitles and
  // safe zone from theme.looks (measured on 1M+ view references) with their own scene templates further down
  const look = story.look || "classic", L = T.looks?.[look] ?? {};
  const stage = document.getElementById("stage");
  const $ = (s, r = document) => r.querySelector(s);
  const mk = (tag, cls, parent, html, style) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (style) Object.assign(e.style, style); parent.appendChild(e); return e; };
  const qa = (e, label, kind = "text") => { e.dataset.qa = kind; e.dataset.label = label; return e; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const photoUrl = f => `url(${story.photoBase || "photos/"}${f})`;
  // 우리 캐릭터 (직원 QA 12-09 「우리 캐릭터 적용」): 마이인 기본 캐릭터의 표정 8종(char/*.png — 캐릭터 가이드에서 흰 바탕만 걷어 낸 그림)
  const chr = (name, parent, style) => { const e = mk("img", "abs", parent, null, style); e.src = `char/${name}.png`; return e; };
  const afterFonts = [];   // layout that needs real glyph sizes (the static list auto-fit) runs once the fonts are in

  // theme → CSS variables
  const css = document.documentElement.style;
  Object.entries(C).forEach(([k, v]) => css.setProperty(`--${k}`, v));
  css.setProperty("--card-radius", `${T.card.radius}px`); css.setProperty("--card-shadow", T.card.shadow);
  css.setProperty("--photo-filter", `saturate(${T.photo.saturate}) contrast(${T.photo.contrast})`);
  // the frame: 9:16 draws the design as it is; 1:1 · 4:5 (feed) fit the design's text band (T.band) into the frame, photos fill it all
  // a boxed look (letterbox · toon, in an ad) fits its whole frame instead, from the fixed title down to the band's bottom: 4:5 as it is,
  // 1:1 the whole frame smaller (about 0.8) with the look's ground at both sides — the picture is never cut (대표 12-10 「비율대로 줄여야」)
  // a format's own content band (theme looks.*.fit) fits the feed frame and sits in its middle: a format that fills the vertical frame
  // (2 · 3 · 4 · 5 · 8번) comes whole and smaller with its grounds bled to the frame's edges; a photo format (6 · 7번) keeps its photo over the
  // whole frame and its text block in the middle (대표 12-09 「포맷 광고도 1:1 · 4:5」 · 「잘랐을 때 중앙 정렬 안 되고 잘려 있다」)
  const F = window.__FORMAT || T.frame, vertical = F.h / F.w > 1.6;
  const boxed = look === "letterbox" || look === "toon", whole = !vertical && L.fit, fitTop = boxed ? L.titleTop - 44 : whole ? whole.top : T.band.top;
  const bandH = (boxed ? L.band.bottom : whole ? whole.bottom : T.band.bottom) - fitTop;
  const k = vertical ? 1 : Math.min(1, F.h / bandH, F.w / T.frame.w);
  const ox = vertical ? 0 : (F.w - T.frame.w * k) / 2, oy = vertical ? 0 : (F.h - bandH * k) / 2 - fitTop * k;
  stage.style.width = `${F.w}px`; stage.style.height = `${F.h}px`;
  if (whole) css.setProperty("--photo-at", "center 30%");   // a feed frame cuts a tall photo: more from below, where a head rarely is

  const bg = mk("div", "layer", stage);
  const design = { left: `${ox}px`, top: `${oy}px`, width: `${T.frame.w}px`, height: `${T.frame.h}px`, transform: `scale(${k})`, transformOrigin: "0 0" };
  // a ground drawn in the design's own coordinates (a list sheet, the two panels): scaled with the design in a feed frame; `bleed` is the
  // frame's rectangle in those coordinates, and sheetOf() a ground that fills it with a design-sized layer inside for what is drawn on it
  if (whole) bg.style.isolation = "isolate";   // bgd sits over the photos, but stays under everything drawn in the design box
  const bgd = whole ? mk("div", "abs", bg, null, { ...design, zIndex: 1 }) : bg, BX = -ox / k, BY = -oy / k, BW = F.w / k, BH = F.h / k;
  const bleed = { left: `${BX}px`, top: `${BY}px`, width: `${BW}px`, height: `${BH}px` };
  const sheetOf = (parent, css) => { const o = mk("div", "abs", parent, null, { ...bleed, opacity: 0, overflow: "hidden", ...css }); return [o, mk("div", "abs", o, null, { left: `${-BX}px`, top: `${-BY}px`, width: `${T.frame.w}px`, height: `${T.frame.h}px` })]; };
  const box = mk("div", "abs", stage, null, design);
  const vis = mk("div", "layer", box);
  // the shade behind the title spans the whole frame width, from the frame's top edge
  const top = mk("div", "abs", box, null, { left: `${-ox / k}px`, width: `${F.w / k}px`, top: `${-oy / k}px`, height: `${560 + oy / k}px`, background: T.photo.topShade, opacity: 0, zIndex: 40 });
  const heroBox = mk("div", "layer", box, null, { zIndex: 45, pointerEvents: "none" });
  const subs = mk("div", "abs", box, null, { left: `${(T.frame.w - T.subtitle.width) / 2}px`, width: `${T.subtitle.width}px`, bottom: `${T.subtitle.bottom}px`, zIndex: 60, display: "flex", justifyContent: "center" });
  const tl = gsap.timeline({ paused: true });
  const clips = [];   // the cuts that are clips (daily): { el, from, to } — __seek puts each at its own moment
  gsap.ticker.lagSmoothing(0);

  // a scene's photo: the whole frame under the title, drifting slowly; blurred behind a card
  const backdrop = (img, a, b, blur = false) => {
    if (!img) return mk("div", "", bg);   // explainer: the format's own flat ground instead of a photo
    const ph = mk("div", "photo", bg, null, { backgroundImage: photoUrl(img), opacity: 0, ...(blur ? { filter: `blur(${T.photo.blur}px) saturate(1.05)` } : {}) });
    const v = mk("div", "layer", bg, null, { opacity: 0, background: T.photo.veil });
    tl.to([ph, v], { opacity: 1, duration: 0.35 }, a).fromTo(ph, { scale: M.drift }, { scale: 1, duration: b - a + 0.4, ease: "none" }, a).to([ph, v], { opacity: 0, duration: 0.3 }, b);
    return ph;
  };
  const card = (html, a, b, h = G.bottom - G.top) => {
    const c = mk("div", "card", vis, html, { left: `${G.left}px`, top: `${G.top}px`, width: `${G.right - G.left}px`, height: `${h}px`, opacity: 0 });
    c.dataset.box = "카드";
    tl.fromTo(c, { opacity: 0, rotationX: -60, y: 120, scale: 0.92, transformPerspective: 1600, transformOrigin: "50% 100%" }, { opacity: 1, rotationX: 0, y: 0, scale: 1, duration: 0.6, ease: "back.out(1.4)" }, a)
      .to(c, { opacity: 0, y: -60, scale: 0.96, duration: 0.3, ease: M.out }, b - 0.3);
    return c;
  };
  const pop = (e, at, from = { y: 40, scale: 0.6 }) => tl.fromTo(e, { opacity: 0, ...from }, { opacity: 1, y: 0, x: 0, scale: 1, duration: 0.42, ease: M.pop }, at);

  // ── title: words pop over the first photo, then it flies to the top and stays (no band) ──
  const title = mk("div", "abs", heroBox, null, { left: "60px", right: "60px", top: `${G.heroTop}px`, textAlign: "center", fontWeight: 900, color: "#fff", letterSpacing: "-0.02em", transformOrigin: "50% 0", textShadow: "0 4px 18px rgba(0,0,0,.55), 0 1px 3px rgba(0,0,0,.6)" });
  qa(title, "제목", "title");
  if (look !== "classic") title.style.display = "none";
  const titleWords = [], accents = [];
  (look === "classic" ? story.title?.lines ?? [] : []).forEach(line => {
    const l = mk("div", "", title, null, { fontSize: `${T.type.title}px`, lineHeight: 1.22 });
    line.forEach(piece => (piece.accent ? [piece.text] : piece.text.split(" ").filter(Boolean)).forEach(w => {
      const s = mk("span", "w", l, null, { display: "inline-block", position: "relative", padding: piece.accent ? "0 12px" : 0 });
      if (piece.accent) { const p = mk("span", "abs", s, null, { inset: "6px -4px 2px -4px", background: C.brand2, borderRadius: "18px", zIndex: -1, transformOrigin: "0 50%" }); accents.push([p, s]); }
      mk("span", "", s, esc(w), { position: "relative" }); titleWords.push(s); s.after(" ");
    }));
  });

  // ── the format's frame (theme.looks): what stays on screen the whole video ──
  const POP = [0.62, 1.17, 1.47, 1.23, 1.0, 0.87, 0.88, 0.97, 1.02, 1.03, 1.0];   // F3 word pop, one value per 30 fps frame (measured)
  const popK = L.popScale ?? 1;   // how far a word overshoots (explainer 0.4: 직원 QA 12-09 「인터랙션이 너무 과해서 … 50%정도는 줄여도」)
  const popFrames = (e, at) => POP.forEach((v, j) => tl.set(e, { scale: 1 + (v - 1) * popK }, at + j / 30));
  const VERSUS_BAND = [706, 1196];   // explainer two-person scene: the caption band between the two people (y from, y to)
  const POSE = Object.fromEntries(Object.entries({   // stick figure joints from the feet: neck, hip, elbows, hands, knees, feet
    stand:   [0, -250, 0, -130, -40, -180, -50, -120, 40, -180, 50, -120, -20, -65, -30, 0, 20, -65, 30, 0],
    strainA: [30, -235, -10, -125, 70, -200, 115, -170, 80, -185, 120, -150, -10, -65, -45, 0, 25, -70, 40, 0],
    strainB: [42, -225, -5, -120, 88, -188, 132, -158, 92, -172, 136, -138, -5, -60, -48, 0, 30, -65, 42, 0],
    slump:   [14, -168, 0, -62, -22, -118, -12, -66, 44, -120, 56, -70, -42, -30, -64, 0, 42, -30, 62, 0],
    cheer:   [0, -250, 0, -130, -60, -300, -84, -362, 60, -300, 84, -362, -20, -65, -30, 0, 20, -65, 30, 0],
  }).map(([k, v]) => [k, Object.fromEntries(["n", "h", "el", "hl", "er", "hr", "kl", "fl", "kr", "fr"].flatMap((j, i) => [[j + "x", v[2 * i]], [j + "y", v[2 * i + 1]]]))]));
  // F2 variant A (7/10): the whole list from frame 0, no motion; the list fills its zone (auto-fit after the fonts), bottom 300 px stays
  // for the Shorts caption. style paper = F2_09 (paper, a 2-line title between two red rules, accent tail in dark red, a photo strip
  // blended in at the bottom) · card = F2_08 (photo behind a cream card, yellow title box, bold lead) · dark = F2_03/04 (deep ground).
  function loopSheet(s) {
    const st = L.styles[s.style ?? "paper"] ?? L.styles.paper, T2 = st.title;
    const [g0, g] = sheetOf(bgd, { background: st.bg });
    tl.set(g0, { opacity: 1 }, s.from).set(g0, { opacity: 0 }, s.to);
    // the photo: a rounded picture rising from the bottom edge under the list (paper, refs: footage strip from y 1440) or the whole ground, blurred and dimmed, behind the card / the dark sheet
    if (s.photo && st.photo === "strip") mk("div", "abs", g, null, { left: "60px", top: "1480px", width: "960px", height: "500px", borderRadius: "40px 40px 0 0", backgroundImage: photoUrl(s.photo), backgroundSize: "cover", backgroundPosition: "center 30%" });
    else if (s.photo) mk("div", "abs", g, null, { left: "-40px", top: "-40px", width: "1160px", height: "2000px", backgroundImage: photoUrl(s.photo), backgroundSize: "cover", backgroundPosition: "center", filter: st.photoFilter ?? "none" });
    const wrap = mk("div", "layer", vis, null, { opacity: 0 }); tl.set(wrap, { opacity: 1 }, s.from).set(wrap, { opacity: 0 }, s.to);
    if (st.card) mk("div", "abs", wrap, null, { left: "56px", top: "200px", width: "968px", height: "1430px", background: st.card, borderRadius: "48px", boxShadow: "0 24px 80px rgba(0,0,0,.35)" });
    const head = s.title ?? (story.title?.lines ?? []).map(l => l.map(p => p.text).join(" ")).join(" ");
    const mark = c => `background:linear-gradient(transparent 58%,${c} 58%,${c} 94%,transparent 94%);-webkit-box-decoration-break:clone;box-decoration-break:clone;padding:0 .08em;margin:0 -.08em`;
    const bar = T2.bar ? mk("div", "abs", wrap, null, { left: `${T2.left}px`, top: `${T2.top - 46}px`, width: "88px", height: "12px", borderRadius: "6px", background: T2.bar }) : null;
    const title = qa(mk("div", "abs", wrap, T2.mark ? `<span style="${mark(T2.mark)}">${esc(head)}</span>` : esc(head), { left: `${T2.left}px`, right: `${T2.left}px`, top: `${T2.top}px`, textAlign: T2.align ?? "center", color: T2.ink,
      fontWeight: T2.weight, fontSize: `${T2.size}px`, lineHeight: T2.lh, letterSpacing: "-0.03em", wordBreak: "keep-all", textWrap: "balance" }), head);
    const bottom0 = st.bottom - (s.cta ? 120 : 0);
    const list = mk("div", "abs", wrap, null, { left: `${st.left}px`, right: `${st.right}px`, color: st.ink, lineHeight: 1.3, letterSpacing: "-0.015em" });
    const rows = s.items.map((it, i) => {
      const a = it.accent && it.text.includes(it.accent) ? it.accent : "";
      const body = a ? esc(it.text).replace(esc(a), `<span style="color:${st.accent};font-weight:${st.accentWeight};${st.accentMark ? mark(st.accentMark) : ""}">${esc(a)}</span>`) : esc(it.text);
      return qa(mk("div", "", list, `<span style="position:absolute;left:0;font-weight:700;color:${st.num ?? st.ink};font-variant-numeric:tabular-nums">${i + 1}</span>${body}`,
        { position: "relative", paddingLeft: "1.3em", fontWeight: st.weight, wordBreak: "keep-all", borderBottom: st.line && i < s.items.length - 1 ? `2px solid ${st.line}` : "none" }), it.text);
    });
    const cta = s.cta ? qa(mk("div", "abs", wrap, `<span style="margin-right:14px">▶</span>${esc(s.cta)}`, { left: `${st.left}px`, background: st.ctaBg, color: st.ctaInk, fontWeight: 700, fontSize: "40px", letterSpacing: "-0.01em", padding: "16px 38px 18px", borderRadius: "999px", whiteSpace: "nowrap" }), s.cta) : null;
    // 직원 QA 12-09 「CTA가 깜빡이면 좋을 것 같습니다」: a slow blink that ends where it began (the short loops)
    if (cta) tl.to(cta, { opacity: 0.3, duration: 0.45, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, 2 * Math.floor((s.to - s.from - 0.6) / 0.9) - 1) }, s.from + 0.5);
    afterFonts.push(() => {   // title first (its real height), then the biggest item size whose list fits what is left; the gap is split above / below each hairline
      const top = T2.top + title.offsetHeight + 64;
      list.style.top = `${top}px`;
      let fs = st.size;
      const fit = gap => { list.style.fontSize = `${fs}px`; rows.forEach((r, i) => { const h = i < rows.length - 1 ? gap / 2 : 0; r.style.paddingBottom = `${h}px`; r.style.marginBottom = `${h}px`; }); return list.offsetHeight; };
      while (fs > st.min && fit(fs * 0.4) > bottom0 - top) fs -= 2;
      const spare = bottom0 - top - fit(0);
      // five or six items (직원 QA 12-09 「8가지에서 5가지 정도로」) spread wider so the sheet is not left half empty
      fit(Math.min(fs * (rows.length <= 6 ? 1.6 : 0.9), Math.max(fs * 0.4, spare / Math.max(1, rows.length - 1))));
      if (cta) cta.style.top = `${top + list.offsetHeight + 52}px`;
    });
  }
  // F3 variant A (silent parable, refs 02 · 03 · 04): the hook title on top, two bright stacked comic panels (sky · fence · grass ·
  // soil), the same start in both; the top one stops at quitAt and its sapling wilts, the bottom one keeps watering through a rainy night
  // until it blooms; a two-line moral in the title's place at T − 2. Outlined cartoon people (4 px ink), faces turn sad / happy.
  function parableScene(s) {
    // CEO 12-09 「레이아웃 맞춰주고, 디자인 퀄리티 조금 올려보자」: the hook title on top (130–350; the moral pops in its place at T − 2),
    // then two rounded comic panels of 600 that fill the safe area down to 1590 — no black header, no empty soil under the panels
    const P0 = L.panel, top0 = 370, H = 600, gap = 20, X0 = 36, W = 1008, ink = P0.ink ?? "#1C1B22";
    const [g0, g] = sheetOf(bgd, { background: L.ground ?? "#141B2D" });
    tl.set(g0, { opacity: 1 }, s.from).set(g0, { opacity: 0 }, s.to);
    const wrap = mk("div", "layer", vis, null, { opacity: 0 }); tl.set(wrap, { opacity: 1 }, s.from).set(wrap, { opacity: 0 }, s.to);
    const lines = (story.title?.lines ?? []).map(l => l.map(p => p.text).join("")).filter(Boolean), head = lines.join(" ");
    const title = head ? qa(mk("div", "abs", wrap, lines.map(esc).join("<br>"), { left: "60px", right: "60px", top: "130px", height: "220px", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", color: "#fff",
      fontWeight: 900, fontSize: `${lines.length > 1 ? 74 : 84}px`, lineHeight: 1.18, letterSpacing: "-0.02em", wordBreak: "keep-all" }), head) : null;
    // 직원 QA 12-09 「망한 쪽은 차이 나는 순간부터 밝기를 서서히 줄여」: the top panel darkens slowly from the moment it stops until the moral
    // (the toon 마이인 character tried the same day read as odd — CEO 12-09 「캐릭터만 원래대로」: the outlined cartoon people stay)
    const panel = (d, y0, quits, shirt) => {
      const gy = y0 + 492, T = s.to - s.from, id = `p${y0}`;
      const fence = Array.from({ length: 26 }, (_, k) => `<path d="M${k * 42 + 8} ${gy - 6} v-78 q13 -22 26 0 v78 z" fill="${P0.fence}" stroke="${P0.fenceLine}" stroke-width="3" stroke-linejoin="round"/>`).join("");
      const tufts = Array.from({ length: 54 }, () => "l10 -13 l10 13").join(" ");
      const rain = Array.from({ length: 46 }, (_, k) => `<line x1="${(k * 97) % 1080}" y1="${y0 + (k * 53) % 460}" x2="${(k * 97) % 1080 - 14}" y2="${y0 + (k * 53) % 460 + 38}" stroke="#fff" stroke-opacity=".6" stroke-width="3" stroke-linecap="round"/>`).join("");
      const cloud = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})"><ellipse cx="0" cy="0" rx="70" ry="30" fill="#fff"/><ellipse cx="-46" cy="8" rx="44" ry="22" fill="#fff"/><ellipse cx="50" cy="10" rx="48" ry="22" fill="#fff"/><ellipse cx="6" cy="-20" rx="40" ry="26" fill="#fff"/></g>`;
      const star = `<path d="M0 -20 L5 -5 L20 0 L5 5 L0 20 L-5 5 L-20 0 L-5 -5 Z" fill="#FFE066" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>`;
      const svg = mk("div", "layer", g, `<svg viewBox="0 0 1080 1920" width="1080" height="1920" style="position:absolute;inset:0">
        <defs><linearGradient id="sky${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P0.skyTop}"/><stop offset="1" stop-color="${P0.sky}"/></linearGradient>
          <linearGradient id="soil${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P0.soil}"/><stop offset="1" stop-color="${P0.soilDeep ?? P0.soil}"/></linearGradient>
          <clipPath id="clip${id}"><rect x="${X0}" y="${y0}" width="${W}" height="${H}" rx="40"/></clipPath></defs>
        <g clip-path="url(#clip${id})">
        <rect x="0" y="${y0}" width="1080" height="${gy - y0}" fill="url(#sky${id})"/>
        <circle cx="880" cy="${y0 + 118}" r="86" fill="#FFF3C4" opacity=".55"/><circle cx="880" cy="${y0 + 118}" r="54" fill="#FFD95A"/>
        <g class="clouds" opacity=".92">${cloud(250, y0 + 250, 1)}${cloud(620, y0 + 150, 0.7)}</g>
        <path d="M0 ${gy - 120} Q 260 ${gy - 230} 520 ${gy - 130} T 1080 ${gy - 170} V ${gy} H0 Z" fill="${P0.hillFar ?? P0.hill}"/>
        <path d="M0 ${gy - 60} Q 200 ${gy - 140} 420 ${gy - 76} T 860 ${gy - 86} T 1080 ${gy - 104} V ${gy} H0 Z" fill="${P0.hill}"/>
        ${fence}<rect x="0" y="${gy - 62}" width="1080" height="9" fill="${P0.fence}" stroke="${P0.fenceLine}" stroke-width="3"/><rect x="0" y="${gy - 30}" width="1080" height="9" fill="${P0.fence}" stroke="${P0.fenceLine}" stroke-width="3"/>
        <rect x="0" y="${gy}" width="1080" height="${y0 + H - gy}" fill="url(#soil${id})"/>
        ${Array.from({ length: 12 }, (_, k) => `<ellipse cx="${(k * 173) % 1000 + 40}" cy="${gy + 44 + (k * 23) % 50}" rx="9" ry="5" fill="${P0.soilDot}" opacity=".7"/>`).join("")}
        <path d="M0 ${gy + 2} ${tufts} V ${gy + 20} H0 Z" fill="${P0.grass}" stroke="${P0.grassLine ?? ink}" stroke-width="3" stroke-linejoin="round"/>
        <rect class="night" x="0" y="${y0}" width="1080" height="${H}" fill="#1A2A5A" opacity="0"/><g class="rain" opacity="0">${rain}</g>
        <ellipse cx="366" cy="${gy + 12}" rx="86" ry="12" fill="#000" opacity=".16"/><ellipse cx="680" cy="${gy + 12}" rx="44" ry="9" fill="#000" opacity=".16"/>
        <g class="plant" transform="translate(680 ${gy + 6}) scale(1.1)"><path class="stem" fill="none" stroke="${ink}" stroke-width="17" stroke-linecap="round"/><path class="stem2" fill="none" stroke="${P0.stem}" stroke-width="9" stroke-linecap="round"/>
          <g class="leaves"></g><g class="flowerAt"><g class="flower" opacity="0">${[0, 60, 120, 180, 240, 300].map(a => `<ellipse rx="27" ry="17" transform="rotate(${a}) translate(32 0)" fill="${P0.petal}" stroke="${ink}" stroke-width="4"/>`).join("")}<circle r="19" fill="#FFD23F" stroke="${ink}" stroke-width="4"/><circle cx="-5" cy="-6" r="5" fill="#fff" opacity=".7"/></g></g></g>
        <g class="stars">${[[-96, -40], [86, -74], [118, 22], [-78, 56], [150, -30]].map(([x, y]) => `<g transform="translate(${680 + x} ${gy - 368 + y})"><g class="star" transform="scale(0)">${star}</g></g>`).join("")}</g>
        <g class="drops"></g>
        <g class="fig" transform="translate(360 ${gy + 6}) scale(.95)">
          <path class="legsO" fill="none" stroke="${ink}" stroke-width="46" stroke-linecap="round" stroke-linejoin="round"/><path class="legs" fill="none" stroke="${P0.jeans}" stroke-width="36" stroke-linecap="round" stroke-linejoin="round"/>
          <g class="shoeL"><path d="M-27 -30 h32 q34 2 38 30 h-70 z" fill="#fff" stroke="${ink}" stroke-width="5" stroke-linejoin="round"/></g><g class="shoeR"><path d="M-27 -30 h32 q34 2 38 30 h-70 z" fill="#fff" stroke="${ink}" stroke-width="5" stroke-linejoin="round"/></g>
          <path class="armLO" fill="none" stroke="${ink}" stroke-width="38" stroke-linecap="round" stroke-linejoin="round"/><path class="armL" fill="none" stroke="${shirt}" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/>
          <g class="handL"><circle r="16" fill="${P0.skin}" stroke="${ink}" stroke-width="5"/></g>
          <path class="bodyO" fill="none" stroke="${ink}" stroke-width="104" stroke-linecap="round"/><path class="body" fill="none" stroke="${shirt}" stroke-width="94" stroke-linecap="round"/>
          <g class="can"><path d="M-30 -14 q-24 0 -24 17 q0 17 24 17" fill="none" stroke="${ink}" stroke-width="6" stroke-linecap="round"/><path d="M22 -10 l42 -24" stroke="${ink}" stroke-width="14" stroke-linecap="round"/><path d="M22 -10 l42 -24" stroke="${P0.can}" stroke-width="6" stroke-linecap="round"/><rect x="-30" y="-24" width="54" height="48" rx="9" fill="${P0.can}" stroke="${ink}" stroke-width="5"/><rect x="-22" y="-17" width="10" height="26" rx="5" fill="#fff" opacity=".45"/></g>
          <path class="armRO" fill="none" stroke="${ink}" stroke-width="38" stroke-linecap="round" stroke-linejoin="round"/><path class="armR" fill="none" stroke="${shirt}" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/>
          <g class="handR"><circle r="16" fill="${P0.skin}" stroke="${ink}" stroke-width="5"/></g>
          <g class="head"><circle cx="-58" cy="8" r="12" fill="${P0.skin}" stroke="${ink}" stroke-width="5"/><circle cx="58" cy="8" r="12" fill="${P0.skin}" stroke="${ink}" stroke-width="5"/>
            <circle r="60" fill="${P0.skin}" stroke="${ink}" stroke-width="5"/>
            <path d="M-60 0 Q -68 -72 0 -74 Q 68 -72 60 2 Q 54 -30 26 -38 Q 4 -20 -30 -38 Q -52 -32 -60 0 Z" fill="${P0.hair}" stroke="${ink}" stroke-width="5" stroke-linejoin="round"/>
            <circle cx="-34" cy="28" r="11" fill="#FF8A80" opacity=".5"/><circle cx="38" cy="28" r="11" fill="#FF8A80" opacity=".5"/>
            <g class="eyes" opacity="1"><ellipse cx="-19" cy="9" rx="6.5" ry="8.5" fill="${ink}"/><ellipse cx="23" cy="9" rx="6.5" ry="8.5" fill="${ink}"/><circle cx="-17" cy="6" r="2.4" fill="#fff"/><circle cx="25" cy="6" r="2.4" fill="#fff"/></g>
            <g class="eyesHappy" opacity="0"><path d="M-29 12 Q -19 -2 -9 12 M13 12 Q 23 -2 33 12" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round"/></g>
            <g class="brows" opacity="0"><path d="M-33 -10 L-11 -17 M37 -10 L15 -17" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round"/><path d="M-40 22 q-8 14 0 19 q8 -5 0 -19z" fill="#5CC8F5" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/></g>
            <path class="mouth" d="M-14 30 Q 2 44 20 30" fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g></g>
        <rect class="dim" x="0" y="${y0}" width="1080" height="${H}" fill="#0A0E1A" opacity="0"/>
        </g></svg>`);
      // POSE is shared with the explainer's stick figures; this wider body needs the cheering elbows out past the shoulders
      const PP = { ...POSE, cheer: { ...POSE.cheer, elx: -80, ely: -232, hlx: -106, hly: -334, erx: 80, ery: -232, hrx: 106, hry: -334 } };
      const q = c => svg.querySelector(c), Pz = { ...PP.stand };
      // a small-bodied, big-headed person: the pose joints at 80 % height, arms from the shoulders (the far one behind the body), legs from the hips
      const draw = () => {
        const J = (k, dx = 0, dy = 0) => `${Pz[k + "x"] + dx} ${Pz[k + "y"] * 0.8 + dy}`, set = (c, d) => { q(c + "O").setAttribute("d", d); q(c).setAttribute("d", d); };
        set(".legs", `M${J("h", -18)} L${J("kl")} L${J("fl", 0, -24)} M${J("h", 18)} L${J("kr")} L${J("fr", 0, -24)}`); set(".body", `M${J("n", 0, 26)} L${J("h", 0, -8)}`);
        set(".armL", `M${J("n", -30, 34)} L${J("el")} L${J("hl")}`); set(".armR", `M${J("n", 30, 34)} L${J("er")} L${J("hr")}`);
        const dx = Pz.nx - Pz.hx, dy = (Pz.ny - Pz.hy) * 0.8, l = Math.hypot(dx, dy) || 1;
        q(".head").setAttribute("transform", `translate(${Pz.nx + dx / l * 56} ${Pz.ny * 0.8 + dy / l * 56})`);
        q(".can").setAttribute("transform", `translate(${Pz.hrx + 18} ${Pz.hry * 0.8})`);
        for (const [c, k2] of [[".shoeL", "fl"], [".shoeR", "fr"], [".handL", "hl"], [".handR", "hr"]]) q(c).setAttribute("transform", `translate(${J(k2)})`);
      }; draw();
      const pose = (name, at, dur = 0.25) => tl.to(Pz, { ...PP[name], duration: dur, ease: "power1.inOut", onUpdate: draw }, at);
      const stop = quits ? (d.quitAt ?? s.from + T * 0.38) : s.from + T * 0.7;
      const drift = { x: 0 }, clouds = q(".clouds"); tl.to(drift, { x: 46, duration: T, ease: "none", onUpdate: () => clouds.setAttribute("transform", `translate(${drift.x} 0)`) }, s.from);
      // the sapling: grows while watered; the top one stops at ~35 % and wilts, the bottom one blooms at `stop`
      const grow = { h: 0.08, wilt: 0 }, leaves = q(".leaves");
      const plant = () => {
        const hgt = 30 + grow.h * 300, bend = grow.wilt * 90, tip = `${bend} ${-hgt + grow.wilt * 60}`;
        const d2 = `M0 0 Q ${bend * 0.2} ${-hgt * 0.6} ${tip}`;
        q(".stem").setAttribute("d", d2); q(".stem2").setAttribute("d", d2);
        q(".stem2").setAttribute("stroke", grow.wilt > 0.3 ? P0.wilted : P0.stem);
        leaves.innerHTML = [0.35, 0.6, 0.85].filter(f => grow.h > f - 0.25).map((f, k) => `<path d="M0 0 Q 24 -24 58 0 Q 24 24 0 0 Z" transform="translate(${bend * f * f} ${-hgt * f + grow.wilt * 40 * f}) rotate(${(k % 2 ? -28 : 208) + grow.wilt * 60})" fill="${grow.wilt > 0.3 ? P0.wilted : P0.leaf}" stroke="${ink}" stroke-width="4" stroke-linejoin="round"/>`).join("");
        q(".flowerAt").setAttribute("transform", `translate(${tip})`);
      }; plant();
      tl.to(grow, { h: quits ? 0.35 : 1, duration: stop - s.from, ease: "none", onUpdate: plant }, s.from);
      for (let t = s.from + 0.2, k = 0; t < stop - 0.2; t += 0.45, k++) {   // watering: lean in and out, a drop falls from the spout
        pose(k % 2 ? "strainB" : "strainA", t);
        const dr = document.createElementNS("http://www.w3.org/2000/svg", "circle"); dr.setAttribute("r", "8"); dr.setAttribute("fill", "#5CC8F5"); dr.setAttribute("stroke", ink); dr.setAttribute("stroke-width", "3"); dr.setAttribute("opacity", "0"); q(".drops").appendChild(dr);
        tl.fromTo(dr, { attr: { cx: 556, cy: gy - 150 }, opacity: 1 }, { attr: { cx: 656, cy: gy - 14 }, opacity: 0, duration: 0.4, ease: "power1.in", immediateRender: false }, t + 0.1);
      }
      if (quits) {
        pose("slump", stop, 0.35); tl.set(q(".can"), { opacity: 0 }, stop);
        tl.to(grow, { wilt: 1, duration: 1.6, ease: "power1.inOut", onUpdate: plant }, stop + 0.8);
        tl.set(q(".mouth"), { attr: { d: "M-12 40 Q 3 28 18 40" } }, stop).set(q(".brows"), { attr: { opacity: 1 } }, stop);
        tl.to(q(".dim"), { opacity: 0.5, duration: Math.max(1, s.to - 2.3 - stop), ease: "none" }, stop);
      } else {
        pose("cheer", stop + 0.1, 0.3); tl.set(q(".can"), { opacity: 0 }, stop + 0.1);
        const fl = q(".flower"), B = { k: 0 }, bloom = () => { fl.setAttribute("opacity", B.k > 0.01 ? 1 : 0); fl.setAttribute("transform", `scale(${B.k})`); };
        tl.to(B, { k: 1, duration: 0.35, ease: "back.out(3)", onUpdate: bloom }, stop);
        tl.set(q(".mouth"), { attr: { d: "M-20 24 Q 2 56 24 24 Z", fill: "#8C2A36" } }, stop + 0.1).set(q(".eyes"), { attr: { opacity: 0 } }, stop + 0.1).set(q(".eyesHappy"), { attr: { opacity: 1 } }, stop + 0.1);
        svg.querySelectorAll(".star").forEach((st, k) => {   // sparkles around the bloom: pop, hold, shrink (scale by attribute — see the flower)
          const K = { k: 0 }, up = () => st.setAttribute("transform", `scale(${K.k})`);
          tl.to(K, { k: 1, duration: 0.25, ease: "back.out(3)", onUpdate: up }, stop + 0.15 + k * 0.08).to(K, { k: 0, duration: 0.3, ease: "power1.in", onUpdate: up }, stop + 1.1 + k * 0.08);
        });
      }
      if (s.tintAt != null) tl.to([q(".night"), q(".rain")], { opacity: (i) => i ? 1 : 0.45, duration: 0.6 }, s.tintAt).to([q(".night"), q(".rain")], { opacity: 0, duration: 0.6 }, s.tintTo ?? s.from + T * 0.62);
      if (s.tintAt != null) tl.fromTo(q(".rain"), { y: 0 }, { y: 60, duration: 0.25, repeat: Math.ceil(((s.tintTo ?? s.to) - s.tintAt) / 0.25), ease: "none" }, s.tintAt);
      mk("div", "abs", wrap, null, { left: `${X0}px`, top: `${y0}px`, width: `${W}px`, height: `${H}px`, boxSizing: "border-box", border: `5px solid ${ink}`, borderRadius: "40px", boxShadow: "0 12px 0 rgba(0,0,0,.3)" });
      qa(mk("div", "abs", wrap, `<span style="display:inline-block;width:22px;height:22px;border-radius:50%;background:${shirt};border:4px solid ${ink};margin-right:14px;vertical-align:-2px"></span>${esc(d.label)}`,
        { left: `${X0 + 24}px`, top: `${y0 + 22}px`, background: "#fff", color: ink, border: `4px solid ${ink}`, borderRadius: "999px", padding: "8px 26px 10px 20px", fontWeight: 800, fontSize: "40px", letterSpacing: "-0.01em", whiteSpace: "nowrap" }), d.label);
    };
    panel(s.top, top0, true, L.panel.shirtA); panel(s.bottom, top0 + H + gap, false, L.panel.shirtB);
    if (s.bubble) {   // a thought bubble right of the top person's head, two small circles leading to it
      const hold = Math.max(1.4, 0.4 + 0.06 * s.bubble.text.length), at = s.bubble.at ?? s.from + 1.8;
      const bb = qa(mk("div", "abs", wrap, `${esc(s.bubble.text)}<span style="position:absolute;left:-6px;bottom:-22px;width:22px;height:22px;border-radius:50%;background:#fff;border:4px solid ${ink}"></span><span style="position:absolute;left:-30px;bottom:-44px;width:12px;height:12px;border-radius:50%;background:#fff;border:4px solid ${ink}"></span>`,
        { left: "470px", top: `${top0 + 104}px`, maxWidth: "500px", background: "#fff", color: ink, border: `4px solid ${ink}`, borderRadius: "32px", padding: "16px 28px 18px", fontWeight: 800, fontSize: "46px", lineHeight: 1.15, wordBreak: "keep-all", opacity: 0 }), s.bubble.text);
      tl.fromTo(bb, { opacity: 1, scale: 0, transformOrigin: "0% 100%" }, { keyframes: [{ scale: 1.08, duration: 0.14 }, { scale: 1, duration: 0.06 }] }, at).set(bb, { opacity: 0 }, at + hold);
    }
    if (s.moral?.length) {   // the moral takes the title's place for the last 2 s
      const mb = mk("div", "abs", wrap, s.moral.map((l, i) => `<div class="m${i}" style="color:${i ? L.moral.line2 : "#fff"};${i ? `text-shadow:0 0 18px ${L.moral.line2}99` : ""};opacity:0">${esc(l)}</div>`).join(""),
        { left: "60px", width: "960px", top: "130px", height: "220px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", fontWeight: 900, fontSize: `${L.moral.size}px`, lineHeight: 1.16, textAlign: "center", wordBreak: "keep-all", opacity: 0 });
      mb.dataset.box = "교훈 상자";
      if (title) tl.set(title, { opacity: 0 }, s.to - 2.05);
      tl.set(mb, { opacity: 1 }, s.to - 2.05);
      s.moral.forEach((l, i) => { const e = qa(mb.querySelector(`.m${i}`), l); tl.set(e, { opacity: 1 }, s.to - (i ? 1.35 : 2.0)); popFrames(e, s.to - (i ? 1.35 : 2.0)); });
    }
  }
  let band = null, quiz = null;
  const accentHtmlTop = (text, word, color) => word && text.includes(word) ? esc(text).replace(esc(word), `<span style="color:${color}">${esc(word)}</span>`) : esc(text);
  const titlePieces = (line, color) => line.map(p => p.accent ? `<span style="color:${color}">${esc(p.text)}</span>` : esc(p.text)).join(" ");
  if (look === "letterbox" || look === "toon") {   // toon (9번): the same fixed title and square band, drawn cuts in it
    stage.style.background = L.bg;
    band = mk("div", "abs", bg, null, { left: `${ox}px`, top: `${oy + L.band.top * k}px`, width: "1080px", height: `${L.band.bottom - L.band.top}px`, overflow: "hidden", background: "#000",
      ...(vertical ? {} : { transform: `scale(${k})`, transformOrigin: "0 0" }) });
    const t = mk("div", "abs", box, (story.title?.lines ?? []).map((l, i) => `<div style="color:${i === (story.title.accentLine ?? L.accentLine) ? L.accent : "#fff"}">${titlePieces(l, L.accent)}</div>`).join(""),
      { left: "90px", right: "90px", top: `${L.titleTop}px`, textAlign: "center", fontWeight: 900, fontSize: `${L.titleSize}px`, lineHeight: `${L.titlePitch}px`, letterSpacing: "-0.015em", whiteSpace: "nowrap", zIndex: 50 });
    qa(t, "제목");
    const endAt = story.scenes.find(s => s.type === "endcard" || s.type === "source" || (s.type === "more" && look !== "toon" && s.kind !== "ad"))?.from;   // toon · an ad end inside the frame
    if (endAt) tl.set(t, { opacity: 0 }, endAt);
  } else if (look === "kinetic" || look === "rules") {
    stage.style.background = "#000";
    stage.insertBefore(mk("div", "layer", stage, null, { background: "radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 45%, rgba(0,0,0,.6) 100%)", zIndex: 1 }), box);
    box.style.zIndex = 2;
    const hook = qa(mk("div", "abs", box, (story.title?.lines ?? []).map(l => `<div>${titlePieces(l, L.accent)}</div>`).join(""),
      { left: "110px", right: "110px", top: `${L.hook.top}px`, textAlign: "center", color: "#fff", fontWeight: 900, fontSize: `${L.hook.size}px`, lineHeight: 1.16, letterSpacing: "-0.01em", textShadow: "0 0 18px rgba(212,170,83,.75), 0 3px 10px rgba(0,0,0,.7)", wordBreak: "keep-all" }), "제목");
    if (look === "rules") hook.style.display = "none";   // the rules kind opens on its own title card
    tl.set(hook, { opacity: 0 }, story.scenes[0]?.to ?? 2.5);
    const black = mk("div", "abs", box, null, { ...bleed, background: "#000", opacity: 0, zIndex: 90 });
    const moreAt = story.scenes.find(s => s.type === "more")?.from;   // the cuts fade to black, then the ending card (or the video ends)
    tl.to(black, { opacity: 1, duration: 0.3, ease: "none" }, (moreAt ?? story.duration) - 0.3);
    if (moreAt != null) tl.set(black, { opacity: 0 }, moreAt);
  } else if (look === "quiz") {
    stage.style.background = "#0C0D18"; bg.style.background = L.bg;
    for (let i = 0; i < 14; i++) {   // slow white bokeh, the same every render
      const r = (i * 9301 + 49297) % 233280 / 233280, d = 40 + Math.round(r * 120), x = (i * 211) % F.w, y = (i * 389) % F.h;
      const b = mk("div", "abs", bg, null, { left: `${x}px`, top: `${y}px`, width: `${d}px`, height: `${d}px`, borderRadius: "50%", background: "#fff", filter: "blur(18px)", opacity: 0.15 + r * 0.3 });
      tl.to(b, { x: (i % 2 ? 1 : -1) * 12 * story.duration, y: -8 * story.duration, duration: story.duration, ease: "none" }, 0);
    }
  } else if (look === "explainer") {
    bg.style.background = L.ground;
  } else if (look === "listcard") {
    stage.style.background = (L.grounds[story.scenes.find(x => x.type === "sheet")?.ground ?? "light"] ?? L.grounds.light).bg;
  } else if (look === "listloop") {
    stage.style.background = (L.styles[story.scenes[0]?.style ?? "paper"] ?? L.styles.paper).bg;
  } else if (look === "table" || look === "venn") {
    stage.style.background = L.ground;
  } else if (look === "vlog") {
    stage.style.background = "#000";
  }

  // the one-sheet ads (table · venn): the layer, a two-line title with one marked word, the button under the picture and words that shrink
  // to their room once the fonts are in. Drawn in the 1350-high band from L.fit.top, so 4:5 shows it at full size, 9:16 with the ground
  // above and below and 1:1 whole and smaller.
  const oneSheet = (s, [bx, by, bw, bh] = [120, 1178, 840, 110]) => {
    const Y = L.fit.top, A = L.accent, fits = [];
    const w = mk("div", "layer", vis, null, { opacity: 0 }); tl.set(w, { opacity: 1 }, s.from).set(w, { opacity: 0 }, s.to);
    const word = (parent, text, size, room, css) => { const e = qa(mk("span", "", parent, esc(text), { whiteSpace: "nowrap", fontSize: `${size}px`, letterSpacing: "-0.02em", ...css }), text); fits.push([e, room, size]); return e; };
    const mark = `color:${A};background:linear-gradient(transparent 14%,${L.mark} 14%);padding:0 .05em;margin:0 -.05em`;
    qa(mk("div", "abs", w, (story.title?.lines ?? []).map(l => `<div>${l.map(p => p.accent ? `<span style="${mark}">${esc(p.text)}</span>` : esc(p.text)).join("")}</div>`).join(""),
      { left: "40px", right: "40px", top: `${L.titleTop}px`, textAlign: "center", color: L.ink, fontWeight: L.titleWeight ?? 900, fontSize: `${L.titleSize}px`, lineHeight: L.titleLine ?? 1.18, letterSpacing: "-0.025em", whiteSpace: "pre" }),
      (story.title?.lines ?? []).map(l => l.map(p => p.text).join("")).join(" "));
    const btn = mk("div", "abs", w, null, { left: `${bx}px`, top: `${Y + by}px`, width: `${bw}px`, height: `${bh}px`, borderRadius: `${bh / 2}px`, background: A, display: "flex", alignItems: "center", justifyContent: "center" });
    const say = mk("div", "", btn, null, { display: "flex", alignItems: "center", gap: "18px", color: "#fff", fontWeight: 700 });
    const hand = () => L.ctaMark ? mk("span", "", say, L.ctaMark, { display: "inline-block", fontSize: `${L.ctaSize * 0.9}px` }) : null;
    const h1 = hand(), line = word(say, s.cta, L.ctaSize, bw - 96 - (L.ctaMark ? 2 * (L.ctaSize + 18) : 0), {}), h2 = hand();
    afterFonts.push(() => fits.forEach(([e, room, size]) => { let fs = size; while (e.offsetWidth > room && fs > 18) e.style.fontSize = `${--fs}px`; }));
    return { w, Y, A, word, line, hands: h1 ? [h1, h2] : [] };
  };

  const scenes = {
    opening(s) {
      const ph = mk("div", "photo", bg, null, { backgroundImage: photoUrl(s.photo) }), v = mk("div", "veil", bg);
      tl.fromTo(ph, { scale: 1.16 }, { scale: 1, duration: s.to + 0.2, ease: "none" }, 0)
        .fromTo(titleWords, { opacity: 0, y: 60, scale: 0.6 }, { opacity: 1, y: 0, scale: 1, duration: 0.45, ease: M.pop, stagger: 0.11 }, s.from + 0.04);
      accents.forEach(([p]) => tl.fromTo(p, { scaleX: 0 }, { scaleX: 1, duration: 0.4, ease: "expo.out" }, s.from + 0.75));
      const lift = G.titleTop - G.heroTop;
      tl.to(top, { opacity: 1, duration: 0.42 }, s.to - 0.15).to(title, { y: lift, scale: T.type.titleTopScale, duration: 0.5, ease: M.move }, s.to - 0.15);
      accents.forEach(([p, w]) => tl.to(p, { opacity: 0, duration: 0.25 }, s.to - 0.05).to(w, { color: C.accentText, duration: 0.25 }, s.to - 0.05));
      tl.to([ph, v], { opacity: 0, duration: 0.3 }, s.to + 0.1);
    },
    // C: a situation photo with a person card, a tape label and/or steps that light up as they are said
    photo(s) {
      const ph = mk("div", "photo", bg, null, { backgroundImage: photoUrl(s.photo), opacity: 0 }), v = mk("div", "layer", bg, null, { opacity: 0, background: T.photo.veil });
      const a = s.from - 0.05, b = s.to;
      tl.to([ph, v], { opacity: 1, duration: s.enter === "whip" ? 0.01 : 0.3 }, a).fromTo(ph, { scale: M.drift + 0.02, x: 30 }, { scale: 1.02, x: -30, duration: b - a + 0.4, ease: "none" }, a);
      if (s.enter === "whip") tl.fromTo(ph, { xPercent: 100, filter: "blur(10px)" }, { xPercent: 0, filter: "blur(0px)", duration: M.whip + 0.02, ease: M.ease }, a);
      if (s.exit === "whip") tl.to([ph, v], { yPercent: -100, duration: M.whip, ease: M.out }, b - 0.2).set([ph, v], { opacity: 0 }, b + 0.2);
      else tl.to([ph, v], { opacity: 0, duration: 0.3 }, b);
      if (s.persona) {
        const c = mk("div", "card", vis, `<div class="abs" style="left:34px;top:34px;width:124px;height:124px;border-radius:50%;background:var(--brand)"></div>
          <div class="abs" style="left:58px;top:56px;width:76px;height:36px;border-radius:38px 38px 0 0;background:#fff;opacity:.9"></div>
          <div class="abs" style="left:66px;top:96px;width:60px;height:44px;border-radius:30px 30px 6px 6px;background:#fff;opacity:.9"></div>
          <div class="abs n" style="left:190px;top:30px;font-weight:900;font-size:64px">${esc(s.persona.name)}</div>
          <div class="abs d" style="left:192px;top:110px;font-weight:600;font-size:44px;color:var(--gray)">${esc(s.persona.desc)}</div>`,
          { left: `${G.left}px`, top: "560px", width: `${Math.max(560, 232 + Math.max(s.persona.name.length * 62, s.persona.desc.length * 43))}px`, height: "192px", opacity: 0 });
        qa(c.querySelector(".n"), s.persona.name); qa(c.querySelector(".d"), s.persona.desc); c.dataset.box = "인물 카드";
        tl.fromTo(c, { opacity: 0, x: -260, rotation: -6 }, { opacity: 1, x: 0, rotation: 0, duration: 0.55, ease: "back.out(1.6)" }, s.persona.at)
          .to(c, { opacity: 0, x: -120, duration: 0.3, ease: M.out }, s.to - 0.3);
      }
      if (s.tape) {
        const html = s.tape.lines.map((l, i) => i === s.tape.accent ? `<em>${esc(l)}</em>` : esc(l)).join("<br>");
        const t = qa(mk("div", "tape", vis, html, { left: `${G.left}px`, top: `${s.tape.top ?? 840}px`, opacity: 0 }), s.tape.lines.join(" "));
        tl.fromTo(t, { opacity: 0, x: 200, rotation: 8 }, { opacity: 1, x: 0, rotation: -3, duration: 0.5, ease: "back.out(1.7)" }, s.tape.at)
          .to(t, { y: -14, duration: Math.max(0.5, s.to - s.tape.at - 0.8), ease: "none" }, s.tape.at + 0.5).to(t, { opacity: 0, y: -200, duration: 0.3, ease: M.out }, s.to - 0.3);
      }
      if (s.steps?.length) {
        const gap = 200, y0 = 760 - (s.steps.length - 1) * gap / 2;
        s.steps.forEach((st, i) => {
          const c = qa(mk("div", "chip", vis, esc(st.text), { left: "540px", top: `${y0 + i * gap}px`, opacity: 0 }), st.text);
          tl.fromTo(c, { opacity: 0, scale: 0.5, xPercent: -50 }, { opacity: 1, scale: 1, xPercent: -50, duration: 0.42, ease: M.pop }, st.at - 0.08).to(c, { opacity: 0, duration: 0.3 }, s.to - 0.3);
          if (i) {
            tl.to(vis.querySelectorAll(".chip")[vis.querySelectorAll(".chip").length - 2], { background: C.line, color: C.gray, duration: 0.2 }, st.at);
            const a = mk("div", "abs", vis, null, { left: "536px", top: `${y0 + (i - 1) * gap + 130}px`, width: "8px", height: "0px", background: "#fff", borderRadius: "4px" });
            tl.to(a, { height: gap - 140, duration: 0.25, ease: "power2.out" }, st.at - 0.2).to(a, { opacity: 0, duration: 0.3 }, s.to - 0.3);
          }
        });
      }
      return ph;
    },
    // B: one stimulus, two reactions — the face changes, one person sees it (a sight line draws), the others don't; it can carry on into
    // the prepared words that halve and a progress bar that rushes to the end, all on the same card (one picture turning into the next)
    react(s) {
      backdrop(s.photo, s.from - 0.2, s.to, true);
      const box = mk("div", "layer", vis, `<svg viewBox="0 0 1080 1920" width="1080" height="1920" style="position:absolute;inset:0">
        <defs><filter id="sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="14" stdDeviation="20" flood-color="#1E246E" flood-opacity=".18"/></filter></defs>
        <rect id="bcard" x="${G.left}" y="${G.top}" width="${G.right - G.left}" height="${G.bottom - G.top}" rx="${Math.round(T.card.radius * 4 / 3)}" fill="#fff" filter="url(#sh)" opacity="0"/>
        <line id="sight" x1="540" y1="690" x2="335" y2="810" stroke="${C.brand}" stroke-width="9" stroke-linecap="round" stroke-dasharray="14 18" opacity="0"/>
        <g transform="translate(540 760)"><g id="face">
          <circle r="160" fill="#fff" stroke="${C.ink}" stroke-width="11" filter="url(#sh)"/>
          <rect id="browL" x="-96" y="-66" width="64" height="15" rx="7.5" fill="${C.ink}"/><rect id="browR" x="32" y="-66" width="64" height="15" rx="7.5" fill="${C.ink}"/>
          <circle cx="-60" cy="-16" r="15" fill="${C.ink}"/><circle cx="60" cy="-16" r="15" fill="${C.ink}"/>
          <path id="mouth" d="M -66 70 Q 0 96 66 70" stroke="${C.ink}" stroke-width="13" fill="none" stroke-linecap="round"/></g></g>
        <g transform="translate(540 1000)"><g id="tag" opacity="0"><rect x="-150" y="-46" width="300" height="92" rx="46" fill="${C.soft}"/><text id="tagT" text-anchor="middle" y="16" font-size="46" font-weight="700" fill="${C.brand}">${esc(s.stimulus.label)}</text></g></g>
        <g transform="translate(305 880)"><g id="me" opacity="0"><circle id="ring" r="118" fill="none" stroke="${C.brand}" stroke-width="8" opacity="0"/>
          <circle r="92" fill="${C.brand}"/><path d="M -42 -4 Q 0 -38 42 -4 Q 0 30 -42 -4" fill="#fff"/><circle r="14" fill="${C.brand}"/>
          <text id="meT" text-anchor="middle" y="160" font-size="50" font-weight="900" fill="${C.ink}">${esc(s.a.label)}</text></g></g>
        <g transform="translate(775 880)"><g id="team" opacity="0">
          ${[-74, 0, 74].map((x, i) => `<g class="tm" transform="translate(${x} ${i === 1 ? -30 : 0})"><circle r="56" fill="${C.muted}"/><rect class="lid" x="-24" y="-6" width="48" height="12" rx="6" fill="${C.gray}"/></g>`).join("")}
          <text id="teamT" text-anchor="middle" y="160" font-size="50" font-weight="900" fill="${C.gray}">${esc(s.b.label)}</text></g></g>
        ${s.bubble ? `<g transform="translate(540 670)"><g id="bubble" opacity="0">
          <text id="bubT" text-anchor="middle" y="-202" font-size="50" font-weight="900" fill="${C.ink}">${esc(s.bubble.label)}</text>
          <rect x="-330" y="-180" width="660" height="330" rx="56" fill="#fff" stroke="${C.ink}" stroke-width="10" filter="url(#sh)"/>
          <path d="M -46 146 L 0 214 L 50 146" fill="#fff" stroke="${C.ink}" stroke-width="10" stroke-linejoin="round"/>
          ${[0, 1, 2, 3].map(i => `<rect class="bl" x="-262" y="${-124 + i * 72}" width="524" height="38" rx="19" fill="${i ? C.mutedInk : C.brand}"/>`).join("")}</g></g>` : ""}
        ${s.progress ? `<g transform="translate(540 760)"><g id="prog" opacity="0">
          <text id="progT" text-anchor="middle" y="-70" font-size="54" font-weight="900" fill="${C.ink}">${esc(s.progress.label)}</text>
          <rect x="-330" y="-22" width="660" height="44" rx="22" fill="${C.line}"/><rect id="fill" x="-330" y="-22" width="660" height="44" rx="22" fill="${C.brand}"/>
          <g transform="translate(300 -170)"><g id="stamp" opacity="0"><circle r="74" fill="${C.stamp}"/><text id="stampT" text-anchor="middle" y="20" font-size="58" font-weight="900" fill="#fff">${esc(s.progress.stamp || "끝")}</text></g></g></g></g>` : ""}
      </svg>`);
      const S = id => box.querySelector(id);
      [["#tagT", s.stimulus.label], ["#meT", s.a.label], ["#teamT", s.b.label], ...(s.bubble ? [["#bubT", s.bubble.label]] : []), ...(s.progress ? [["#progT", s.progress.label], ["#stampT", s.progress.stamp || "끝"]] : [])].forEach(([id, l]) => qa(S(id), l));
      const st = s.stimulus;
      tl.fromTo(S("#bcard"), { opacity: 0, scale: 0.9, transformOrigin: "50% 50%" }, { opacity: 1, scale: 1, duration: 0.45, ease: "back.out(1.5)" }, s.from - 0.15)
        .fromTo(S("#face"), { scale: 0, transformOrigin: "50% 50%" }, { scale: 1, duration: 0.55, ease: M.enter }, s.from - 0.1)
        .fromTo(S("#tag"), { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.35, ease: M.ease }, st.at)
        .to(S("#mouth"), { attr: { d: "M -66 92 Q 0 40 66 92" }, duration: 0.38, ease: "back.out(2)" }, st.changeAt)
        .to(S("#browL"), { rotation: 16, transformOrigin: "100% 50%", y: 12, duration: 0.32, ease: "back.out(2)" }, st.changeAt)
        .to(S("#browR"), { rotation: -16, transformOrigin: "0% 50%", y: 12, duration: 0.32, ease: "back.out(2)" }, st.changeAt)
        .to(S("#face"), { x: -8, duration: 0.05, yoyo: true, repeat: 5 }, st.changeAt + 0.25)
        .to(S("#face"), { y: -170, scale: 0.68, duration: 0.6, ease: M.move }, s.a.at - 0.15)
        .to(S("#tag"), { y: -260, opacity: 0, duration: 0.45, ease: M.move }, s.a.at - 0.15)
        .fromTo(S("#me"), { opacity: 0, scale: 0.4, transformOrigin: "50% 50%" }, { opacity: 1, scale: 1, duration: 0.5, ease: M.enter }, s.a.at)
        .fromTo(S("#sight"), { opacity: 1, attr: { "stroke-dasharray": "300 300", "stroke-dashoffset": 300 } }, { attr: { "stroke-dashoffset": 0 }, duration: 0.45, ease: "power2.out" }, s.a.at + 0.22)
        .fromTo(S("#ring"), { opacity: 0.9, scale: 0.8, transformOrigin: "50% 50%" }, { opacity: 0, scale: 1.45, duration: 0.75, ease: "power2.out", repeat: 1 }, s.a.at + 0.35)
        .fromTo(S("#team"), { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.42, ease: M.ease }, s.b.at)
        .fromTo(box.querySelectorAll("#team .tm"), { scale: 0.5, transformOrigin: "50% 50%" }, { scale: 1, duration: 0.38, ease: "back.out(2)", stagger: M.stagger }, s.b.at);
      if (s.b.closeAt) tl.to(box.querySelectorAll("#team .lid"), { fill: C.ink, duration: 0.15 }, s.b.closeAt);
      if (s.b.dimAt) tl.to(S("#team"), { opacity: 0.32, duration: 0.3 }, s.b.dimAt);
      const next = s.bubble?.at ?? s.progress?.at;
      if (next) {   // the person carries on to the centre; the rest leaves
        const go = (s.bubble?.moveAt ?? next) - 0.1;
        tl.to([S("#face"), S("#sight"), S("#team")], { opacity: 0, duration: 0.3, ease: "power2.in" }, go - 0.1)
          .to(S("#meT"), { opacity: 0, duration: 0.2 }, go - 0.1).to(S("#me"), { x: 235, y: 85, scale: 1, duration: 0.65, ease: M.move }, go);
      }
      if (s.bubble) {
        const b = s.bubble;
        tl.fromTo(S("#bubble"), { opacity: 0, scale: 0.3, transformOrigin: "50% 100%" }, { opacity: 1, scale: 1, duration: 0.5, ease: "back.out(1.6)" }, b.at)
          .fromTo(box.querySelectorAll("#bubble .bl"), { scaleX: 0, transformOrigin: "0% 50%" }, { scaleX: 1, duration: 0.32, ease: M.ease, stagger: 0.07 }, b.linesAt ?? b.at + 0.6);
        if (b.shrinkAt) tl.to(box.querySelectorAll("#bubble .bl"), { scaleX: i => (i < 2 ? 0.5 : 0), duration: 0.42, ease: M.move, stagger: 0.05 }, b.shrinkAt);
        if (s.progress) tl.to(S("#bubble"), { y: -60, scale: 0, opacity: 0, duration: 0.4, ease: M.out }, s.progress.at - 0.1);
      }
      if (s.progress) {
        const p = s.progress;
        tl.fromTo(S("#prog"), { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.35, ease: M.ease }, p.at)
          .fromTo(S("#fill"), { scaleX: 0, transformOrigin: "0% 50%" }, { scaleX: 1, transformOrigin: "0% 50%", duration: 0.6, ease: "power4.in" }, p.fillAt)
          .fromTo(S("#stamp"), { opacity: 0, scale: 2.4, rotation: -30, transformOrigin: "50% 50%" }, { opacity: 1, scale: 1, rotation: -12, duration: 0.35, ease: "back.out(2.2)" }, p.stampAt ?? p.fillAt + 0.6);
      }
      tl.to(box, { xPercent: -100, duration: 0.36, ease: M.out }, s.to - 0.1).set(box, { autoAlpha: 0 }, s.to + 0.3);
    },
    // D: a messenger window — each message is typed while it is said, deleted, or sent
    messenger(s) {
      backdrop(s.photo, s.from - 0.1, s.to, true);
      const c = card(`<div class="abs" style="left:40px;top:34px;width:92px;height:92px;border-radius:50%;background:var(--muted)"></div>
        <div class="abs nm" style="left:156px;top:44px;font-weight:900;font-size:${T.type.cardHead}px">${esc(s.name)}</div>
        <div class="abs" style="left:0;right:0;top:160px;height:2px;background:var(--soft)"></div>
        <div class="abs sent" style="right:40px;top:196px;max-width:620px;background:var(--brand);color:#fff;font-weight:600;font-size:${T.type.cardBody - 8}px;line-height:1.32;padding:22px 32px;border-radius:38px 38px 8px 38px;opacity:0"></div>
        <div class="abs" style="left:30px;right:30px;bottom:30px;height:190px;border-radius:32px;background:#F4F5FB"></div>
        <div class="abs typed" style="left:62px;right:150px;bottom:62px;font-weight:700;font-size:${T.type.cardBody - 6}px;line-height:1.3;color:var(--ink);word-break:keep-all"></div>
        <div class="abs send" style="right:54px;bottom:62px;width:84px;height:84px;border-radius:50%;background:var(--muted)"></div>`, s.from, s.to);
      qa(c.querySelector(".nm"), s.name);
      const typed = qa(c.querySelector(".typed"), "입력 중 글자"), send = c.querySelector(".send"), sent = qa(c.querySelector(".sent"), "보낸 말풍선");
      const caret = `<span style="display:inline-block;width:5px;height:${T.type.cardBody - 4}px;background:${C.brand};vertical-align:-8px;margin-left:5px"></span>`;
      const show = (text, n) => { typed.innerHTML = esc(text.slice(0, Math.round(n))) + caret; };
      tl.call(() => { typed.innerHTML = caret; }, null, s.from + 0.3);
      for (const m of s.messages) {
        const p = { n: 0 };
        tl.fromTo(p, { n: 0 }, { n: m.text.length, duration: Math.max(0.3, m.atEnd - m.at), ease: "none", onUpdate: () => show(m.text, p.n) }, m.at);
        if (m.delAt) { const q = { n: m.text.length }; tl.fromTo(q, { n: m.text.length }, { n: 0, duration: 0.42, ease: "power2.in", onUpdate: () => show(m.text, q.n) }, m.delAt); }
        if (m.sendAt) {
          tl.to(send, { background: C.brand, duration: 0.15 }, m.sendAt - 0.25).set(typed, { innerHTML: "" }, m.sendAt).set(sent, { innerHTML: esc(m.text) }, m.sendAt)
            .fromTo(sent, { opacity: 0, y: 260, scale: 0.6, transformOrigin: "100% 100%" }, { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: "back.out(1.6)" }, m.sendAt);
        }
      }
      if (s.pulseAt) tl.to(c, { scale: 1.03, duration: 0.25, yoyo: true, repeat: 1, ease: "power2.inOut" }, s.pulseAt);
    },
    // B/D: time passes — a clock spins fast over a clocks photo
    clock(s) {
      backdrop(s.photo, s.from - 0.1, s.to, true);
      const box = mk("div", "layer", vis, `<svg viewBox="0 0 1080 1920" width="1080" height="1920" style="position:absolute;inset:0">
        <g transform="translate(540 710)"><g id="clk" opacity="0"><circle r="240" fill="#fff" stroke="${C.ink}" stroke-width="12"/>
          ${Array.from({ length: 12 }, (_, i) => `<rect x="-5" y="-222" width="10" height="${i % 3 ? 22 : 40}" rx="5" fill="${C.ink}" transform="rotate(${i * 30})"/>`).join("")}
          <rect id="hh" x="-9" y="-120" width="18" height="140" rx="9" fill="${C.ink}"/><rect id="mh" x="-6" y="-190" width="12" height="210" rx="6" fill="${C.brand}"/><circle r="16" fill="${C.ink}"/></g></g>
        <text id="clkT" x="540" y="1050" text-anchor="middle" font-size="${T.type.big}" font-weight="900" fill="#fff" stroke="${C.ink}" stroke-width="12" paint-order="stroke" opacity="0">${esc(s.label || "")}</text></svg>`);
      const S = id => box.querySelector(id); qa(S("#clkT"), s.label || "시계");
      const spin = s.spinAt ?? s.from + 0.35, spinFor = Math.max(0.8, s.to - 0.25 - spin);
      tl.fromTo(S("#clk"), { opacity: 0, scale: 0.4, transformOrigin: "50% 50%" }, { opacity: 1, scale: 1, duration: 0.5, ease: "back.out(1.7)" }, s.from)
        .fromTo(S("#mh"), { rotation: 0, transformOrigin: "50% 90.5%" }, { rotation: 1080, duration: spinFor, ease: "power2.inOut" }, spin)
        .fromTo(S("#hh"), { rotation: 30, transformOrigin: "50% 85.7%" }, { rotation: 120, duration: spinFor, ease: "power2.inOut" }, spin);
      if (s.label) tl.fromTo(S("#clkT"), { opacity: 0, y: 40, scale: 0.6, transformOrigin: "50% 50%" }, { opacity: 1, y: 0, scale: 1, duration: 0.4, ease: "back.out(2)" }, s.labelAt);
      tl.to(S("#clk"), { scale: 6, opacity: 0, duration: 0.55, ease: M.out }, s.to - 0.1).to(S("#clkT"), { opacity: 0, duration: 0.2 }, s.to - 0.1);
    },
    // C: a spotlight closes on one point of the photo
    spotlight(s) {
      backdrop(s.photo, s.from - 0.15, s.to, false);
      const spot = mk("div", "layer", bg, null, { opacity: 0 }); const sp = { r: 900, x: 50, y: 42 };
      const paint = () => { spot.style.background = `radial-gradient(circle at ${sp.x}% ${sp.y}%, rgba(0,0,0,0) ${sp.r * k}px, rgba(6,8,22,.62) ${(sp.r + 40) * k}px)`; }; paint();
      tl.set(spot, { opacity: 1 }, s.from).to(sp, { r: s.r ?? 230, x: s.x ?? 46, y: s.y ?? 40, duration: 0.6, ease: M.move, onUpdate: paint }, s.focusAt ?? s.from + 0.8).to(spot, { opacity: 0, duration: 0.25 }, s.to - 0.1);
    },
    // C: a fast push into the photo with speed streaks
    push(s) {
      const ph = backdrop(s.photo, s.from - 0.1, s.to, false);
      const at = s.pushAt ?? s.from + 0.6;
      tl.fromTo(ph, { scale: 1 }, { scale: 1.35, duration: 0.5, ease: "expo.in" }, at - 0.25).to(ph, { scale: 1.4, duration: 1, ease: "none" }, at + 0.25);
      const streaks = Array.from({ length: 9 }, (_, i) => mk("div", "abs", vis, null, { left: "-400px", top: `${520 + i * 60}px`, width: `${260 + (i % 3) * 140}px`, height: "7px", background: "rgba(255,255,255,.75)", borderRadius: "4px", opacity: 0 }));
      tl.fromTo(streaks, { opacity: 0, x: 1500 }, { opacity: 1, x: -300, duration: 0.45, ease: "power2.out", stagger: 0.025 }, at - 0.05).to(streaks, { opacity: 0, duration: 0.2 }, at + 0.45);
    },
    // C: a slow push with a darkening edge
    vignette(s) {
      const ph = backdrop(s.photo, s.from - 0.1, s.to, false);
      const vig = mk("div", "layer", bg, null, { background: "radial-gradient(circle at 50% 45%, rgba(0,0,0,0) 35%, rgba(6,8,22,.7) 100%)", opacity: 0 });
      tl.fromTo(ph, { scale: 1.05 }, { scale: 1.22, duration: s.to - s.from + 0.1, ease: "power1.inOut" }, s.from - 0.1).to(vig, { opacity: 1, duration: 0.6 }, s.darkAt ?? s.from + 1).to(vig, { opacity: 0, duration: 0.25 }, s.to - 0.1);
    },
    // C: two photos split top and bottom (a recap of what was seen). The top photo fills the frame from the scene's start (no empty
    // frame while waiting for its cue) and folds into the top half as the bottom photo comes in. Both move together with the same
    // ease, so the top photo's lower edge and the bottom photo's upper edge stay joined (no white strip between them).
    split(s) {
      const half = (img, topPx, h0) => { const h = mk("div", "abs", bg, null, { left: 0, top: `${topPx}px`, width: `${F.w}px`, height: `${h0}px`, overflow: "hidden", opacity: 0 }); const ph = mk("div", "photo", h, null, { backgroundImage: photoUrl(img) }); return [h, ph]; };
      const [t1, p1] = half(s.top.photo, 0, F.h), [t2, p2] = half(s.bottom.photo, F.h / 2, F.h / 2);
      const line = mk("div", "abs", bg, null, { left: 0, top: `${F.h / 2 - 6}px`, width: `${F.w}px`, height: "12px", background: "#fff", transformOrigin: "0 50%", transform: "scaleX(0)" });
      tl.fromTo(t1, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: M.ease }, s.from).fromTo(p1, { scale: 1.15 }, { scale: 1, duration: s.to - s.from, ease: "none" }, s.from)
        .to(t1, { height: F.h / 2, duration: 0.45, ease: M.ease }, s.bottom.at - 0.1)
        .to(line, { scaleX: 1, duration: 0.35, ease: M.ease }, s.bottom.at - 0.1)
        .fromTo(t2, { opacity: 1, yPercent: 100 }, { yPercent: 0, duration: 0.45, ease: M.ease }, s.bottom.at - 0.1).fromTo(p2, { scale: 1.15 }, { scale: 1, duration: s.to - s.bottom.at, ease: "none" }, s.bottom.at);
    },

    // D: a checklist card — each item pops in as it is said; an optional pick lights one item and dims the rest
    list(s) {
      backdrop(s.photo, s.from - 0.1, s.to, true);
      const n = s.items.length, head = s.title ? 150 : 40, room = G.bottom - G.top - head - 40, row = Math.min(150, room / n), top0 = head + (room - row * n) / 2;
      const c = card(`${s.title ? `<div class="abs hd" style="left:56px;top:46px;font-weight:900;font-size:${T.type.cardHead + 6}px">${esc(s.title)}</div>` : ""}`, s.from, s.to);
      if (s.title) qa(c.querySelector(".hd"), s.title);
      const rows = s.items.map((it, i) => {
        const r = mk("div", "abs", c, null, { left: "36px", right: "36px", top: `${top0 + i * row}px`, height: `${row - 16}px`, borderRadius: "24px" });
        const dot = mk("div", "abs", r, `<svg viewBox="0 0 64 64" width="72" height="72"><circle cx="32" cy="32" r="32" fill="${C.brand}"/><path d="M18 33 L28 43 L46 23" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`, { left: "24px", top: `${(row - 16 - 72) / 2}px`, width: "72px", height: "72px" });
        const tx = qa(mk("div", "abs", r, esc(it.text), { left: "124px", top: "50%", transform: "translateY(-50%)", fontWeight: 800, fontSize: `${T.type.cardBody + 4}px`, whiteSpace: "nowrap" }), it.text);
        const at = it.at ?? s.from + 0.4 + i * 0.5;
        tl.fromTo(dot, { scale: 0, transformOrigin: "50% 50%" }, { scale: 1, duration: 0.4, ease: M.pop }, at - 0.06)
          .fromTo(tx, { opacity: 0, x: 40 }, { opacity: 1, x: 0, duration: 0.4, ease: M.ease }, at);
        return r;
      });
      if (Number.isInteger(s.pick) && rows[s.pick]) {
        const at = s.pickAt ?? s.to - 1;
        tl.to(rows[s.pick], { background: C.soft, scale: 1.03, duration: 0.35, ease: M.enter }, at)
          .to(rows.filter((_, i) => i !== s.pick), { opacity: 0.35, duration: 0.3 }, at);
      }
    },
    // B: two sides — each turns over as it is said; an optional pick (0 left, 1 right) fills the chosen side and dims the other
    compare(s) {
      backdrop(s.photo, s.from - 0.1, s.to, true);
      const c = card("", s.from, s.to);
      const w = (G.right - G.left - 136) / 2, h = G.bottom - G.top - 200;
      const side = (d, i) => {
        const p = mk("div", "abs", c, `<div class="abs lb" style="left:50%;top:40px;transform:translateX(-50%);background:${C.soft};color:${C.brand};font-weight:700;font-size:${T.type.label - 6}px;padding:10px 30px;border-radius:999px;white-space:nowrap">${esc(d.label)}</div>
          <div class="abs tx" style="left:24px;right:24px;top:50%;transform:translateY(-36%);text-align:center;font-weight:900;font-size:${T.type.cardBody + 4}px;line-height:1.2;word-break:keep-all;overflow-wrap:anywhere">${esc(d.text)}</div>`,
          { left: `${48 + i * (w + 40)}px`, top: "100px", width: `${w}px`, height: `${h}px`, borderRadius: "28px", border: `4px solid ${C.line}`, background: C.paper });
        qa(p.querySelector(".lb"), d.label); qa(p.querySelector(".tx"), d.text); p.dataset.box = "비교 칸";
        tl.fromTo(p, { opacity: 0, rotationY: i ? 80 : -80, transformPerspective: 1400 }, { opacity: 1, rotationY: 0, duration: 0.55, ease: M.enter }, d.at ?? s.from + 0.3 + i * 0.8);
        return p;
      };
      const ps = [side(s.a, 0), side(s.b, 1)];
      const mid = mk("div", "abs", c, s.arrow ? `<svg viewBox="0 0 60 60" width="60" height="60"><path d="M10 30 H46 M32 14 L48 30 L32 46" stroke="${C.ink}" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>` : "vs",
        { left: `${48 + w + 20 - 30}px`, top: `${100 + h / 2 - 30}px`, width: "60px", height: "60px", textAlign: "center", lineHeight: "60px", fontWeight: 900, fontSize: "40px", color: C.gray });
      tl.fromTo(mid, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.3, ease: M.pop }, (s.b.at ?? s.from + 1.1) - 0.15);
      if (s.pick === 0 || s.pick === 1) {
        const at = s.pickAt ?? s.to - 1, win = ps[s.pick];
        tl.to(win, { background: C.brand, borderColor: C.brand, scale: 1.05, duration: 0.35, ease: M.enter }, at)
          .to(win.querySelector(".tx"), { color: "#fff", duration: 0.25 }, at).to(win.querySelector(".lb"), { background: "rgba(255,255,255,.18)", color: "#fff", duration: 0.25 }, at)
          .to(ps[1 - s.pick], { opacity: 0.35, scale: 0.96, duration: 0.3 }, at);
      }
    },
    // the last screen of an ad: what to look for and what to do, with a button that keeps pulsing
    endcard(s) {
      backdrop(s.photo, s.from - 0.1, s.to + 0.5, false);
      const c = mk("div", "card", vis, `<div class="abs nm" style="left:0;right:0;top:70px;text-align:center;font-weight:900;font-size:${T.type.title - 20}px;letter-spacing:-0.02em">${esc(s.name)}</div>
        ${s.line ? `<div class="abs ln" style="left:40px;right:40px;top:186px;text-align:center;font-weight:600;font-size:${T.type.label}px;color:var(--gray);word-break:keep-all">${esc(s.line)}</div>` : ""}
        <div class="abs bt" style="left:50%;bottom:64px;transform:translateX(-50%);background:var(--brand);color:#fff;font-weight:800;font-size:${T.type.cardBody}px;padding:24px 64px;border-radius:999px;white-space:nowrap;box-shadow:0 16px 36px rgba(20,30,140,.35)">${esc(s.button)}</div>`,
        { left: `${G.left}px`, top: `${G.top + 60}px`, width: `${G.right - G.left}px`, height: "500px", opacity: 0 });
      qa(c.querySelector(".nm"), s.name); qa(c.querySelector(".bt"), s.button); if (s.line) qa(c.querySelector(".ln"), s.line); c.dataset.box = "행동 카드";
      const bt = c.querySelector(".bt"), at = s.buttonAt ?? s.from + 0.7;
      tl.fromTo(c, { opacity: 0, y: 160, scale: 0.9 }, { opacity: 1, y: 0, scale: 1, duration: 0.6, ease: "back.out(1.5)" }, s.from)
        .fromTo(bt, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 0.45, ease: M.pop }, at)
        .to(bt, { scale: 1.07, duration: 0.45, yoyo: true, repeat: Math.max(1, Math.floor((s.to - at - 0.5) / 0.45)), ease: "sine.inOut" }, at + 0.5);
    },

    // ── F1 letterbox (Korean letterbox illustration): one image per sentence in the square band, Ken Burns, cut / dissolve / blur / black beat ──
    panel(s) {
      const n = story.scenes.filter(x => x.type === "panel").indexOf(s), zIn = (s.zoom ?? (n % 4 === 3 ? "out" : "in")) === "in", z = L.kenBurns ?? 1.06;
      const ph = mk("div", "photo", band, null, { backgroundImage: photoUrl(s.photo), opacity: 0, transformOrigin: s.origin ?? "50% 40%", filter: L.grades?.[story.grade ?? L.grade] ?? "none" });
      const a = s.from, b = s.to, enter = s.enter ?? "cut";
      // pan (toon): a wide drawing slides under the square band, one side to the other (the reference's two-person cuts)
      if (s.pan) tl.fromTo(ph, { backgroundPosition: s.pan === "left" ? "100% 50%" : "0% 50%" }, { backgroundPosition: s.pan === "left" ? "0% 50%" : "100% 50%", duration: b - a, ease: "sine.inOut" }, a);
      else tl.fromTo(ph, { scale: zIn ? 1 : z }, { scale: zIn ? z : 1, duration: b - a + 0.4, ease: "none" }, a);
      if (enter === "dissolve") tl.fromTo(ph, { opacity: 0 }, { opacity: 1, duration: L.dissolve ?? 0.3, ease: "none" }, a);
      else tl.set(ph, { opacity: 1 }, a);
      const f = L.grades?.[story.grade ?? L.grade] ?? "";
      if (enter === "blur") tl.fromTo(ph, { filter: `${f} blur(40px)` }, { filter: `${f} blur(0px)`, duration: L.blurReveal ?? 1.2, ease: "power2.out" }, a);
      // stays under the next image while it dissolves in; the last toon cut stays for the ending (CEO 12-09 「끝 카드가 뜬금없다」)
      const after = story.scenes[story.scenes.indexOf(s) + 1];
      if (!(after?.type === "more" && (look === "toon" || after.kind === "ad"))) tl.set(ph, { opacity: 0 }, b + (L.dissolve ?? 0.3) + 0.05);
    },
    // F1 end card (6/10 references): full screen, a short quote with the name highlighted at the top, the cover in the middle,
    // 「방금 내용은 <이름>의 내용입니다」 under it; the title bar is hidden (letterbox chrome)
    source(s) {
      const w = mk("div", "layer", vis, null, { background: "#000", opacity: 0, zIndex: 70 });
      tl.set(w, { opacity: 1 }, s.from).set(w, { opacity: 0 }, s.to + 0.05);
      if (s.quote) qa(mk("div", "abs", w, accentHtmlTop(s.quote, s.name, L.accent), { left: "110px", right: "110px", top: "250px", textAlign: "center", color: "#fff", fontFamily: "serif", fontWeight: 600, fontSize: "50px", lineHeight: 1.45, wordBreak: "keep-all" }), s.quote);
      if (s.photo) mk("div", "abs", w, null, { left: "290px", top: "480px", width: "500px", height: "700px", backgroundImage: photoUrl(s.photo), backgroundSize: "cover", backgroundPosition: "center", boxShadow: "0 30px 80px rgba(0,0,0,.6)", borderRadius: "6px" });
      const foot = qa(mk("div", "abs", w, `방금 내용은<br><span style="color:${L.accent}">${esc(s.name)}</span>의 내용입니다`, { left: "90px", right: "90px", top: "1250px", textAlign: "center", color: "#fff", fontWeight: 800, fontSize: "56px", lineHeight: 1.35, wordBreak: "keep-all" }), s.name);
      tl.fromTo(w.children, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "none" }, s.from);
      return foot;
    },
    // ── the ending every format shares (직원 QA 12-09 공통 「마지막 CTA에 해당 롱폼으로 유입할 수 있는 장치만 엔딩 장면에」): a Short shows its linked
    // long video bottom-left, so the card says the rest is there, shows a button like that link and an arrow that keeps pointing down at it ──
    // kind "video" (the Short's linked long video, bottom-left) or "comment" (the comment button on the right rail) — CEO 12-09 「CTA는
    // 무조건 영상 보기가 아니라 영상 스타일에 맞게 댓글 유도나 영상 유도 선택」; line: the storyboard's own second line (comment: what to write)
    more(s) {
      const comment = s.kind === "comment", E = { ...(T.more ?? {}), ...(comment ? T.more?.comment : {}) }, accent = E.accent ?? "#FFD43B";
      const lines = s.lines ?? (s.line ? [E.lines?.[0] ?? "", s.line].filter(Boolean) : E.lines ?? ["이 이야기의 전체는", "긴 영상에 있어요"]), label = s.button ?? E.button ?? "전체 영상 보기";
      const pill = { height: "108px", lineHeight: "108px", padding: "0 50px 0 42px", borderRadius: "54px", background: E.button_bg ?? "#fff", color: "#111", fontWeight: 900, fontSize: "56px", whiteSpace: "nowrap", boxShadow: "0 12px 40px rgba(0,0,0,.45)" };
      const arrow = `<svg viewBox="0 0 120 130" width="120" height="130" style="${comment ? "transform:rotate(-90deg)" : ""}"><path d="M60 8 V104 M18 66 L60 112 L102 66" stroke="${accent}" stroke-width="22" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      const icon = comment ? `<svg viewBox="0 0 48 44" width="52" height="48" style="margin-right:20px;vertical-align:-10px"><path d="M6 4h36a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H22l-10 9v-9H6a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z" fill="#111"/></svg>`
        : `<span style="display:inline-block;width:0;height:0;border-left:32px solid #111;border-top:20px solid transparent;border-bottom:20px solid transparent;margin-right:22px;vertical-align:-3px"></span>`;
      const ad = s.kind === "ad";   // an ad in a format frame (lib/ad-web-short.mjs): the product, the reason and the button, no arrow
      if (look === "toon" || (ad && band)) {   // ends in its own frame: the title stays, the last cut dims, the closing lines come as boxed captions
        const w = mk("div", "abs", band, null, { inset: 0, background: "rgba(0,0,0,.6)", opacity: 0, zIndex: 5, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "22px" });
        const ls = lines.map((l, i) => qa(mk("div", null, w, esc(l), { background: L.caption.bg ?? "rgba(0,0,0,.92)", borderRadius: `${L.caption.radius ?? 6}px`, padding: "8px 34px 12px", fontWeight: 900, lineHeight: 1.25,
          ...(ad ? { fontSize: i ? "48px" : "76px", maxWidth: "940px", textAlign: "center", wordBreak: "keep-all" } : { fontSize: "80px", whiteSpace: "nowrap" }), color: i && i === lines.length - 1 ? L.accent : "#fff" }), l));
        const row = mk("div", null, w, null, { display: "flex", flexDirection: comment ? "row" : "column", alignItems: "center", gap: comment ? "26px" : "14px", marginTop: "46px" });
        const btn = qa(mk("div", null, row, `${ad ? "" : icon}${esc(label)}`, ad ? { ...pill, padding: "0 56px" } : pill), label), ar = ad ? btn : mk("div", null, row, arrow, { height: "130px" });
        const d = comment ? "x" : "y";
        tl.to(w, { opacity: 1, duration: 0.3, ease: "none" }, s.from)
          .fromTo(ls, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.25, ease: "power2.out", stagger: 0.12 }, s.from + 0.1)
          .fromTo([btn, ar], { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.25, ease: "back.out(2.2)" }, s.from + 0.45)
          .fromTo(ar, ad ? { scale: 1 } : { [d]: -12 }, ad ? { scale: 1.07, duration: 0.45, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, Math.floor((s.to - s.from - 1.2) / 0.45)), immediateRender: false }
            : { [d]: 12, duration: 0.4, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, Math.floor((s.to - s.from) / 0.4)), immediateRender: false }, s.from + 0.7);
        return;
      }
      if (look === "vlog") {   // ends on its last cut (대표 12-09 「끝 카드가 뜬금없다」): the cut dims a little, the lines come as its own boxed captions, the button under them
        const dim = mk("div", "layer", bg, null, { background: "rgba(0,0,0,.4)", opacity: 0 });
        const w = mk("div", "layer", vis, null, { opacity: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "20px" });
        const ls = lines.map((l, i) => qa(mk("div", null, w, esc(l), { background: L.caption.bg, color: L.caption.color, borderRadius: `${L.caption.radius}px`, padding: "10px 34px 14px", fontWeight: i ? 700 : 900, fontSize: i ? "50px" : "74px", lineHeight: 1.25, maxWidth: "900px", textAlign: "center", wordBreak: "keep-all" }), l));
        const btn = qa(mk("div", null, w, `${ad ? "" : icon}${esc(label)}`, { ...pill, padding: "0 56px", marginTop: "44px", ...(ad ? { background: L.accent, color: "#fff" } : {}) }), label);
        tl.set(subs, { opacity: 0 }, s.from).to(dim, { opacity: 1, duration: 0.3, ease: "none" }, s.from).set(w, { opacity: 1 }, s.from)
          .fromTo(ls, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.25, ease: "power2.out", stagger: 0.12 }, s.from + 0.1)
          .fromTo(btn, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.25, ease: "back.out(2.2)" }, s.from + 0.45)
          .fromTo(btn, { scale: 1 }, { scale: 1.06, duration: 0.45, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, Math.floor((s.to - s.from - 1.2) / 0.45)), immediateRender: false }, s.from + 0.9);
        return;
      }
      const [w0, w] = sheetOf(vis, { background: E.bg ?? "radial-gradient(circle at 50% 42%, #1B2B55 0%, #0A0F22 75%)", zIndex: 70 });
      tl.set(w0, { opacity: 1 }, s.from).set(w0, { opacity: 0 }, s.to + 0.05);
      if (ad) {   // an ad in a format without a frame (대표 12-09): the same closing card — the product, the one line, the button; no character, no arrow (the same size in every frame)
        const col = mk("div", "abs", w, null, { left: "70px", right: "70px", top: `${(vertical ? 850 : BY + BH / 2) - 550}px`, height: "1100px", transform: `scale(${1 / k})`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "34px", textAlign: "center", wordBreak: "keep-all" });
        const ls = lines.map((l, i) => qa(mk("div", null, col, esc(l), i ? { fontWeight: 800, fontSize: "56px", lineHeight: 1.3, color: accent } : { fontWeight: 900, fontSize: `${E.size ?? 92}px`, lineHeight: 1.24, letterSpacing: "-0.02em", color: "#fff" }), l));
        const btn = qa(mk("div", null, col, esc(label), { ...pill, padding: "0 60px", marginTop: "50px" }), label);
        tl.set(subs, { opacity: 0 }, s.from)   // a caption still standing (kinetic's last phrase) leaves with the video
          .fromTo(ls, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.25, ease: "power2.out", stagger: 0.12 }, s.from)
          .fromTo(btn, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.25, ease: "back.out(2.2)" }, s.from + 0.45)
          .fromTo(btn, { scale: 1 }, { scale: 1.07, duration: 0.45, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, Math.floor((s.to - s.from - 1.2) / 0.45)), immediateRender: false }, s.from + 0.9);
        return;
      }
      const t = qa(mk("div", "abs", w, lines.map((l, i) => `<div style="color:${i === lines.length - 1 ? accent : "#fff"}">${esc(l)}</div>`).join(""),
        { left: "70px", right: "70px", top: "420px", textAlign: "center", fontWeight: 900, fontSize: `${E.size ?? 92}px`, lineHeight: 1.24, letterSpacing: "-0.02em", wordBreak: "keep-all" }), lines.join(" "));
      mk("div", "abs", w, null, { left: "400px", top: "1196px", width: "280px", height: "30px", borderRadius: "50%", background: "rgba(0,0,0,.4)" });
      const buddy = chr("happy", w, { left: "375px", top: "760px", width: "330px", height: "452px", transformOrigin: "50% 100%" });
      const btn = qa(mk("div", "abs", w, `${icon}${esc(label)}`, { ...(comment ? { right: "250px" } : { left: "70px" }), top: "1300px", ...pill, transformOrigin: comment ? "100% 50%" : "0% 50%" }), label);
      // the arrow keeps pointing at where the app puts it: down at the long video's link, or right at the comment button
      const ar = mk("div", "abs", w, arrow, comment ? { left: "860px", top: "1289px" } : { left: "150px", top: "1436px" });
      const n = Math.max(1, Math.floor((s.to - s.from) / 0.4)), d = comment ? "x" : "y";
      tl.fromTo(t, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.25, ease: "power2.out" }, s.from)
        .fromTo(buddy, { y: 0 }, { y: -30, duration: 0.2, ease: "power2.out", yoyo: true, repeat: 1 }, s.from + 0.15)
        .fromTo(btn, { scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.25, ease: "back.out(2.2)" }, s.from + 0.3)
        .fromTo(btn, { opacity: 1 }, { opacity: 0.45, duration: 0.4, ease: "sine.inOut", yoyo: true, repeat: 2 * Math.max(1, Math.floor((s.to - s.from - 0.8) / 0.8)) - 1, immediateRender: false }, s.from + 0.7)
        .fromTo(ar, { [d]: -14 }, { [d]: 14, duration: 0.4, ease: "sine.inOut", yoyo: true, repeat: n }, s.from + 0.3);
    },
    // F2 variant B end card: a hard cut to the ground with one action line in the middle for 2 s (small 0.3 s scale-in; CEO 12-09: a CTA
    // that fits the video instead of the brand name), a short bar in the pill colour under it
    outro(s) {
      const gr = L.grounds?.[s.ground ?? "light"] ?? { bg: "#000", ink: "#fff" };
      const w = mk("div", "layer", vis, null, { background: gr.bg, opacity: 0, zIndex: 70 });
      tl.set(w, { opacity: 1 }, s.from).set(w, { opacity: 0 }, s.to + 0.05);
      const m = qa(mk("div", "abs", w, esc(s.name), { left: "90px", right: "90px", top: "760px", height: "300px", display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", color: gr.ink, fontWeight: 900, fontSize: "92px", lineHeight: 1.22, letterSpacing: "-0.01em", wordBreak: "keep-all", textWrap: "balance" }), s.name);
      const bar = mk("div", "abs", w, null, { left: "440px", width: "200px", top: "1100px", height: "12px", borderRadius: "6px", background: L.pill ?? gr.ink });
      tl.fromTo(m, { scale: 0.85, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: "power2.out" }, s.from).fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: 0.3, ease: "power2.out" }, s.from + 0.15);
    },
    // ── 광고 포맷 10 (대표 2026-12-10, 완료본 「단점 → 강점 → 천직」: 4:5 · 3.5초 반복 · 무음): one still table — a two-line title with one
    // marked word, three header pills, a row a line (마이니 face + the grey word → the light cell → the solid cell) and a button whose
    // words blink.
    table(s) {
      const X = [[52, 378], [460, 246], [738, 290]], n = s.rows.length, { w, Y, A, word, line, hands } = oneSheet(s);
      const cell = (i, y, h, css) => mk("div", "abs", w, null, { left: `${X[i][0]}px`, top: `${y}px`, width: `${X[i][1]}px`, height: `${h}px`, display: "flex", alignItems: "center", justifyContent: "center", ...css });
      const heads = [[L.headBg, L.headInk], [L.mark, A], [A, "#fff"]];
      s.heads.forEach((h, i) => word(cell(i, Y + 277, 70, { borderRadius: "35px", background: heads[i][0] }), h, 30, X[i][1] - 48, { color: heads[i][1], fontWeight: 700 }));
      // six rows fill 370–1098 as the finished ad does (pitch 124); fewer rows grow to 150 and sit in the middle of the same zone
      const pitch = Math.min(150, 744 / n), h = pitch - 16, y0 = Y + 370 + (744 - pitch * n) / 2, d = Math.min(92, h - 24);
      const arrow = (x, y) => mk("div", "abs", w, `<svg width="28" height="22" viewBox="0 0 28 22"><path d="M2 11h23M16 3l9 8-9 8" fill="none" stroke="${A}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`, { left: `${x - 14}px`, top: `${y - 11}px` });
      s.rows.forEach((r, i) => {
        const y = y0 + pitch * i, left = cell(0, y, h, { background: "#fff", borderRadius: "24px", justifyContent: "flex-start" });
        // the face: 마이니's head fills a round window, a little larger than it so the eyes and mouth read at this size (the picture is 380 × 520, the head its upper 300)
        const face = mk("div", "", left, null, { position: "relative", flex: "none", width: `${d}px`, height: `${d}px`, margin: `0 ${d * 0.18}px 0 ${d * 0.13}px`, borderRadius: "50%", background: L.faceBg, overflow: "hidden" });
        chr(r.face ?? "smile", face, { left: `${-d * 0.125}px`, top: `${-d * 0.12}px`, width: `${d * 1.25}px` });
        word(left, r.left, L.itemSize, X[0][1] - d * 1.31 - 18, { color: L.leftInk, fontWeight: 500 });
        word(cell(1, y, h, { background: L.cell, borderRadius: "24px" }), r.mid, L.itemSize, X[1][1] - 28, { color: A, fontWeight: 700 });
        word(cell(2, y, h, { background: A, borderRadius: "22px" }), r.right, L.itemSize + 1, X[2][1] - 32, { color: "#fff", fontWeight: 700 });
        arrow(445, y + h / 2); arrow(722, y + h / 2);
      });
      // the button's words dim and come back while the hands nod (the finished ad: one blink a 0.9 s), ending as they began so the short loops
      const beat = { duration: L.blink, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, 2 * Math.floor((s.to - s.from) / (2 * L.blink)) - 1) };
      tl.to(line, { opacity: 0.15, ...beat }, s.from);
      if (hands.length) tl.to(hands, { y: 8, ...beat }, s.from);
    },
    // ── 광고 포맷 11 (대표 2026-12-11, 완료본 「평생직업」: 4:5 · 6초 반복 · 무음): three circles that overlap — a name in each, a handwritten
    // word where two meet (what is missing without the third) and the answer where all three meet, which alone goes on and off (0.6 s
    // each, a hard cut as in the finished ad). Nothing else moves; the button stays lit.
    venn(s) {
      const { w, Y, A, word } = oneSheet(s, [144, 1170, 792, 106]), C = [[540, 559], [379, 838], [701, 838]], R = 290;
      const ring = (i, attrs) => `<circle cx="${C[i][0]}" cy="${C[i][1]}" r="${R}" ${attrs}/>`, all = (attrs) => [0, 1, 2].map(i => ring(i, attrs)).join("");
      mk("div", "abs", w, `<svg width="1080" height="1350" viewBox="0 0 1080 1350"><defs>${[0, 1, 2].map(i => `<clipPath id="venn${i}">${ring(i, "")}</clipPath>`).join("")}<clipPath id="vennAll">${all("")}</clipPath>
        <pattern id="vennDots" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="3.5" cy="3.5" r="1.1" fill="${L.line}" opacity="${L.dots}"/></pattern></defs>
        ${[0, 1, 2].map(i => ring(i, `fill="${L.fills[i]}"`)).join("")}
        <g clip-path="url(#venn0)">${ring(1, `fill="${L.mixes[0]}"`)}${ring(2, `fill="${L.mixes[1]}"`)}</g><g clip-path="url(#venn1)">${ring(2, `fill="${L.mixes[2]}"`)}</g>
        <rect width="1080" height="1350" fill="url(#vennDots)" clip-path="url(#vennAll)"/>
        <g clip-path="url(#venn0)"><g clip-path="url(#venn1)">${ring(2, `fill="${A}"`)}</g></g>${all(`fill="none" stroke="${L.line}" stroke-width="5"`)}</svg>`, { left: 0, top: `${Y}px` });
      const put = (text, x, y, size, room, css) => word(mk("div", "abs", w, null, { left: `${x - room / 2}px`, top: `${Y + y - 45}px`, width: `${room}px`, height: "90px", display: "flex", alignItems: "center", justifyContent: "center" }), text, size, room, css);
      [[540, 394, 330], [259, 904, 280], [819, 904, 280]].forEach(([x, y, room], i) => put(s.circles[i], x, y, L.label.size, room, { color: L.ink, fontWeight: 600 }));
      [[370, 637, -9], [714, 645, 9], [544, 947, 6]].forEach(([x, y, turn], i) => put(s.overlaps[i], x, y, L.hand.size, 150, { color: L.ink, fontFamily: "H, P, sans-serif", fontWeight: 400, letterSpacing: "-0.2em", display: "inline-block", transform: `rotate(${turn}deg)` }));
      const answer = put(s.center, 540, 738, L.answer.size, 215, { color: "#fff", fontWeight: 900 });
      for (let k = 1; k * L.flash < s.to - s.from - 1e-6; k++) tl.set(answer, { opacity: k % 2 ? 0 : 1 }, s.from + k * L.flash);
    },
    // ── 광고 포맷 12 (대표 2026-12-12, 완료본 「나와 안 맞는 일을 하고 있다는 신호 10」: 9:16 · 10초 반복 · 무음): a list typed over a scene the way
    // the app's own text tool does it — a white band for the title, a black band a numbered line, digits in the serif — and a flat blue
    // button. The words never move; the photo drifts in and back so the loop has no jump (the finished ad lies on hand-held footage).
    // Fewer than ten lines keep the block in the middle of the same zone.
    checklist(s) {
      const ph = mk("div", "photo", bg, null, { backgroundImage: photoUrl(s.photo), opacity: 0, filter: L.photoFilter });
      tl.set(ph, { opacity: 1 }, s.from).set(ph, { opacity: 0 }, s.to).fromTo(ph, { scale: 1 }, { scale: L.push, duration: (s.to - s.from) / 2, ease: "sine.inOut", yoyo: true, repeat: 1 }, s.from);
      const w = mk("div", "layer", vis, null, { opacity: 0 }); tl.set(w, { opacity: 1 }, s.from).set(w, { opacity: 0 }, s.to);
      const n = s.items.length, y0 = (10 - n) * L.pitch / 2, fits = [], head = (story.title?.lines ?? []).map(l => l.map(p => p.text).join("")).join(" ");
      const digits = t => esc(t).replace(/\d+/g, d => `<span style="font-family:S,serif">${d}</span>`);
      // a band as wide as its words: [left, top, height, side padding, ground, ink, size, room for the words]
      const band = (text, [x, y, h, pad, ground, ink, size, room], mark, both) => {
        const b = mk("div", "abs", w, null, { left: `${x}px`, top: `${y0 + y}px`, height: `${h}px`, padding: `0 ${pad}px`, background: ground, color: ink, display: "flex", alignItems: "center", gap: "16px", whiteSpace: "nowrap", fontWeight: 500, letterSpacing: "-0.01em" });
        const hand = () => mark ? mk("span", "", b, mark, { fontSize: `${size * 0.92}px` }) : null;
        hand(); const e = qa(mk("span", "", b, digits(text), { fontSize: `${size}px` }), text); if (both) hand();
        fits.push([e, room - (mark ? (both ? 2 : 1) * (size + 16) : 0), size]); return b;
      };
      const title = band(head, [0, L.titleTop, 96, 36, L.paper, L.titleInk, L.titleSize, 888], L.titleMark);
      s.items.forEach((it, i) => band(`${i + 1}. ${it}`, [140, L.listTop + i * L.pitch, L.pitch - 16, 22, L.bar, L.ink, L.item.size, 836]));
      band(s.cta, [140, L.listTop + n * L.pitch + 20, 94, 30, L.accent, "#fff", L.ctaSize, 800], L.ctaMark, true);
      afterFonts.push(() => { fits.forEach(([e, room, size]) => { let fs = size; while (e.offsetWidth > room && fs > 18) e.style.fontSize = `${--fs}px`; }); title.style.left = `${(T.frame.w - title.offsetWidth) / 2}px`; });
    },
    // ── 광고 포맷 13 (대표 2026-12-17, 완료본 「이력서」 · 「강점 찾는 법」: 9:16 · 22~26초 · 읽어 주는 목소리): daily cuts a few seconds each, a
    // boxed caption a beat in the middle (the subtitles). The first cut shows the head copy instead of captions (tag: a small pill above
    // it). screen: our own screen as a rounded card over its own blur, the caption above it. A cut whose file is a clip (우리 이미지 takes
    // mp4 · mov; render.py finds them and hands each as story.clips[file]) plays from its start; a photo sways like a hand-held shot.
    daily(s) {
      const n = story.scenes.filter(x => x.type === "daily").indexOf(s), clip = story.clips?.[s.photo], moving = Boolean(clip), src = clip ?? `${story.photoBase || "photos/"}${s.photo}`;
      const media = (parent, css) => {
        if (!moving) return mk("div", "photo", parent, null, { backgroundImage: `url(${src})`, ...css });
        const v = mk("video", "abs", parent, null, { left: 0, top: 0, width: "100%", height: "100%", objectFit: "cover", ...css });
        v.muted = true; v.preload = "auto"; v.src = src; clips.push({ el: v, from: s.from, to: s.to }); return v;
      };
      const w = mk("div", "layer", bg, null, { opacity: 0, overflow: "hidden" });
      const ph = media(w, s.screen ? { filter: "blur(28px) brightness(.72)", transform: "scale(1.15)" } : { filter: L.photoFilter });
      const after = story.scenes[story.scenes.indexOf(s) + 1];
      tl.set(w, { opacity: 1 }, s.from); if (after?.type !== "more") tl.set(w, { opacity: 0 }, s.to);   // the last cut stays under the ending
      if (!moving && !s.screen) tl.fromTo(ph, { scale: L.push, x: n % 2 ? 18 : -18, y: 10 }, { scale: L.push + 0.03, x: n % 2 ? -18 : 18, y: -10, duration: s.to - s.from + 0.1, ease: "sine.inOut" }, s.from);
      if (s.screen) {
        // a feed frame (1:1 · 4:5) shows the band L.fit only: the card and its caption sit higher there, so the card keeps a margin under it
        // (운영 시험 2026-12-18: in 1:1 the card ran to 9 px from the frame's bottom)
        const SC = vertical ? L.screen : { ...L.screen, ...L.screen.feed };
        const [x, y, cw, ch] = SC.card, c = mk("div", "abs", vis, null, { left: `${x}px`, top: `${y}px`, width: `${cw}px`, height: `${ch}px`, borderRadius: `${L.screen.radius}px`, overflow: "hidden", opacity: 0, boxShadow: "0 24px 70px rgba(0,0,0,.45)", border: "3px solid rgba(255,255,255,.85)" });
        const inner = media(c, { backgroundPosition: "center top", objectPosition: "center top" });
        if (!moving) tl.fromTo(inner, { scale: 1 }, { scale: 1.04, duration: s.to - s.from, ease: "none" }, s.from);
        tl.set(c, { opacity: 1 }, s.from).fromTo(c, { y: 40, scale: 0.94 }, { y: 0, scale: 1, duration: 0.3, ease: "power2.out" }, s.from).set(c, { opacity: 0 }, s.to)
          .set(subs, { bottom: `${1920 - SC.captionBottom}px` }, s.from).set(subs, { bottom: `${1920 - L.caption.bottom}px` }, s.to);
      }
      if (n) return;
      const h = mk("div", "abs", vis, null, { left: "40px", right: "40px", top: `${L.hook.top}px`, display: "flex", flexDirection: "column", alignItems: "center", opacity: 0 });
      const parts = [], lines = story.title?.lines ?? [];
      if (s.tag) parts.push(qa(mk("div", null, h, esc(s.tag), { background: "#fff", color: "#111", border: "4px solid #111", borderRadius: "999px", padding: "10px 40px 14px", marginBottom: "26px", fontWeight: 700, fontSize: `${L.tag.size}px`, whiteSpace: "nowrap" }), s.tag));
      lines.forEach((l, j) => parts.push(j && j === lines.length - 1
        ? qa(mk("div", null, h, esc(l.map(p => p.text).join(" ")), { background: L.mark, color: "#111", padding: "6px 30px 10px", marginTop: "30px", fontWeight: 700, fontSize: `${L.hook.sub}px`, whiteSpace: "nowrap" }), l.map(p => p.text).join(" "), "title")
        : qa(mk("div", null, h, titlePieces(l, L.mark), { fontWeight: 900, fontSize: `${L.hook.size}px`, lineHeight: 1.14, color: "#fff", maxWidth: "1010px", textAlign: "center", wordBreak: "keep-all", textWrap: "balance", letterSpacing: "-0.02em",
          WebkitTextStroke: `${L.hook.stroke}px ${L.accent}`, paintOrder: "stroke fill", filter: "drop-shadow(0 6px 0 rgba(0,0,0,.3))" }), l.map(p => p.text).join(" "), "title")));
      tl.set(h, { opacity: 1 }, s.from).fromTo(parts, { scale: 0.7, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.3, ease: "back.out(2)", stagger: 0.08 }, s.from + 0.03).set(h, { opacity: 0 }, s.to);
    },
    // ── F2 list card: a title pill drops in, items slide in from the left at their sentences and stay (static = all from the first frame) ──
    sheet(s) {
      if (look === "listloop") return loopSheet(s);
      const gr = L.grounds[s.ground ?? "light"] ?? L.grounds.light, still = !!s.static;
      const [g0, g] = sheetOf(bgd, { background: gr.bg });
      tl.set(g0, { opacity: 1 }, s.from).set(g0, { opacity: 0 }, s.to);
      if (s.photo) {
        const ph = mk("div", "abs", g, null, { left: bleed.left, top: bleed.top, width: bleed.width, height: `${700 - BY}px`, backgroundImage: photoUrl(s.photo), backgroundSize: "cover", backgroundPosition: "center 35%" });
        mk("div", "abs", g, null, { left: bleed.left, top: "300px", width: bleed.width, height: "400px", background: `linear-gradient(180deg, rgba(0,0,0,0), ${gr.bg})` });
        tl.fromTo(ph, { scale: 1 }, { scale: 1.04, duration: s.to - s.from, ease: "none" }, s.from);
      }
      const wrap = mk("div", "layer", vis, null, { opacity: 0 }); tl.set(wrap, { opacity: 1 }, s.from).set(wrap, { opacity: 0 }, s.to);
      // 직원 QA 12-09 「n가지 나올 때 배경에 큰 카드가 있으면 더욱 깔끔 (3번 포맷처럼)」
      if (gr.card) mk("div", "abs", wrap, null, { left: "36px", top: "400px", width: "1008px", height: `${L.listBottom - 370}px`, background: gr.card, borderRadius: "44px", boxShadow: "0 20px 60px rgba(0,0,0,.16)" });
      const head = s.title ?? (story.title?.lines ?? []).map(l => l.map(p => p.text).join(" ")).join(" ");
      const pill = qa(mk("div", "abs", wrap, esc(head), { left: "71px", width: "934px", top: "228px", background: L.pill, borderRadius: "30px", color: "#fff", fontWeight: 900, fontSize: `${L.titleSize}px`, lineHeight: 1.18, padding: "14px 30px 18px", textAlign: "center", wordBreak: "keep-all" }), head);
      if (!still) tl.fromTo(pill, { y: -420, filter: "blur(6px)" }, { keyframes: [{ y: 127, filter: "blur(0px)", duration: 0.14 * L.drop }, { y: -97, duration: 0.33 * L.drop }, { y: 12, duration: 0.28 * L.drop }, { y: 0, duration: 0.25 * L.drop }], ease: "power1.inOut" }, s.from);
      // the list fills y listTop–listBottom (measured): the biggest size up to itemSize, then the gaps grow up to 1.2 em
      if (s.sub) {   // F2_06: a sub-heading 84 px Heavy at y 461, entering like the items
        const sh = qa(mk("div", "abs", wrap, esc(s.sub), { left: "106px", right: "56px", top: "461px", color: gr.ink, fontWeight: 900, fontSize: "84px", lineHeight: 1.1, wordBreak: "keep-all" }), s.sub);
        if (!still) tl.fromTo(sh, { x: BX - 1100, filter: "blur(8px)" }, { x: 0, filter: "blur(0px)", duration: L.slide, ease: "expo.out" }, s.subAt ?? s.from + 0.9);
      }
      // CEO 12-09 「잘 보이게」: the list fills its zone after the fonts — the biggest size (up to itemSize) whose rows all stay on one line
      // and fit, spare room → even gaps (0.35–0.9 em); the closing line (cta) pops in under the list when it is said (ctaAt),
      // or without a cue once the whole list is up: the last second (CEO 12-09 「오늘은 쉬세요 마지막에 나오도록」 — it stood there from the start).
      const top0 = s.sub ? 640 : L.listTop, bottom0 = L.listBottom - (s.cta ? 150 : 0), room = bottom0 - top0;
      const list = mk("div", "abs", wrap, null, { left: `${s.sub ? 96 : L.left}px`, width: `${1030 - (s.sub ? 96 : L.left)}px`, top: `${top0}px`, color: gr.ink, lineHeight: 1.22 });
      const rows = s.items.map((it, i) => {
        const mark = s.marker === "dash" ? "–" : `${i + 1}.`;
        const html = it.accent && it.text.includes(it.accent) ? esc(it.text).replace(esc(it.accent), `<span style="color:${gr.accent};font-weight:800">${esc(it.accent)}</span>`) : esc(it.text);
        const row = qa(mk("div", "", list, `<span style="position:absolute;left:0;font-weight:800">${mark}</span>${html}`, { position: "relative", paddingLeft: "1.15em", fontWeight: L.itemWeight ?? 600, wordBreak: "keep-all" }), it.text);
        if (!still) tl.fromTo(row, { x: BX - 1100, opacity: 1, filter: "blur(8px)" }, { x: 0, filter: "blur(0px)", duration: L.slide, ease: "expo.out" }, it.at ?? s.from + 0.6 + i * 0.6);
        return row;
      });
      const cta = s.cta ? qa(mk("div", "abs", wrap, `${esc(s.cta)}<span style="display:inline-block;margin-left:20px;width:1.2em;height:1.2em;line-height:1.14em;border-radius:50%;background:#fff;color:${L.pill};text-align:center;font-weight:900;vertical-align:-0.08em">→</span>`, { left: "50%", transform: "translateX(-50%)", top: `${bottom0 + 40}px`, background: L.pill, color: "#fff", fontWeight: 800, fontSize: `${L.ctaSize ?? 54}px`, padding: "14px 36px 16px", borderRadius: "40px", whiteSpace: "nowrap" }), s.cta) : null;
      if (cta && !still) tl.fromTo(cta, { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.25, ease: "back.out(2.4)" },
        s.ctaAt ?? Math.max((s.items.at(-1).at ?? s.from + 0.6 * s.items.length) + 0.6, s.to - 1));
      afterFonts.push(() => {
        let fs = s.sub ? L.itemSizeSub ?? L.itemSize : L.itemSize;
        const fit = gap => { list.style.fontSize = `${fs}px`; rows.forEach(r => { r.style.marginBottom = `${gap}px`; }); return list.offsetHeight; };
        const oneLine = () => rows.every(r => r.offsetHeight < fs * 1.22 * 1.5);
        while (fs > L.itemMin && (fit(fs * 0.35) > room || !oneLine())) fs -= 2;
        const gap = Math.min(fs * 0.9, Math.max(fs * 0.35, (room - fit(0)) / Math.max(1, rows.length - 1)));
        fit(gap); rows.at(-1).style.marginBottom = "0";
        const used = list.offsetHeight, y = top0 + Math.max(0, (room - used) / 2);
        list.style.top = `${y}px`;
        if (cta) cta.style.top = `${y + used + 56}px`;
      });
    },
    // ── F3 explainer: two panels run the same action; one quits, the other keeps going; a two-line moral at the end ──
    versus(s) {
      if (look === "parable") return parableScene(s);
      // three bands (CEO 12-09 「자막이랑 교훈 상자 안 겹치게」): the top person, a caption band for the word subtitles and the moral box, the
      // bottom person — nothing is drawn over the figures, the bars or the labels
      const D = L.dark, F = L.figure, [b0, b1] = VERSUS_BAND;
      const g = mk("div", "layer", bgd, `<div class="abs" style="left:${BX}px;top:${BY}px;width:${BW}px;height:${b0 - BY}px;background:${D.top}"></div>
        <div class="abs" style="left:${BX}px;top:${b0}px;width:${BW}px;height:${b1 - b0}px;background:${D.band ?? "#07090D"}"></div>
        <div class="abs" style="left:${BX}px;top:${b1}px;width:${BW}px;height:${BY + BH - b1}px;background:${D.bottom}"></div>
        ${[b0 - 2, b1 - 2].map(y => `<div class="abs" style="left:${BX}px;top:${y}px;width:${BW}px;height:4px;background:${D.divider}"></div>`).join("")}`, { opacity: 0 });
      tl.set(g, { opacity: 1 }, s.from).set(g, { opacity: 0 }, s.to);
      const wrap = mk("div", "layer", vis, null, { opacity: 0 }); tl.set(wrap, { opacity: 1 }, s.from).set(wrap, { opacity: 0 }, s.to);
      // 직원 QA 12-09: 우리 캐릭터(막대 사람 대신 마이인 기본 캐릭터 — 하는 동안 몰두, 멈추면 슬픔, 해내면 웃음), 움직임은 절반 아래로
      // (0.4초마다 몸을 꺾던 것 → 0.8초에 한 번 작게 들썩), 이름표는 자막과 다른 글씨(가는 글씨 · 테두리 알약)
      const panel = (d, y0, quits) => {   // y0: the label's top; the bar and the figure stand 550 px under it
        const lb = qa(mk("div", "abs", wrap, esc(d.label), { left: "50%", top: `${y0 + 6}px`, transform: "translateX(-50%)", whiteSpace: "nowrap", color: "#fff", fontWeight: 600, fontSize: "50px", letterSpacing: "0.02em", padding: "10px 42px 12px", borderRadius: "999px", border: "3px solid rgba(255,255,255,.7)", background: "rgba(255,255,255,.1)" }), d.label);
        const floor = y0 + 550, svg = mk("div", "layer", wrap, `<svg viewBox="0 0 1080 1920" width="1080" height="1920" style="position:absolute;inset:0">
          <line x1="140" y1="${floor}" x2="940" y2="${floor}" stroke="rgba(255,255,255,.25)" stroke-width="6" stroke-linecap="round"/>
          <ellipse cx="420" cy="${floor}" rx="118" ry="13" fill="rgba(0,0,0,.45)"/>
          <rect x="720" y="${floor - 430}" width="120" height="430" rx="14" fill="rgba(255,255,255,.08)" stroke="rgba(255,255,255,.55)" stroke-width="6"/>
          <rect class="fill" x="726" y="${floor - 424}" width="108" height="418" rx="10" fill="${D.divider}"/></svg>`);
        const fill = svg.querySelector(".fill"), H = F.char ?? 350, W = Math.round(H * 380 / 520);
        const fig = mk("div", "abs", wrap, null, { left: `${420 - W / 2}px`, top: `${floor - H + 12}px`, width: `${W}px`, height: `${H}px`, transformOrigin: "50% 100%" });
        const full = { left: 0, top: 0, width: "100%", height: "100%" }, work = chr("focus", fig, full), after = chr(quits ? "sad" : "happy", fig, { ...full, opacity: 0 });
        const stop = quits ? (d.quitAt ?? s.from + (s.to - s.from) * 0.4) : s.to - 2.4;
        tl.to(fig, { y: -12, duration: 0.4, ease: "sine.inOut", yoyo: true, repeat: Math.max(1, 2 * Math.floor((stop - s.from - 0.3) / 0.8) - 1) }, s.from + 0.2);
        tl.set(work, { opacity: 0 }, stop).set(after, { opacity: 1 }, stop);
        if (quits) tl.to(fig, { scaleY: 0.93, rotation: -4, duration: 0.3, ease: "power1.inOut" }, stop);
        else tl.to(fig, { y: -40, duration: 0.2, ease: "power2.out", yoyo: true, repeat: 1 }, stop);
        tl.fromTo(fill, { scaleY: 0, transformOrigin: "50% 100%" }, { scaleY: quits ? 0.35 : 1, duration: stop - s.from, ease: quits ? "power1.out" : "power1.in" }, s.from);
        if (!quits) tl.to(fill, { fill: "#FFF7B0", duration: 0.25, yoyo: true, repeat: 1 }, stop);
        return lb;
      };
      panel(s.top, 140, true); panel(s.bottom, b1 + 18, false);
      // 직원 QA 12-09 「설명하지 않는 쪽 밝기를 줄여서, 설명 중인 쪽에 더 시선이 가도록」: while one person is being talked about (focusAt, from the
      // board's cue_focus) the other half goes dark; both come back for the moral
      const dims = [[BY, b0 - BY], [b1, BY + BH - b1]].map(([y, h]) => mk("div", "abs", wrap, null, { left: bleed.left, top: `${y}px`, width: bleed.width, height: `${h}px`, background: "#000", opacity: 0, pointerEvents: "none" }));
      [[s.top?.focusAt, 0], [s.bottom?.focusAt, 1]].filter(([t]) => t != null).sort((a, b) => a[0] - b[0]).forEach(([t, k]) => tl.to(dims[k], { opacity: 0, duration: 0.3 }, t).to(dims[1 - k], { opacity: 0.55, duration: 0.3 }, t));
      tl.to(dims, { opacity: 0, duration: 0.3 }, s.to - (s.moral?.length ? 2.3 : 0.5));
      if (s.tintAt != null) {   // F3 parable: a night tint over both halves for the setback beat (crossfade 0.6 s)
        const tint = mk("div", "abs", wrap, null, { ...bleed, background: "#1A2A5A", opacity: 0, zIndex: -1 });
        tl.to(tint, { opacity: 0.4, duration: 0.6 }, s.tintAt).to(tint, { opacity: 0, duration: 0.6 }, s.tintTo ?? s.to - 2.6);
      }
      if (s.bubble) {
        const hold = Math.max(1.2, 0.4 + 0.06 * s.bubble.text.length), at = s.bubble.at ?? s.from + 1.6;
        const bb = qa(mk("div", "abs", wrap, esc(s.bubble.text), { right: "715px", top: "262px", maxWidth: "290px", background: "#fff", color: "#111", border: "4px solid #111", borderRadius: "28px 28px 6px 28px", padding: "18px 24px 20px", fontWeight: 800, fontSize: "46px", lineHeight: 1.16, wordBreak: "keep-all", opacity: 0 }), s.bubble.text);
        tl.fromTo(bb, { opacity: 1, scale: 0, transformOrigin: "100% 100%" }, { keyframes: [{ scale: 1.08, duration: 0.14 }, { scale: 1, duration: 0.06 }] }, at).set(bb, { opacity: 0 }, at + hold);
      }
      if (s.moral?.length) {   // in the middle of the caption band once the voice is done (the OS extends the scene); at its top when words still pop under it
        const mb = mk("div", "abs", wrap, s.moral.map((l, i) => `<div class="m${i}" style="color:${i ? L.moral.line2 : "#fff"};${i ? `text-shadow:0 0 18px ${L.moral.line2}99` : ""};opacity:0">${esc(l)}</div>`).join(""),
          { left: "80px", width: "920px", top: `${(story.subtitles ?? []).some(([a, b]) => b + 0.1 > s.to - 2.05 && a < s.to) ? b0 + 18 : (b0 + b1) / 2 - 125}px`, height: "250px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", background: "rgba(255,255,255,.07)", borderRadius: "24px", fontWeight: 900, fontSize: `${L.moral.size}px`, lineHeight: 1.18, textAlign: "center", wordBreak: "keep-all", opacity: 0 });
        mb.dataset.box = "교훈 상자";
        tl.set(mb, { opacity: 1 }, s.to - 2.05);
        s.moral.forEach((l, i) => { const e = qa(mb.querySelector(`.m${i}`), l); tl.set(e, { opacity: 1 }, s.to - (i ? 1.35 : 2.0)); popFrames(e, s.to - (i ? 1.35 : 2.0)); });
      }
    },
    // F3: a number counts up (0 → value in 1.6 s) under a keyword label
    counter(s) {
      backdrop(s.photo, s.from - 0.1, s.to, true);
      const wrap = mk("div", "layer", vis, null, { opacity: 0 }); tl.set(wrap, { opacity: 1 }, s.from).set(wrap, { opacity: 0 }, s.to);
      if (s.label) { const lb = qa(mk("div", "abs", wrap, esc(s.label), { left: "60px", right: "60px", top: "560px", textAlign: "center", color: "#F5DC50", fontWeight: 900, fontSize: "96px", WebkitTextStroke: "12px #3A2A10", paintOrder: "stroke fill", textShadow: "0 6px 8px rgba(0,0,0,.4)" }), s.label);
        tl.fromTo(lb, { scale: 0.8 }, { keyframes: [{ scale: 1.06, duration: 0.12 }, { scale: 1, duration: 0.08 }] }, s.from + 0.1); }
      const num = qa(mk("div", "abs", wrap, "", { left: "40px", right: "40px", top: "740px", textAlign: "center", color: "#fff", fontWeight: 900, fontSize: "210px", letterSpacing: "-0.03em",
        textShadow: [1, 2, 3, 4, 5, 6].map(i => `${i * 2}px ${i * 2}px 0 #2A2F6E`).join(",") }), `${s.prefix ?? ""}${s.value}${s.suffix ?? ""}`);
      const v = { n: 0 }, at = s.at ?? s.from + 0.3, show = () => { num.textContent = `${s.prefix ?? ""}${Math.round(v.n).toLocaleString("ko-KR")}${s.suffix ?? ""}`; }; show();
      tl.fromTo(v, { n: 0 }, { n: s.value, duration: 1.6, ease: "power3.out", onUpdate: show }, at).to(num, { scale: 1.06, duration: 0.12, yoyo: true, repeat: 1 }, at + 1.6);
    },
    // ── F4 cinematic kinetic: graded full-bleed photo, slow push, hard cut (flash / zoom punch / blur open at most twice) ──
    shot(s) {
      const ph = mk("div", "photo", bg, null, { backgroundImage: photoUrl(s.photo), opacity: 0, filter: L.grades[s.grade ?? story.grade ?? "mono"] ?? L.grades.mono });
      tl.set(ph, { opacity: 1 }, s.from).fromTo(ph, { scale: 1 }, { scale: L.push, duration: s.to - s.from, ease: "none" }, s.from).set(ph, { opacity: 0 }, s.to);
      const f = L.grades[s.grade ?? story.grade ?? "mono"] ?? L.grades.mono;
      if (s.cut === "flash") tl.fromTo(ph, { filter: `${f} brightness(1.6)` }, { filter: `${f} brightness(1)`, duration: 0.2, ease: "power2.out" }, s.from);
      if (s.cut === "zoom") tl.fromTo(ph, { scale: 1.08 }, { scale: 1, duration: 0.2, ease: "power2.out" }, s.from);
      if (s.cut === "blur") tl.fromTo(ph, { filter: `${f} blur(16px) brightness(1.4)` }, { filter: `${f} blur(0px) brightness(1)`, duration: 0.4, ease: "power2.out" }, s.from);
    },
    // ── F4 variant B (music only): one rule per clip on a fixed grid; the title card first, the payoff on the drop ──
    rule(s) {
      // CEO 12-09 「자막이 화면 중간에 … 단조로운 느낌」: the block sits mid-screen (big hollow number · bar · the rule · progress bars), the
      // number (fixed place, so it never jumps between one- and two-line rules) lands on the cut and the line 8 frames later, and each cut moves differently (push in · pull out · drift, whips from top / bottom)
      const f = L.grades?.[s.grade ?? story.grade ?? "mono"] ?? "", k = s.n ?? 0, dur = s.to - s.from;
      const ph = mk("div", "photo", bg, null, { backgroundImage: photoUrl(s.photo), opacity: 0, filter: f });
      tl.set(ph, { opacity: 1 }, s.from).set(ph, { opacity: 0 }, s.to);
      const move = s.cut === "zoom" || !k ? 0 : k % 3;
      if (move === 1) tl.fromTo(ph, { scale: 1.1 }, { scale: 1.03, duration: dur, ease: "none" }, s.from);
      else if (move === 2) tl.fromTo(ph, { scale: 1.09, xPercent: -2.5 }, { scale: 1.09, xPercent: 2.5, duration: dur, ease: "none" }, s.from);
      else tl.fromTo(ph, { scale: 1 }, { scale: 1.08, duration: dur, ease: "none" }, s.from);
      if (s.cut === "whip") tl.fromTo(ph, { yPercent: k % 2 ? -30 : 30, filter: `${f} blur(12px)` }, { yPercent: 0, filter: `${f} blur(0px)`, duration: 2 / 30, ease: "none" }, s.from);
      if (s.cut === "zoom") tl.fromTo(ph, { scale: 1.08 }, { scale: 1, duration: 0.2, ease: "power2.out" }, s.from);
      const R = L.rule, payoff = !!s.payoff, head = !!s.title, cy = R.cy, col = payoff ? L.accent : R.fill;
      // a soft dark band behind the text zone: the red line sank into bright windows and mid-grey skies
      const scrim = mk("div", "abs", bgd, null, { left: bleed.left, width: bleed.width, top: 0, height: `${T.frame.h}px`, background: `linear-gradient(180deg, rgba(0,0,0,0) ${cy - 620}px, rgba(0,0,0,.5) ${cy - 320}px, rgba(0,0,0,.5) ${cy + 280}px, rgba(0,0,0,0) ${cy + 580}px)`, opacity: 0 });
      tl.set(scrim, { opacity: 1 }, s.from).set(scrim, { opacity: 0 }, s.to);
      const total = story.scenes.filter(x => x.type === "rule" && !x.title).length;
      const box = mk("div", "abs", vis, null, { left: "130px", right: "130px", top: `${head ? cy : cy - R.rise}px`, transform: head ? "translateY(-50%)" : "none", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", opacity: 0 });
      // 직원 QA 12-09 「텍스트 인터렉션이 과함 … 텍스트가 깨져서 보임」: the hollow number and the red line with a dark stroke and a glow broke up on
      // the photo — a solid number, a white line with one soft shadow, and a pop of a few percent instead of 0.5 → 1.3
      const num = k ? qa(mk("div", null, box, `${k}`, { fontWeight: 900, fontSize: `${R.numSize}px`, lineHeight: 1, color: col, textShadow: "0 6px 18px rgba(0,0,0,.6)" }), `${k}`) : null;
      const bar = mk("div", null, box, null, { width: "96px", height: "8px", borderRadius: "4px", background: head ? R.fill : col, margin: head ? "0 0 34px" : "20px 0 26px" });
      const t = qa(mk("div", null, box, esc(s.text), { fontWeight: 900, fontSize: `${head ? R.titleSize : R.size}px`, lineHeight: 1.16, letterSpacing: "0.01em", wordBreak: "keep-all", textWrap: "balance",
        color: payoff ? L.accent : "#fff", textShadow: "0 3px 14px rgba(0,0,0,.8)", opacity: 0 }), s.text);
      if (k) mk("div", null, box, Array.from({ length: total }, (_, i) => `<span style="width:46px;height:8px;border-radius:4px;background:${i < k ? col : "rgba(255,255,255,.3)"}"></span>`).join(""), { display: "flex", gap: "12px", marginTop: "40px" });
      const at = s.from + 1 / 30, lineAt = at + (k ? 8 / 30 : 0), pop = (e, t0) => (R.pop ?? [0.92, 1.05, 1.0]).forEach((v, j) => tl.set(e, { scale: v }, t0 + j * 2 / 30));
      tl.set(box, { opacity: 1 }, at).set(box, { opacity: 0 }, s.to);
      if (num) pop(num, at);
      tl.fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: 0.16, ease: "power2.out" }, at + 0.06);
      tl.set(t, { opacity: 1 }, lineAt); pop(t, lineAt);
    },
    // ── F5 personality test: question + numbered option grid on frame 0, a timer bar, the commit circles; results reveal 1 → N ──
    question(s) {
      const n = s.options.length, cell = n === 2 ? [440, 440, 40] : [420, 420, 30], [cw, ch, gap] = cell;
      const cols = 2, rows = Math.ceil(n / 2), bw = cols * cw + gap, bh = rows * ch + (rows - 1) * gap, bx = (1080 - bw) / 2, by = n === 2 ? 700 : 690;
      const grid = mk("div", "abs", vis, null, { left: `${bx}px`, top: `${by}px`, width: `${bw}px`, height: `${bh}px`, opacity: 0 });
      tl.set(grid, { opacity: 1 }, s.from);
      const cards = s.options.map((o, i) => {
        const r = Math.floor(i / 2), last = n % 2 && i === n - 1, x = last ? (bw - cw) / 2 : (i % 2) * (cw + gap);
        const c = mk("div", "abs", grid, null, { left: `${x}px`, top: `${r * (ch + gap)}px`, width: `${cw}px`, height: `${ch}px`, background: "#fff", border: "3px solid #222", borderRadius: "8px" });
        c.dataset.box = "보기 카드";
        if (o.photo) mk("div", "abs", c, null, { inset: "24px 24px 70px", backgroundImage: photoUrl(o.photo), backgroundSize: "cover", backgroundPosition: "center", borderRadius: "4px" });
        const lb = o.photo
          ? mk("div", "abs", c, esc(o.label), { left: "50%", bottom: "16px", transform: "translateX(-50%)", height: "56px", lineHeight: "56px", padding: "0 20px", background: L.label, color: "#fff", fontWeight: 800, fontSize: "40px", borderRadius: "8px", whiteSpace: "nowrap" })
          : mk("div", "abs", c, esc(o.label), { left: "36px", right: "36px", top: "50%", transform: "translateY(-50%)", textAlign: "center", color: "#111", fontWeight: 900, fontSize: "60px", lineHeight: 1.2, wordBreak: "keep-all" });
        qa(lb, o.label);
        // a picture card gets its name tag one by one as it is said; a card that is only its name shows it from the first frame
        if (o.photo) tl.fromTo(lb, { opacity: 0, scale: 0.85 }, { opacity: 1, scale: 1, duration: 0.1, ease: "power2.out" }, (s.labelsAt ?? s.from + 0.4) + i * 0.45);
        const bd = mk("div", "abs", c, `${i + 1}`, { left: "-8px", top: "-8px", width: "84px", height: "84px", borderRadius: "50%", background: L.badge, color: "#fff", fontWeight: 800, fontSize: "56px", lineHeight: "84px", textAlign: "center" });
        tl.fromTo(bd, { scale: 1 }, { keyframes: [{ scale: 1.45, duration: 0.1 }, { scale: 1, duration: 0.12 }], immediateRender: false }, s.from + 0.35 + i * 0.16);   // 1 → 2 → 3 → 4: the first second moves
        return c;
      });
      const sec = s.timer ?? L.timer_sec, at = s.timerAt ?? s.to - sec - 1;
      // CEO 12-09 「기다릴 때 이탈 될 것 같애 · 초반 후킹이 더」: the wait is 3 s by default, counted down in a big digit beside the bar,
      // and a "N초 테스트" tag sits over the question from the first frame
      const bar = mk("div", "abs", vis, null, { left: "170px", top: "600px", width: "600px", height: "20px", background: L.timer, borderRadius: "10px", opacity: 0 });
      tl.set(bar, { opacity: 1 }, at).fromTo(bar, { scaleX: 1, transformOrigin: "100% 50%" }, { scaleX: 0, duration: sec, ease: "none" }, at).set(bar, { opacity: 0 }, at + sec);
      for (let k = 0; k < sec; k++) {
        const dg = mk("div", "abs", vis, `${sec - k}`, { left: "800px", top: "550px", width: "120px", height: "120px", borderRadius: "50%", background: L.timer, color: "#111", fontWeight: 900, fontSize: "84px", lineHeight: "120px", textAlign: "center", opacity: 0 });
        tl.set(dg, { opacity: 1 }, at + k).fromTo(dg, { scale: 1.4 }, { scale: 1, duration: 0.18, ease: "power2.out", immediateRender: false }, at + k).set(dg, { opacity: 0 }, at + k + 1);
      }
      const tag = mk("div", "abs", vis, esc(`${sec}초 테스트`), { left: "350px", width: "380px", top: "136px", height: "90px", lineHeight: "90px", borderRadius: "45px", background: L.keyword, color: "#111", fontWeight: 900, fontSize: "56px", textAlign: "center", opacity: 0 });
      tl.set(tag, { opacity: 1 }, s.from).fromTo(tag, { scale: 0.5 }, { keyframes: [{ scale: 1.15, duration: 0.14 }, { scale: 1, duration: 0.1 }], immediateRender: false }, s.from + 0.05).set(tag, { opacity: 0 }, s.to);
      if (s.tap) {   // double-tap like bait (KR 01/06/07): the voice line says it, a row of hearts fills up under the grid while the timer runs.
        // They used to float up 500 px over the cards and their labels (CEO 12-09: nothing over a label) — now they pop in place.
        for (let h = 0; h < 6; h++) {
          const ht = mk("div", "abs", vis, `<svg viewBox="0 0 32 29" width="52" height="47"><path d="M16 29 L3 15 A7.5 7.5 0 0 1 16 5 A7.5 7.5 0 0 1 29 15 Z" fill="#FF3B5C"/></svg>`, { left: `${540 - 3 * 80 + h * 80 + 14}px`, top: `${by + bh + 10}px`, opacity: 0 });
          const t0 = at + 0.2 + h * (sec - 0.6) / 6;
          tl.set(ht, { opacity: 1 }, t0).fromTo(ht, { scale: 0.3 }, { keyframes: [{ scale: 1.35, duration: 0.12 }, { scale: 1, duration: 0.1 }], immediateRender: false }, t0).set(ht, { opacity: 0 }, s.to);
        }
      }
      const cAt = s.commitAt ?? at + sec;
      // 마이니 (직원 QA 12-09 「마이니 캐릭터가 들어가면 좋을 듯」): left of the timer row while the question is up — looks on, startles when the
      // timer starts and hops with every second, smiles when the pick is locked; then stands by the results and the comment ask
      const mini = mk("div", "abs", vis, null, { left: "34px", top: "516px", width: "120px", height: "164px", opacity: 0, transformOrigin: "50% 100%" });
      const face = Object.fromEntries(["smile", "surprise", "happy"].map((f, i) => [f, chr(f, mini, { left: 0, top: 0, width: "100%", height: "100%", opacity: i ? 0 : 1 })]));
      const show = (f, t) => Object.entries(face).forEach(([k, e]) => tl.set(e, { opacity: k === f ? 1 : 0 }, t));
      tl.set(mini, { opacity: 1 }, s.from).fromTo(mini, { y: 60 }, { y: 0, duration: 0.3, ease: "back.out(2)", immediateRender: false }, s.from + 0.1).set(mini, { opacity: 0 }, s.to);
      show("surprise", at); show("happy", cAt);
      for (let k = 0; k < sec; k++) tl.to(mini, { y: -16, duration: 0.12, ease: "power2.out", yoyo: true, repeat: 1 }, at + k);
      cards.forEach(c => {
        const ring = mk("div", "abs", c, `<svg width="124" height="124" viewBox="0 0 124 124"><circle cx="62" cy="62" r="56" fill="none" stroke="${L.commit}" stroke-width="5" stroke-linecap="round" stroke-dasharray="352" stroke-dashoffset="352" transform="rotate(-80 62 62)"/></svg>`, { left: "-28px", top: "-28px", width: "124px", height: "124px" });
        tl.to(ring.querySelector("circle"), { attr: { "stroke-dashoffset": 0 }, duration: 0.15, ease: "none" }, cAt).set(ring, { opacity: 0 }, s.to);
      });
      quiz = { grid, cards, by, bh, bw, shrunk: false };
    },
    result(s) {
      if (!quiz) throw new Error("result needs a question scene before it");
      if (!quiz.shrunk) {
        const sc = Math.min(1, 522 / quiz.bh, 700 / quiz.bw);   // room beside the small grid for 마이니, with two cards too
        tl.to(quiz.grid, { scale: sc, y: 640 - quiz.by, transformOrigin: "50% 0%", duration: 0.4, ease: "power3.out" }, s.from - 0.2); quiz.shrunk = true;
        const w = Math.min(190, 1040 - (540 + quiz.bw * sc / 2) - 16), h = Math.round(w * 520 / 380);
        if (w >= 110) { quiz.buddy = chr("happy", vis, { left: `${1040 - w}px`, top: `${1190 - h}px`, width: `${w}px`, height: `${h}px`, opacity: 0, transformOrigin: "50% 100%" }); tl.set(quiz.buddy, { opacity: 1 }, s.from + 0.1); }
      }
      // the picked card: a red frame and a small pop, the others dim. (F5_08's big red tick never rendered — a fromTo without the opacity
      // in its to-vars — and would have covered the card's label.)
      quiz.cards.forEach((cd, i) => {
        tl.set(cd, { opacity: i === s.pick ? 1 : 0.32, boxShadow: i === s.pick ? `0 0 0 14px ${L.correct ?? "#E00000"}` : "0 0 0 0px rgba(0,0,0,0)", zIndex: i === s.pick ? 2 : 1 }, s.from);
        if (i === s.pick) tl.set(cd, { scale: 1.08 }, s.from).to(cd, { scale: 1, duration: 0.15, ease: "power2.out" }, s.from + 1 / 30);
      });
      const c = mk("div", "card", vis, `<div class="abs" style="left:34px;top:34px;width:84px;height:84px;border-radius:50%;background:${L.badge};color:#fff;font-weight:800;font-size:56px;line-height:84px;text-align:center">${s.pick + 1}</div>
        <div style="position:absolute;left:146px;right:40px;top:32px;bottom:32px;display:flex;flex-direction:column;justify-content:center;gap:18px">
        <div class="hd" style="font-weight:900;font-size:72px;line-height:1.16;color:#111;word-break:keep-all">${esc(s.head)}</div>
        <div class="ds" style="font-weight:600;font-size:48px;line-height:1.3;color:#3A3A44;word-break:keep-all">${esc(s.desc ?? "")}</div></div>`,
        { left: "90px", top: "1180px", width: "900px", height: "380px", opacity: 0 });
      c.dataset.box = "결과 카드"; qa(c.querySelector(".hd"), s.head); if (s.desc) qa(c.querySelector(".ds"), s.desc);
      if (quiz.buddy) tl.to(quiz.buddy, { y: -22, duration: 0.13, ease: "power2.out", yoyo: true, repeat: 1 }, s.from + 0.12);
      tl.fromTo(c, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.25, ease: "power2.out" }, s.from).set(c, { opacity: 0 }, s.to);
    },
    comment(s) {
      if (quiz) tl.to(quiz.grid, { opacity: 0, duration: 0.2 }, s.from);
      if (quiz?.buddy) tl.set(quiz.buddy, { opacity: 0 }, s.from);
      const big = chr("happy", vis, { left: "130px", top: "1150px", width: "292px", height: "400px", opacity: 0, transformOrigin: "50% 100%" });
      tl.set(big, { opacity: 1 }, s.from).fromTo(big, { y: 80 }, { y: 0, duration: 0.3, ease: "back.out(2)", immediateRender: false }, s.from).set(big, { opacity: 0 }, s.to);
      // the option numbers once more above the ask — the scene was one repeated sentence and an arrow
      const n = quiz?.cards.length ?? 0, chips = Array.from({ length: n }, (_, i) => mk("div", "abs", vis, `${i + 1}`, { left: `${540 - (n * 150 - 30) / 2 + i * 150}px`, top: "640px", width: "120px", height: "120px", borderRadius: "50%", background: "#fff", color: "#111", fontWeight: 900, fontSize: "76px", lineHeight: "120px", textAlign: "center", opacity: 0 }));
      chips.forEach((c, i) => tl.set(c, { opacity: 1 }, s.from + 0.1 + i * 0.1).fromTo(c, { scale: 0.4 }, { scale: 1, duration: 0.18, ease: "back.out(2.5)", immediateRender: false }, s.from + 0.1 + i * 0.1).set(c, { opacity: 0 }, s.to));
      const t = qa(mk("div", "abs", vis, esc(s.text), { left: "80px", right: "80px", top: "850px", textAlign: "center", color: "#fff", fontWeight: 900, fontSize: "88px", lineHeight: 1.2, wordBreak: "keep-all", opacity: 0 }), s.text);
      const ar = mk("div", "abs", vis, `<svg viewBox="0 0 350 170" width="350" height="170"><path d="M10 85 H250 M190 20 L270 85 L190 150" stroke="#2BE02B" stroke-width="34" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`, { left: "560px", top: "1330px", opacity: 0 });
      tl.set([t, ar], { opacity: 1 }, s.from).fromTo(ar, { x: -40 }, { x: 0, duration: 0.4, yoyo: true, repeat: Math.max(1, Math.floor((s.to - s.from) / 0.4)), ease: "sine.inOut" }, s.from).set([t, ar], { opacity: 0 }, s.to);
    },
  };
  const LOOK_ONLY = new Set(["panel", "sheet", "versus", "counter", "shot", "question", "result", "comment", "source", "outro", "rule", "more", "daily"]);
  for (const s of story.scenes) {
    if (!scenes[s.type]) throw new Error(`unknown scene type ${s.type}`);
    if (look === "classic" && LOOK_ONLY.has(s.type)) throw new Error(`scene ${s.type} belongs to a format (story.look)`);
    scenes[s.type](s);
  }

  // subtitles: one line each, shown from one frame before the first word (theme subtitle.lead; 대본 맞춤 gives the word's own start) until the next line.
  // The formats draw them their own way: letterbox = stroked white in the image band (instant swap, accent word yellow), explainer = one
  // big word at a time with the measured pop, kinetic = the phrase builds word by word in the middle, quiz = the question header,
  // listcard = none (the list items are the words). A line's 4th value is its accent word.
  const subEls = [], mode = { letterbox: "stroke", toon: "tbox", vlog: "tbox", explainer: "word", kinetic: "build", quiz: "header", listcard: "none", listloop: "none", parable: "none", rules: "none", table: "none", venn: "none", checklist: "none" }[look] ?? "box";
  const accentHtml = (text, word, color) => word && text.includes(word) ? esc(text).replace(esc(word), `<span style="color:${color}">${esc(word)}</span>`) : esc(text);
  if (mode === "stroke" || mode === "tbox") Object.assign(subs.style, { left: `${(1080 - L.caption.width) / 2}px`, width: `${L.caption.width}px`, bottom: `${1920 - L.caption.bottom}px` });
  if (mode === "header") Object.assign(subs.style, { left: `${L.header.left}px`, width: `${L.header.width}px`, bottom: "auto", top: "200px", height: "380px", alignItems: "center" });
  if (mode === "build") Object.assign(subs.style, { left: `${L.phrase.left}px`, width: `${L.phrase.width}px`, bottom: "auto", top: `${L.phrase.top}px`, justifyContent: "flex-start" });
  if (mode === "word") Object.assign(subs.style, { left: "60px", width: "960px", bottom: `${1920 - L.word.cy - L.word.size * 0.6}px` });
  (mode === "none" ? [] : story.subtitles ?? []).forEach(([a, b, text, accent], i, all) => {
    if (look === "vlog" && a < (story.scenes[0]?.to ?? 0) - 0.05) return;   // the first cut's caption is the head copy itself
    const lead = (mode === "stroke" ? L.caption.lead : mode === "word" ? L.word.lead : null) ?? T.subtitle.lead;   // letterbox · explainer: ~0.1 s ahead of the word (CEO 12-09 「살짝 늦다」)
    const next = all[i + 1], on = Math.max(0, a - lead), off = next && next[0] - b < (mode === "box" ? 0.12 : 0.4) ? next[0] - (mode === "box" ? 0.05 : lead) : b + 0.1;
    if (mode === "stroke") {   // CEO 12-09: one line at a time. The OS has the AI cut letterbox lines to ≤ caption.chars letters, each timed by its
      // own first word; a longer line (older boards) splits at spaces into balanced pieces, timed by letters — a fallback, less exact.
      const on2 = on, n0 = text.replace(/\s/g, "").length;
      const words = text.split(" ").filter(Boolean), max = L.caption.chars, n = Math.ceil(n0 / max), cap = Math.min(max, Math.ceil(n0 / n) + 2), parts = [];
      for (const w of words) { const l = parts[parts.length - 1]; if (l && `${l}${w}`.replace(/\s/g, "").length <= cap) parts[parts.length - 1] = `${l} ${w}`; else parts.push(w); }
      const total = parts.reduce((m, c) => m + c.length, 0); let t = on2;
      parts.forEach((c, j) => {
        const e = qa(mk("div", "sub", subs, accentHtml(c, accent, L.accent), { fontSize: `${L.caption.size}px`, fontWeight: L.caption.weight, lineHeight: `${L.caption.pitch}px`, whiteSpace: "nowrap", WebkitTextStroke: `${L.caption.stroke}px #000`, paintOrder: "stroke fill", filter: "drop-shadow(0 3px 4px rgba(0,0,0,.6))" }), c, "sub");
        subEls.push(e);
        const end = j === parts.length - 1 ? off : t + (b - on2) * c.length / total;
        tl.set(e, { opacity: 1 }, t).set(e, { opacity: 0 }, end); t = end;
      });
      return;
    }
    if (mode === "tbox") {   // toon: one line in a black box (accent word yellow). A line that is all accent (*the whole line*) is the
      // conclusion of its cuts — red serif on a dark strip, stamped in (the reference's red brush line)
      const punch = Boolean(accent) && accent.replace(/\s/g, "") === text.replace(/\s/g, ""), cap = punch ? L.punch : L.caption;
      const e = qa(mk("div", "sub", subs, punch ? esc(text) : accentHtml(text, accent, L.accent), { fontSize: `${cap.size}px`, fontWeight: cap.weight, lineHeight: 1.25, color: cap.color ?? "#fff",
        background: cap.bg, padding: cap.pad, borderRadius: `${cap.radius ?? 0}px`,
        // vlog: the big word stands without a box, white with the accent outline
        ...(punch ? cap.stroke ? { WebkitTextStroke: `${cap.stroke}px ${L.accent}`, paintOrder: "stroke fill", filter: "drop-shadow(0 5px 0 rgba(0,0,0,.3))", letterSpacing: "-0.02em", } : { fontFamily: "S, serif", letterSpacing: "-0.02em" } : {}) }), text, punch && cap.stroke ? "text" : "sub");
      subEls.push(e);
      // vlog: a quick word (「드디어!」, said in under punch.quick s) sits above the box and stays while the next line is read under it, as in
      // the finished ad; a longer one (「전면 대공사!!」) has its own time and stands alone where the box would be
      const next = all[i + 1], stay = punch && cap.stroke && b - a < cap.quick && next && next[3]?.replace(/\s/g, "") !== next[2].replace(/\s/g, "") ? next[1] - 0.02 : off;
      if (stay > off) e.style.bottom = `${cap.lift}px`;
      tl.set(e, { opacity: 1 }, on).set(e, { opacity: 0 }, stay);
      if (punch) tl.fromTo(e, { scale: 1.12 }, { scale: 1, duration: 0.18, ease: "power2.out" }, on);
      return;
    }
    if (mode === "word") {   // one meaning unit at a time (CEO 12-09 「자연스럽게 컷」): the OS has the AI cut explainer lines to ≤ word.chars
      // letters, each shown whole and timed by its own first word. A longer line (older boards) splits at spaces, a short word (두 · 한 ·
      // 같은 · 거의 …) leading the next one instead of trailing the last (「두 사람이」, not 「시작한 두」) — timed by letters, less exact.
      const words = text.split(" ").filter(Boolean), chunks = [], len = c => c.replace(/\s/g, "").length;
      if (len(text) <= (L.word.chars ?? 0)) chunks.push(text);
      else for (let k = 0; k < words.length; k++) { let c = words[k]; while (len(c) <= 2 && k + 1 < words.length && len(c + words[k + 1]) <= 7) c += ` ${words[++k]}`; chunks.push(c); }
      const total = chunks.reduce((n, c) => n + c.length, 0); let t = on, said = 0;
      chunks.forEach((c, j) => {
        const e = qa(mk("div", "sub", subs, accentHtml(c, accent, L.word.colors[i % 3]), { fontSize: `${Math.min(L.word.size, Math.floor(900 / c.length))}px`, fontWeight: L.word.weight ?? 900, color: accent && c.includes(accent) && c.trim() === accent ? L.word.colors[i % 3] : "#fff", WebkitTextStroke: `${L.word.stroke}px #000`, paintOrder: "stroke fill", textShadow: "0 6px 0 rgba(0,0,0,.35)", lineHeight: 1.1 }), c, "sub");
        subEls.push(e);
        // each word by its share of the spoken span a → b (not on → off: the pause after the line made the later words late)
        said += c.length; const end = j === chunks.length - 1 ? off : a + (b - a) * said / total - lead;
        // two-person scenes: the word sits in the caption band, and under the moral box once that is up
        // (placed with bottom, not a transform: a translated stroked word left a black speck beside it in the render)
        const mid = (t + end) / 2, sc = look === "parable" ? null : story.scenes.find(x => x.type === "versus" && mid >= x.from && mid < x.to);
        if (sc) e.style.bottom = `${Math.round(L.word.cy + L.word.size * 0.05 - (sc.moral?.length && end > sc.to - 2.1 ? (VERSUS_BAND[0] + 268 + VERSUS_BAND[1]) / 2 : (VERSUS_BAND[0] + VERSUS_BAND[1]) / 2))}px`;
        tl.set(e, { opacity: 1 }, t + 0.03); popFrames(e, t + 0.03); tl.set(e, { opacity: 0 }, end); t = end;
      });
      return;
    }
    const style = {
      box: { fontSize: `${T.type.subtitle}px`, fontWeight: T.subtitle.weight, background: T.subtitle.bg, borderRadius: `${T.subtitle.radius}px`, padding: T.subtitle.pad },
      header: { bottom: "auto", width: "100%", textWrap: "balance", fontSize: `${L.header?.size}px`, fontWeight: L.header?.weight ?? 900, lineHeight: 1.25, whiteSpace: "normal", wordBreak: "keep-all", WebkitTextStroke: "10px rgba(16,16,26,.92)", paintOrder: "stroke fill", textShadow: "0 4px 0 rgba(0,0,0,.55)" },
      // centred like the hook above it (left-anchored short lines sat lopsided); the unlit words already hold their place, so nothing shifts as the line builds
      build: { bottom: "auto", width: "100%", textAlign: "center", fontSize: `${L.phrase?.size}px`, fontWeight: 900, lineHeight: `${L.phrase?.pitch}px`, whiteSpace: "normal", wordBreak: "keep-all", textShadow: "0 2px 8px rgba(0,0,0,.6)" },
    }[mode];
    const e = qa(mk("div", "sub", subs, null, style), text, "sub");
    subEls.push(e);
    const color = mode === "header" ? L.keyword : L.accent;
    if (mode === "build") {   // each word hard-on at its share of the line's time
      const ws = text.split(" ").filter(Boolean), total = ws.reduce((n, w) => n + w.length, 0); let t = on;
      const hot = new Set((accent ?? "").split(" ").filter(Boolean));   // an accent of two words colours both
      e.innerHTML = ws.map(w => `<span style="opacity:0${[...hot].some(h => w.includes(h)) ? `;color:${color}` : ""}">${esc(w)}</span>`).join(" ");
      [...e.children].forEach((sp, j) => { tl.set(sp, { opacity: 1 }, t); t += (b - on) * ws[j].length / total; });
      tl.set(e, { opacity: 1 }, on).set(e, { opacity: 0 }, i === all.length - 1 ? Math.max(off, story.duration) : off);   // the conclusion stays through the music tail — an empty picture for 2 s read as a fault
    } else if (mode === "box") {
      e.textContent = text;
      tl.fromTo(e, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.12, ease: "power2.out" }, on).set(e, { opacity: 0 }, off);
    } else {
      e.innerHTML = accentHtml(text, accent, color);
      tl.set(e, { opacity: 1 }, on).set(e, { opacity: 0 }, off);   // the references swap instantly
    }
  });
  tl.to({}, { duration: 0.01 }, story.duration);

  // QA: text glyphs stay out of the Shorts UI, never overlap the subtitle, subtitles stay one line and readable
  const S = { ...T.safe, ...(L.safe ?? {}) }, W = F.w, H = F.h;
  const opacityOf = el => { let o = 1; for (let n = el; n && n !== document.body; n = n.parentElement || n.parentNode) { if (n.nodeType !== 1) break; const cs = getComputedStyle(n); if (cs.display === "none" || cs.visibility === "hidden") return 0; o *= parseFloat(cs.opacity); } return o; };
  const glyphs = el => { if (el instanceof SVGElement || el.dataset.qa === "sub") return el.getBoundingClientRect(); const rg = document.createRange(); rg.selectNodeContents(el); const rs = [...rg.getClientRects()].filter(r => r.width > 1); if (!rs.length) return el.getBoundingClientRect(); const l = Math.min(...rs.map(r => r.left)), t = Math.min(...rs.map(r => r.top)), r = Math.max(...rs.map(r => r.right)), b = Math.max(...rs.map(r => r.bottom)); return { left: l, top: t, right: r, bottom: b, width: r - l, height: b - t }; };
  window.__qa = t => {
    tl.time(t); const out = [], st = stage.getBoundingClientRect();
    const items = [...document.querySelectorAll("[data-qa]")].map(el => ({ el, kind: el.dataset.qa, label: el.dataset.label, r: glyphs(el), o: opacityOf(el) }))
      .filter(i => i.o > 0.6 && i.r.width > 2 && i.r.right > st.left + 1 && i.r.left < st.right - 1 && i.r.bottom > st.top + 1 && i.r.top < st.bottom - 1);
    for (const i of items) {
      const r = { l: i.r.left - st.left, t: i.r.top - st.top, r: i.r.right - st.left, b: i.r.bottom - st.top }; i.box = r;
      if (i.kind === "title" && t < (story.scenes[0]?.to ?? 0)) continue;   // the opening title is large on purpose
      if (r.l < 40 || r.r > W - 40) out.push([t, i.label, `가로 밖 (${Math.round(r.l)}~${Math.round(r.r)})`]);
      if (!vertical) { if (r.t < 30 || r.b > H - 30) out.push([t, i.label, `세로 밖 (${Math.round(r.t)}~${Math.round(r.b)})`]); }
      else {
        if (r.t < S.top) out.push([t, i.label, `위 아이콘 자리 (${Math.round(r.t)})`]);
        if (r.b > S.bottom) out.push([t, i.label, `아래 쇼츠 글자 자리 침범 (아래 ${Math.round(r.b)})`]);
        if (r.r > S.right && r.b > S.rightFrom) out.push([t, i.label, `오른쪽 버튼 자리 침범 (오른쪽 ${Math.round(r.r)}, 아래 ${Math.round(r.b)})`]);
      }
      const box = i.el.closest?.("[data-box]");
      if (box && i.kind === "text") { const b = box.getBoundingClientRect(); if (i.r.left < b.left - 2 || i.r.right > b.right + 2 || i.r.top < b.top - 2 || i.r.bottom > b.bottom + 2) out.push([t, i.label, `${box.dataset.box} 밖으로 나감`]); }
      if (i.kind === "sub") { if (mode === "box" && i.r.height > (T.type.subtitle * 1.32 + 40) * k) out.push([t, i.label, "자막이 두 줄"]); if (i.label.replace(/\s/g, "").length > 14) out.push([t, i.label, "자막 14자 넘음"]); }
    }
    const subsOn = items.filter(i => i.kind === "sub"), texts = items.filter(i => i.kind === "text");
    for (const s of subsOn) for (const x of texts) { const a = s.box, b = x.box; const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), h = Math.min(a.b, b.b) - Math.max(a.t, b.t); if (w > 4 && h > 4) out.push([t, `${x.label} ↔ 자막`, `겹침 ${Math.round(w)}×${Math.round(h)}`]); }
    if (subsOn.length > 1) out.push([t, subsOn.map(s => s.label).join(" / "), "자막 두 개가 동시에"]);
    return out;
  };
  window.__qaAll = (step = 0.1) => { const all = []; for (let t = 0; t <= story.duration; t += step) all.push(...window.__qa(+t.toFixed(2))); return all; };
  // a clip is put at its own moment and the frame waited for (render.py awaits this); a clip shorter than its cut holds its last frame
  window.__seek = t => {
    tl.time(t);
    const on = clips.filter(c => t >= c.from - 0.04 && t < c.to + 0.04);
    return on.length ? Promise.all(on.map(c => new Promise(done => {
      const at = Math.max(0, Math.min(t - c.from, (c.el.duration || 0) - 0.05));
      if (Math.abs(c.el.currentTime - at) < 0.001) return done();
      c.el.addEventListener("seeked", () => requestAnimationFrame(() => requestAnimationFrame(done)), { once: true }); c.el.currentTime = at;
    }))) : undefined;
  };
  window.__duration = story.duration;
  // A long line (14 letters with its spaces) is wider than the room left of the Shorts buttons (11-21: 890–905 > safe.right):
  // that line alone gets a smaller type, measured once the fonts are in.
  const fitSubs = () => {
    const room = 2 * (T.safe.right - T.frame.w / 2) - 4;
    for (const e of subEls) {
      if (mode !== "box" || e.offsetWidth <= room) continue;
      const cs = getComputedStyle(e), pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
      e.style.fontSize = `${Math.floor(T.type.subtitle * (room - pad) / (e.offsetWidth - pad))}px`;
    }
  };
  document.fonts.ready.then(() => Promise.all([...Object.keys(T.fonts.files).map(w => document.fonts.load(`${w} 50px ${T.fonts.family}`)), ...(T.fonts.serif ? [document.fonts.load("900 50px S")] : []), ...(window.__ASSETS.hand ? [document.fonts.load("400 50px H")] : [])])).then(() => Promise.all(clips.map(c => c.el.readyState >= 2 ? 0 : new Promise((ok, no) => { c.el.addEventListener("loadeddata", ok, { once: true }); c.el.addEventListener("error", () => { window.__error = `영상 클립을 읽지 못했어요: ${c.el.src.split("/").pop()}`; no(); }, { once: true }); })))).then(() => Promise.all([...document.images].map(i => i.decode().catch(() => {})))).then(() => { fitSubs(); afterFonts.forEach(f => f()); tl.time(0); window.__ready = true; });
})();
