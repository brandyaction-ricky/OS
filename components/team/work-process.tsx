"use client";
import Link from "next/link";
import { useState } from "react";
import type { OsMember } from "@/lib/api-client";
import type { OsRecord } from "@/lib/record-types";
import { isProcess, koreaDay, lineFromTask, processBoardUrl, processSummary, processView } from "@/lib/team/work-process";

export const processStatus: Record<string, string> = {
  active: "진행 중",
  doing: "진행 중",
  review: "검토 대기",
  blocked: "막힘",
  done: "완료",
};
export function WorkProcess({
  tasks,
  members,
  cohort,
  search,
}: {
  tasks: OsRecord[];
  members: OsMember[];
  cohort: string | null;
  search: string;
}) {
  const [owner, setOwner] = useState("");
  const [period, setPeriod] = useState("전체");
  const [notice, setNotice] = useState("");
  const rows = tasks.filter((t) => isProcess(t) && !["cancelled", "archived"].includes(t.status));
  const cohorts = [...new Set(rows.map((t) => String(t.metadata.processCohort)))].sort(
    (a, b) => parseInt(b) - parseInt(a),
  );
  const selected = cohort || cohorts[0];
  const group = rows.filter((t) => t.metadata.processCohort === selected);
  const today = koreaDay();
  const date = new Date(today);
  date.setUTCDate(date.getUTCDate() + 6 - ((date.getUTCDay() + 6) % 7));
  const sunday = date.toISOString().slice(0, 10);
  const plan = processView(group, members);
  const lines = group
    .map((task) => ({ task, line: lineFromTask(task, members) }))
    .sort((a, b) => a.line.number - b.line.number);
  const owners = [...new Set(lines.map(({ line }) => line.person))];
  const filtered = lines.filter(({ task, line }) => {
    if ((owner && owner !== line.person) || !task.title.toLowerCase().includes(search.toLowerCase())) return false;
    if (period === "전체") return true;
    if (!line.due || task.status === "done") return false;
    return period === "기한 지남"
      ? line.due < today
      : line.due >= today && line.due <= (period === "오늘" ? today : sunday);
  });
  async function copy() {
    try {
      await navigator.clipboard.writeText(processSummary(plan, koreaDay()) + "\n\n공정판 보기 " + processBoardUrl(plan.cohort));
      setNotice("미완료 업무를 텔레그램 형식으로 복사했어요.");
    } catch {
      setNotice("클립보드 권한을 확인해 주세요.");
    }
  }
  return (
    <section className="tm-stack tm-process" aria-label="기수별 업무 공정">
      <div className="tm-row">
        {cohorts.map((value) => (
          <Link
            className="os-chip"
            aria-current={value === selected ? "page" : undefined}
            key={value}
            href={"/organization/tasks?view=process&cohort=" + encodeURIComponent(value)}
          >
            {value}
          </Link>
        ))}
        <span className="tm-grow" />
        {group.length ? (
          <>
            <Link
              className="secondary-button compact"
              href={"/organization/schedule?view=month&cohort=" + encodeURIComponent(selected)}
            >
              팀 일정 보기
            </Link>
            <button className="secondary-button compact" onClick={copy}>
              텔레그램 형식으로 복사
            </button>
          </>
        ) : null}
      </div>
      {notice && <p role="status">{notice}</p>}
      {!group.length ? (
        <div className="os-callout">
          등록된 공정이 없습니다. 마케팅방에서 봇을 멘션하고 기수와 기준 날짜가 있는 업무 공정을 올린 뒤 미리보기를
          승인하세요.
        </div>
      ) : (
        <>
          <div className="tm-process-dates">
            {plan.milestones.map((m, i) => (
              <Link
                key={i}
                href={"/organization/schedule?week=" + m.day + "&cohort=" + encodeURIComponent(selected)}
              >
                <strong>{m.day.slice(5).replace("-", "/")}</strong> {m.label}
              </Link>
            ))}
          </div>
          <div className="tm-row" role="group" aria-label="담당자">
            {["", ...owners].map((name) => (
              <button
                key={name}
                className="os-chip"
                aria-pressed={owner === name}
                onClick={() => {
                  setOwner(name);
                  setPeriod(name ? "이번 주" : "전체");
                }}
              >
                {name || "담당자 전체"}
              </button>
            ))}
          </div>
          <div className="tm-row" role="group" aria-label="기한">
            {["전체", "오늘", "이번 주", "기한 지남"].map((p) => (
              <button className="os-chip" key={p} aria-pressed={p === period} onClick={() => setPeriod(p)}>
                {p}
              </button>
            ))}
            <span className="tm-muted">{filtered.length}건</span>
          </div>
          {!filtered.length && <p role="status">이 조건에 맞는 업무가 없습니다.</p>}
          {filtered.map(({ line, task }, index) => (
            <div key={task.id}>
              {filtered[index - 1]?.line.group !== line.group && <h3>{line.group}</h3>}
              <Link
                className="tm-process-line"
                href={
                  "/organization/tasks?view=process&cohort=" + encodeURIComponent(selected) + "&task=" + task.id
                }
              >
                <b>
                  #{line.number} · {line.person}
                </b>
                <span>
                  {line.title}
                  {line.next && <small>다음 담당 → {line.next}</small>}
                </span>
                <span className={line.review ? "tm-warning-text" : "tm-muted"}>
                  {line.due?.slice(5).replace("-", "/") || "기한 미정"}
                  {line.review && " · 확인 필요"}
                </span>
                <span>{processStatus[task.status] || "할 일"}</span>
              </Link>
            </div>
          ))}
          {!!plan.agenda.length && (
            <details>
              <summary>다음 회의로 · {plan.agenda.length}건</summary>
              <ul>
                {plan.agenda.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
