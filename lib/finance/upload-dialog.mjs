import {
  IMPORT_FIELDS,
  inferMapping,
  ledgerTable,
  parseCsv,
  previewImport,
  readImportFile,
} from "./import-file.mjs";
import { asideHometaxInstruction } from "./tax-invoices.ts";

/** Aside 지침 (대표 결정 2026-10-31, 요청 95e0d539: 업체 자동 수집 대신 Aside): staff sign in to the bank or card site
 * themselves; Aside downloads the period and brings it through this same import, and staff press 가져오기. */
export function asideLedgerInstruction(kind, { from, to, account }) {
  const bank = kind === "bank";
  const where = bank ? `${account?.bank || "회사 은행"} 인터넷뱅킹` : "카드사 홈페이지(국민카드 등, 법인·사업자 카드는 기업 서비스)";
  return [
    bank ? "[통장 거래내역 → 브랜디 OS 올리기]" : "[카드 이용내역 → 브랜디 OS 올리기]",
    `0. ${bank ? "은행" : "카드사"} 로그인은 담당자가 직접 합니다. 아이디·비밀번호·인증서·${bank ? "계좌 비밀번호" : "카드번호 전체·CVC"}는 묻거나 입력하지 마세요.`,
    `1. ${where}에서 ${bank ? `거래내역 조회를 엽니다${account ? ` (통장: ${account.name}${account.last ? ` ••${account.last}` : ""})` : ""}` : "이용내역 조회를 엽니다. 취소된 건도 함께 보이게 합니다. 해외 결제도 원화 금액이 나오는 「이용내역」이어야 합니다 (「승인내역」은 해외 결제가 달러로만 나와 올릴 수 없어요)"}.`,
    `2. 조회 기간을 ${from} ~ ${to}로 정하고 조회합니다.`,
    "3. 결과를 엑셀(또는 CSV)로 내려받습니다.",
    `4. 브랜디 OS › 재무관리 › ${bank ? "통장 내역 › 「통장 내역 올리기」에서 같은 통장을 고르고" : "카드지출 › 「카드 내역 올리기」에서"} 파일을 올립니다.`,
    `5. 열 맞추기에서 ${IMPORT_FIELDS[kind].filter(([, , required]) => required).map(([, name]) => name).join("·")} 열을 연결하고 「미리보기」를 누릅니다.`,
    `6. 미리보기의 새 거래·중복 제외·오류 건수를 담당자에게 보여 주고, ${bank ? "" : "새 카드가 나오면 카드 이름·사용자를 담당자가 정한 뒤, "}담당자가 「가져오기」를 누르게 합니다.`,
    "※ 기간이 겹쳐도 이미 가져온 거래는 OS가 중복으로 뺍니다.",
  ].join("\n");
}
/** From the last day already imported (overlap is dropped as duplicates); with nothing yet, from the 1st of last month. */
export function asideLedgerPeriod(rows, today) {
  const latest = rows.reduce((max, row) => (row.date > max ? row.date : max), "");
  const [year, month] = today.split("-").map(Number);
  return { from: latest || `${month === 1 ? year - 1 : year}-${String(month === 1 ? 12 : month - 1).padStart(2, "0")}-01`, to: today };
}

/**
 * 한 번에 맡기기: one paste for the month's collection — 홈택스 매출 · 매입, every registered 통장 and the cards, each through
 * its own instruction above, so the steps and the rules (staff sign in, staff save) stay the same as doing them one by one.
 * 홈택스 covers the 1st of last month to today (an invoice may be issued until the 10th of the next month);
 * 통장 and 카드 start at the last day already in.
 */
