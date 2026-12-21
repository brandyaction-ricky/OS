"use client";
import { useEffect, useRef, useState } from "react";
import { updateRecord } from "@/lib/api-client";
import type { OsRecord } from "@/lib/record-types";

const edu = "https://brandyaction-edu.com";
const os = "https://brandyaction-os.vercel.app";

// Only the exact editor opened from this task can report a save. No task ID,
// credentials, contact data, or announcement text cross the application boundary.
export function AnnouncementTask({
  task,
  token,
  onChanged,
}: {
  task: OsRecord;
  token: string;
  onChanged: () => Promise<void>;
}) {
  const opened = useRef<Window | null>(null);
  const [notice, setNotice] = useState("");
  const cohort = /^([1-9]\d*)기$/.exec(String(task.metadata.processCohort));
  const period = cohort ? "moonshot-" + cohort[1] : "";
  const eligible = period && /카톡방/.test(task.title) && /공지/.test(task.title) && task.status !== "done";
  useEffect(() => {
    if (!eligible || location.origin !== os) return;
    async function saved(event: MessageEvent) {
      if (
        !opened.current ||
        event.source !== opened.current ||
        event.origin !== edu ||
        event.data?.type !== "edu-announcement-saved" ||
        event.data?.period !== period ||
        !Number.isSafeInteger(event.data?.version) ||
        event.data.version < 1
      )
        return;
      const editor = opened.current;
      opened.current = null;
      try {
        await updateRecord(token, { id: task.id, expectedVersion: task.version, status: "done" });
        editor.postMessage({ type: "os-announcement-completed", period }, edu);
        await onChanged();
      } catch {
        setNotice("공지는 저장됐습니다. 업무를 새로고침하고 완료 상태를 확인해 주세요.");
      }
    }
    window.addEventListener("message", saved);
    return () => window.removeEventListener("message", saved);
  }, [eligible, period, task.id, task.version, token, onChanged]);

  if (!eligible) return null;
  function openEditor() {
    if (location.origin !== os) {
      setNotice("운영 공지 연결은 운영 OS에서만 사용할 수 있어요.");
      return;
    }
    opened.current = window.open(
      edu + "/admin/conversion?recruitment=" + period + "#process-announcement",
      "_blank",
    );
    setNotice(
      opened.current ? "이 업무를 열어 둔 채 공지를 저장하면 완료로 바뀝니다." : "새 창 열기를 허용해 주세요.",
    );
  }
  return (
    <>
      <span>카톡방 공지</span>
      <div>
        <button type="button" className="secondary-button compact" onClick={openEditor}>
          {task.metadata.processCohort as string} 공지 작성 · 저장 시 업무 완료
        </button>
        {notice && <p role="status">{notice}</p>}
      </div>
    </>
  );
}
