/* eslint-disable @typescript-eslint/no-require-imports -- playwright is found through NODE_PATH, which import does not read */
// 키콘텐츠 첫 권유 화면: 마이인 보고서 공개 견본(가상 인물 「마이니」)의 「이 강점은 어디서 왔나」 다섯 칸을 한 칸씩 찍는다.
//   node report_shot.js <저장 폴더>  →  step1.png … step5.png · heads.json (r16.py report_sheet 가 한 장으로 모은다). playwright 는 엔진 것(NODE_PATH).
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const URL = 'https://server.myinlab.co.kr/api/public/n30/report-sample?scope=precision&part=money', WIDTH = 520;
(async () => {
  const b = await chromium.launch(process.env.PW_EXE ? { executablePath: process.env.PW_EXE } : {});
  try {
    const open = async (dpr) => {
      const page = await (await b.newContext({ viewport: { width: 340, height: 1200 }, deviceScaleFactor: dpr, locale: 'ko-KR' })).newPage();
      await page.goto(URL, { waitUntil: 'networkidle', timeout: 60000 });
      if (!(await page.locator('body').innerText()).includes('가상 인물')) throw new Error('견본 표시(가상 인물)가 없는 화면');
      return page.locator('figure', { hasText: '이 강점은 어디서 왔나' }).first().locator('.v-step');
    };
    const box = await (await open(1)).first().boundingBox(), scale = WIDTH / box.width, steps = await open(2 * scale);   // each card WIDTH px wide on a 1920 screen, taken at twice that
    if (await steps.count() !== 5) throw new Error('다섯 칸이 아님');
    for (let i = 0; i < 5; i++) await steps.nth(i).screenshot({ path: path.join(process.argv[2], `step${i + 1}.png`), animations: 'disabled' });
    // where each card's name is written, for the line under it
    fs.writeFileSync(path.join(process.argv[2], 'heads.json'), JSON.stringify(await steps.evaluateAll((els, k) => els.map((el) => {
      const r = document.createRange(), o = el.getBoundingClientRect(); r.selectNodeContents(el.querySelector('strong')); const t = r.getBoundingClientRect();
      return [t.left - o.left, t.top - o.top, t.width, t.height].map((v) => Math.round(v * k)); }), scale)));
  } finally { await b.close(); }
})().catch((e) => { console.error('r16: 보고서 견본을 찍지 못했습니다 — ' + String(e.message || e).slice(0, 200)); process.exit(1); });