export function asideAllInstruction({ today, accounts = [], bank = [], cards = [] }) {
  const month = asideLedgerPeriod([], today);
  const blocks = [
    asideHometaxInstruction(month.from, month.to, "sales"),
    asideHometaxInstruction(month.from, month.to, "purchase"),
    ...accounts.map((account) => asideLedgerInstruction("bank", { ...asideLedgerPeriod(bank.filter((row) => row.acct === account.id), today), account })),
    asideLedgerInstruction("cards", asideLedgerPeriod(cards, today)),
  ];
  return [
    "[이번 달 재무 자료 한 번에 모으기 → 브랜디 OS]",
    `아래 ${blocks.length}가지를 위에서부터 차례로 합니다. 홈택스·은행·카드사 로그인은 담당자가 직접 합니다. 로그인이 안 되어 있거나 풀리면 그 자리에서 멈추고 담당자에게 알려 주세요.`,
    "한 가지를 마칠 때마다 미리보기의 건수·합계·오류를 담당자에게 보여 주고, 저장(가져오기)은 담당자가 누릅니다. 하나가 막히면 이유를 적어 두고 다음으로 넘어갑니다.",
    ...(accounts.length ? [] : ["※ 브랜디 OS에 등록된 통장이 없어 통장 내역은 이번에 건너뜁니다. 담당자가 재무관리 › 통장 내역 에서 통장을 먼저 등록해야 합니다."]),
    "",
    blocks.map((block, index) => `── ${index + 1} / ${blocks.length} ──\n${block}`).join("\n\n"),
    "",
    "모두 끝나면 가지별로 「올린 건수 · 건너뛴 건수 · 오류 건수」를 한 줄씩 정리해 알려 주세요.",
  ].join("\n");
}

