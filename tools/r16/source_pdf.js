// 최신정보형 [글 n] 원문이 PDF일 때: macOS의 PDFKit으로 원문이 있는 쪽을 찾아 그 쪽을 그림으로 저장하고 줄 자리를 잰다(source_shot.js와 같은 답).
//   osascript -l JavaScript source_pdf.js <폴더> <key>   jobs.json의 key, <key>.pdf  →  표준 출력 {shots: [{img, scale, rows, marks, q}], missing, error}
/* global ObjC, $ */
ObjC.import('PDFKit'); ObjC.import('AppKit');
const PX = 4 / 3, SCALE = 2;   // a page's points as a browser's pixels
function run([dir, key]) { // eslint-disable-line @typescript-eslint/no-unused-vars -- osascript calls it
  const text = ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(`${dir}/jobs.json`, $.NSUTF8StringEncoding, null));
  const quotes = JSON.parse(text).find((job) => job.key === key).quotes, letters = (s) => [...s.normalize('NFKD').toLowerCase()].filter((c) => /[\p{L}\p{N}]/u.test(c)).join('');
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(`${dir}/${key}.pdf`));
  if (doc.isNil() || doc.isLocked) return JSON.stringify({ error: 'PDF를 읽지 못했어요' });
  const pages = [], left = new Set(quotes.keys());
  for (let p = 0; p < doc.pageCount && left.size; p++) {
    const page = doc.pageAtIndex(p), raw = ObjC.unwrap(page.string) || '', at = []; let flat = '';
    for (let i = 0; i < raw.length; i++) for (const c of letters(raw[i])) { flat += c; at.push(i); }
    const box = page.boundsForBox($.kPDFDisplayBoxCropBox), { width, height } = box.size;
    const rows = (from, to) => { const sel = page.selectionForRange($.NSMakeRange(from, to - from)), out = []; if (sel.isNil()) return out;
      const list = sel.selectionsByLine; for (let i = 0; i < list.count; i++) { const r = list.objectAtIndex(i).boundsForPage(page); if (r.size.width > 2) out.push([(r.origin.x - box.origin.x) * PX, (box.origin.y + height - r.origin.y - r.size.height) * PX, r.size.width * PX, r.size.height * PX]); }
      return out; };
    const marks = [], said = [];
    for (const n of [...left]) {
      let pos = 0; const mine = [];
      for (const part of quotes[n]) { const want = letters(part), a = flat.indexOf(want, pos); if (!want || a < 0) { mine.length = 0; break; }
        pos = a + want.length; let end = at[pos - 1] + 1; while (/["'”’.,!?)%]/.test(raw[end] ?? '')) end++; mine.push(...rows(at[a], end)); }
      if (mine.length) { marks.push(...mine); said.push(quotes[n].join(' … ')); left.delete(n); }
    }
    if (!marks.length) continue;
    const w = Math.round(width * PX * SCALE), h = Math.round(height * PX * SCALE), img = `${key}_page${pages.length + 1}.png`;
    const rep = $.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel(null, w, h, 8, 4, true, false, $.NSDeviceRGBColorSpace, 0, 0);
    const context = $.NSGraphicsContext.graphicsContextWithBitmapImageRep(rep), cg = context.CGContext;
    $.CGContextSetRGBFillColor(cg, 1, 1, 1, 1); $.CGContextFillRect(cg, $.CGRectMake(0, 0, w, h));
    $.CGContextScaleCTM(cg, w / width, h / height); page.drawWithBoxToContext($.kPDFDisplayBoxCropBox, cg);
    rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $()).writeToFileAtomically(`${dir}/${img}`, true);
    pages.push({ img, scale: SCALE, q: said.join(' / '), marks: marks.sort((a, b) => a[1] - b[1]), rows: rows(0, raw.length) });
  }
  return JSON.stringify(pages.length ? { shots: pages, missing: left.size } : { error: '원고의 원문이 그 PDF에 없어요' });
}
