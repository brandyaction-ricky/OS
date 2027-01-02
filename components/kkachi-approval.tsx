"use client";
import { useEffect, useState, useRef } from "react";
import type { Slot } from "@/lib/kkachi-schedule";
import { apiRequest } from "@/lib/api-client";
import { useSession } from "./session-provider";
import styles from "./threads-video-review.module.css";

type Props = {
  id: string;
  version: number;
  proof?: string;
  ready: boolean;
  dirty: boolean;
  onReload: () => Promise<unknown>;
};
export function KkachiApproval({ id, version, proof, ready, dirty, onReload }: Props) {
  const { accessToken } = useSession();
  const path = "/api/v1/content/automation/kkachi-schedule/" + id;
  const [slot, setSlot] = useState<Slot>();
  const [working, setWorking] = useState(false);
  const [issue, setIssue] = useState("");
  const [refresh, setRefresh] = useState(0);
  const pending = useRef(false);
  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    setSlot(undefined);
    setIssue("");
    apiRequest<Slot>(path, { token: accessToken, cache: "no-store" })
      .then((next) => {
        if (active) setSlot(next);
      })
      .catch(() => {
        if (active) setIssue("예약 상태를 불러오지 못했어요.");
      });
    return () => {
      active = false;
    };
  }, [accessToken, path, version, proof, refresh]);
  const when = slot?.due
    ? new Intl.DateTimeFormat("ko-KR", {
        timeZone: "Asia/Seoul",
        month: "long",
        day: "numeric",
        weekday: "short",
      }).format(new Date(slot.due)) + " 오후 8시"
    : "";
  const canApprove =
    ready &&
    !dirty &&
    !!proof &&
    slot?.proof === proof &&
    slot.version === version &&
    slot.state === "available";
  const cancel = !!slot?.approval;
  async function save() {
    if (!slot || !accessToken || pending.current || (!cancel && !canApprove)) return;
    const input = cancel
      ? { action: "cancel", approval: slot.approval, version }
      : {
          action: "approve",
          version,
          proof,
          due: slot.due,
          accountKey: slot.accountKey,
          consent: "approve-reviewed-video-and-thread-at-20-kst",
        };
    pending.current = true;
    setWorking(true);
    try {
      const result = await apiRequest<Slot>(path, {
        method: "POST",
        token: accessToken,
        body: JSON.stringify(input),
      });
      setSlot(result);
      if (cancel) await onReload();
    } catch (e) {
      setIssue(e instanceof Error ? e.message : "예약 반영 여부를 확인해 주세요.");
    } finally {
      pending.current = false;
      setWorking(false);
    }
  }
  return (
    <section className={styles.reservation} aria-label="AI까치 발행 예약">
      <div aria-live="polite">
        <strong>
          {slot?.state === "approved"
            ? "예약 완료"
            : slot?.state === "held"
              ? "예약 확인 필요"
              : slot?.state === "off"
                ? "검수 전용"
                : "발행 예약"}{" "}
          · @ai.kkachi
        </strong>
        {when ? <p>{when} (한국 시간)</p> : null}
        {slot?.state === "available" ? (
          <>
            <p>승인하면 이 영상과 본문, 답글이 순서대로 게시돼요. 내용이나 계정이 바뀌면 예약은 취소돼요.</p>
            <small>
              승인 전 원음과 한글 자막, 사용 권한, 수치와 출처, 핵심 내용과 마무리, 광고 표시를 확인해 주세요.
            </small>
            {dirty ? (
              <p>수정한 내용을 먼저 저장해 주세요.</p>
            ) : slot.proof !== proof || slot.version !== version ? (
              <p>최신 원고와 영상을 다시 불러와 주세요.</p>
            ) : !ready ? (
              <p>원고와 영상이 준비되면 승인할 수 있어요.</p>
            ) : null}
          </>
        ) : null}
        {slot?.state === "approved" ? (
          <p>이 버전만 게시됩니다. 원고나 영상을 수정해 저장하면 다시 승인해야 해요.</p>
        ) : null}
        {slot?.message ? <p>{slot.message}</p> : null}
        {!slot && !issue ? <p>예약 가능 여부를 확인하고 있어요.</p> : null}
        {issue ? <p role="alert">{issue}</p> : null}
      </div>
      {issue ? (
        <button type="button" className="secondary-button" onClick={() => setRefresh((x) => x + 1)}>
          예약 상태 다시 확인
        </button>
      ) : slot?.state === "available" || cancel ? (
        <button
          type="button"
          className={cancel ? "secondary-button" : "primary-button"}
          onClick={() => void save()}
          disabled={working || (!cancel && !canApprove) || (cancel && dirty)}
        >
          {working ? "저장 중…" : cancel ? "예약 취소" : when + " 발행 승인"}
        </button>
      ) : null}
    </section>
  );
}