/** UI adapter lets the import wizard use a future repository without owning it. */
export function createImportFlow(adapter) {
  const { root, esc } = adapter;
  const savedMappings = new Map();
  let kind = "cards",
    table = null,
    mapping = {},
    preview = null,
    step = 0,
    account = "",
    fileName = "",
    ticket = 0,
    busy = false;
  const get = (id) => root.querySelector("#" + id);
  const showError = (message) => {
    const el = get("importError");
    if (el) {
      el.textContent = message;
      el.focus();
    }
  };
  const label = () =>
    kind === "cards" ? "카드 내역 올리기" : "통장 내역 올리기";
  const existing = () => (kind === "cards" ? adapter.cards() : adapter.bank());

  function open(nextKind = "cards") {
    ticket++;
    kind = nextKind;
    table = null;
    mapping = {};
    preview = null;
    step = 0;
    busy = false;
    fileName = "";
    account =
      adapter.selectedAccount() === "all"
        ? adapter.accounts()[0]?.id || ""
        : adapter.selectedAccount();
    render();
  }
  function render() {
    const stages = ["파일", "열 맞추기", "미리보기", "완료"];
    const steps = `<div class="fin-steps" aria-label="가져오기 단계">${stages.map((name, index) => `<span class="${index === step ? "fin-on" : index < step ? "fin-done" : ""}" ${index === step ? 'aria-current="step"' : ""}>${index + 1} ${name}</span>`).join("")}</div>`;
    let body = "",
      footer = '<button class="secondary-button compact" data-act="close">닫기</button>';
    if (step === 0) {
      body = `${
        kind === "bank"
          ? `<div class="fin-field"><label for="importAccount">가져올 통장</label><select class="fin-input" id="importAccount">${adapter
              .accounts()
              .map(
                (a) =>
                  `<option value="${esc(a.id)}" ${a.id === account ? "selected" : ""}>${esc(a.name)} ••${esc(a.last || "예시")}</option>`,
              )
              .join("")}</select></div>`
          : ""
      }
        <div class="fin-dropzone"><b>${kind === "cards" ? "카드사 이용 내역" : "은행 거래 내역"}</b><span class="fin-small fin-muted">엑셀(.xls · .xlsx) 또는 CSV · 5MB · 최대 5,000행 · 내려받은 그대로</span><input type="file" id="ledgerFile" aria-label="거래 내역 파일" accept=".csv,.xlsx,.xls" data-change="ledgerfile" ${busy ? "disabled" : ""}>${adapter.connected?"":'<button class="secondary-button compact" data-act="ledgerDemo">예시 파일로 해 보기</button>'}</div>
        <p class="fin-small"><button class="secondary-button compact" data-act="ledgerAside">Aside에 맡기기 (지침 복사)</button> <span id="importNote" role="status" class="fin-muted"></span></p>
        <p class="fin-note">${adapter.connected?"파일은 브라우저에서 읽고 선택한 열만 저장합니다. 원본 파일·전체 카드번호는 서버로 보내지 않습니다.":"파일은 브라우저에서만 읽습니다. 서버에 업로드하거나 실제 계좌·카드를 연결하지 않습니다. 새로고침하면 사라집니다."}</p><p id="importStatus" role="status">${busy ? "파일을 읽고 있습니다…" : ""}</p>`;
    } else if (step === 1) {
      body = `<p class="fin-small">${esc(fileName)} · ${table.rows.length}행 · 필수 열(*)을 연결하세요.</p><div class="fin-stack">${IMPORT_FIELDS[kind].map(([key, name, required]) => `<div class="fin-field"><label for="map-${key}">${name}${required ? " *" : ""}</label><select class="fin-input" id="map-${key}" data-map="${key}"><option value="-1">쓰지 않음</option>${table.headers.map((header, index) => `<option value="${index}" ${mapping[key] === index ? "selected" : ""}>${esc(header)} (열 ${index + 1})</option>`).join("")}</select></div>`).join("")}</div>`;
      footer =
        '<button class="secondary-button compact" data-act="ledgerBack">이전</button><button class="primary-button compact" data-act="ledgerPreview">미리보기</button>';
    } else if (step === 2) {
      const newCards =
        kind === "cards"
          ? [...new Set(preview.valid.map((r) => r.last))].filter(
              (last) => !adapter.cardRegistry().some((c) => c.last === last),
            )
          : [];
      body = `<div class="fin-tiles fin-t3"><div class="fin-tile"><span class="fin-l">새 거래</span><b>${preview.valid.length}건</b></div><div class="fin-tile"><span class="fin-l">중복 제외</span><b>${preview.duplicates.length}건</b></div><div class="fin-tile"><span class="fin-l">오류 제외</span><b>${preview.errors.length}건</b></div></div>
        ${kind === "cards" && preview.counts?.fx && Object.values(preview.counts.fx).some(Boolean) ? `<p class="fin-note">원화 ${preview.counts.krw.valid}건 · 외화 ${preview.counts.fx.valid}건 (중복 원화 ${preview.counts.krw.duplicates}·외화 ${preview.counts.fx.duplicates}, 오류 원화 ${preview.counts.krw.errors}·외화 ${preview.counts.fx.errors}) · 외화는 금액과 통화를 그대로 두고 「원화 확인 필요」로 저장해요. 원화 합계에는 들어가지 않고, 원화가 있는 이용내역을 올리면 채워져요.</p>` : ""}
        ${newCards.map((last) => `<div class="fin-card"><h3>새 카드 ••${esc(last)}</h3><div class="fin-field"><label for="new-name-${last}">카드 이름 *</label><input class="fin-input" id="new-name-${last}" maxlength="60" placeholder="예: 법인 공용"></div><div class="fin-field"><label for="new-owner-${last}">사용자 *</label><input class="fin-input" id="new-owner-${last}" maxlength="60" placeholder="예: 담당 A"></div></div>`).join("")}
        <div class="fin-tbl-wrap"><table class="fin-tbl"><thead><tr><th>날짜</th><th>${kind === "cards" ? "가맹점" : "적요"}</th><th class="fin-r">금액</th></tr></thead><tbody>${preview.valid
          .slice(0, 20)
          .map(
            (r) =>
              `<tr><td>${esc(r.date)}</td><td>${esc(r.merchant || r.desc)}</td><td class="fin-r">${kind === "cards" && r.cur && !r.krw ? `${esc(String(r.fx))} ${esc(r.cur)}` : adapter.amount(kind === "cards" ? r.krw : r.in - r.out)}</td></tr>`,
          )
          .join(
            "",
          )}</tbody></table></div><p class="fin-note">처음 20건 미리보기 · 오류와 중복은 제외하고 새 거래만 가져옵니다.</p>
        ${preview.errors.length ? `<details><summary>오류 ${preview.errors.length}건 보기</summary>${preview.errors.map((r) => `<p class="fin-small">${r.line}행: ${esc(r.error)}</p>`).join("")}</details>` : ""}`;
      footer = `<button class="secondary-button compact" data-act="ledgerBack">이전</button><button class="primary-button compact" data-act="ledgerCommit" ${preview.valid.length ? "" : "disabled"}>새 거래 ${preview.valid.length}건 가져오기</button>`;
    } else {
      body = `<div class="fin-callout fin-info"><b>${adapter.connected?"내역을 저장했습니다":"모의 내역에 반영했습니다"}</b><span>${preview.valid.length}건 처리 · ${preview.duplicates.length}건 중복 제외 · ${preview.errors.length}건 오류 제외</span></div><p class="fin-note">${adapter.connected?"같은 승인번호의 갱신 금액·취소를 반영하며, 직접 입력한 분류·메모·영수증은 유지합니다.":"이 모의 작업공간에서만 유지됩니다. 실제 거래나 영구 저장은 실행되지 않았습니다."}</p>`;
      footer +=
        '<button class="primary-button compact" data-act="ledgerFinish">내역 보기</button>';
    }
    adapter.drawer(
      label(),
      adapter.connected?"파일 가져오기 · 선택한 내역 저장":"로컬 파일 가져오기 · API 연결 전",
      steps +
        body +
        '<p id="importError" role="alert" tabindex="-1" class="fin-small fin-dn"></p>',
      footer,
    );
  }
  async function setTable(value) {
    const current=ticket;
    table = value;
    mapping =
      savedMappings.get(JSON.stringify([kind, table.headers])) ||
      await adapter.findMapping?.(table.headers,kind) ||
      inferMapping(table.headers, kind);
    if(current!==ticket)return;
    step = 1;
    busy = false;
    render();
  }
  async function file(file) {
    if (!file) return;
    if (kind === "bank") account = get("importAccount")?.value || account;
    const request = ++ticket;
    busy = true;
    fileName = file.name;
    render();
    try {
      const value = ledgerTable(await readImportFile(file), kind);
      if (request === ticket && get("importStatus")) await setTable(value);
    } catch (error) {
      if (request === ticket && get("importStatus")) {
        busy = false;
        render();
        showError(error.message);
      }
    }
  }
  async function action(name) {
    if (!name.startsWith("ledger")) return false;
    if(busy)return true;
    if (name === "ledgerDemo") {
      if(adapter.connected)return true;
      if (kind === "bank") account = get("importAccount")?.value || account;
      fileName = "예시 거래.csv";
      await setTable(
        parseCsv(
          kind === "cards"
            ? "이용일자,이용시간,카드번호,가맹점명,이용금액,승인번호\n2026-10-06,12:30,1234,예시 촬영 스튜디오,150000,DEMO-1001\n2026-10-06,14:00,1234,예시 문구점,25000,DEMO-1002"
            : "거래일,거래시간,적요,입금,출금\n2026-10-06,12:30,예시 거래처 입금,550000,0\n2026-10-06,15:00,예시 소모품,0,25000",
        ),
      );
    } else if (name === "ledgerAside") {
      if (kind === "bank") account = get("importAccount")?.value || account;
      const rows = existing().filter((r) => kind === "cards" || r.acct === account);
      const text = asideLedgerInstruction(kind, { ...asideLedgerPeriod(rows, new Date().toLocaleDateString("sv-SE")), account: adapter.accounts().find((a) => a.id === account) });
      try {
        await navigator.clipboard.writeText(text);
        const note = get("importNote");
        if (note) note.textContent = "지침을 복사했어요. Aside에 붙여 넣고, 로그인은 직접 해 주세요.";
      } catch {
        showError("복사하지 못했어요. 브라우저의 클립보드 권한을 확인해 주세요.");
      }
    } else if (name === "ledgerBack") {
      step = Math.max(0, step - 1);
      render();
    } else if (name === "ledgerPreview") {
      mapping = Object.fromEntries(
        [...root.querySelectorAll("[data-map]")].map((el) => [
          el.dataset.map,
          Number(el.value),
        ]),
      );
      try {
        preview = previewImport(table, mapping, kind, existing(), account);
        savedMappings.set(JSON.stringify([kind, table.headers]), {
          ...mapping,
        });
        step = 2;
        render();
      } catch (error) {
        showError(error.message);
      }
    } else if (name === "ledgerCommit" && step === 2) {
      // Recheck against current memory state, preventing a double-click import.
      preview = previewImport(table, mapping, kind, existing(), account);
      const newCards =
        kind === "cards"
          ? [...new Set(preview.valid.map((r) => r.last))].filter(
              (last) => !adapter.cardRegistry().some((c) => c.last === last),
            )
          : [];
      const additions = newCards.map((last) => ({
        last,
        name: get(`new-name-${last}`)?.value.trim(),
        user: get(`new-owner-${last}`)?.value.trim(),
      }));
      if (additions.some((c) => !c.name || !c.user)) {
        showError("새 카드 이름과 사용자를 모두 입력하세요.");
        return true;
      }
      busy=true;
      try {
        await adapter.insert(kind, preview.valid, additions,{fileName:fileName.slice(0,150),headers:table.headers,mapping,account});
        step = 3;busy=false;render();
      } catch(error){busy=false;showError(error.message||"저장하지 못했습니다.");}
    } else if (name === "ledgerFinish") {
      adapter.finish(kind);
    }
    return true;
  }
  return {
    open,
    file,
    action,
    cancel() {
      ticket++;
      table = null;
      preview = null;
    },
  };
}
