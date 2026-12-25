"use client";
import { useEffect } from "react";
import { PageProblem } from "@/components/page-problem";

export default function ErrorScreen({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => { console.error(error); }, [error]);
  // A reload, not reset(): after a deployment the old page asks for files that are gone.
  return <PageProblem title="화면을 여는 중에 문제가 생겼습니다" action={<button type="button" className="primary-button" onClick={() => window.location.reload()}>다시 열기</button>}>
    다시 열어도 같으면 「수정 요청」으로 알려 주세요.{error.digest ? ` 오류 번호 ${error.digest}` : ""}
  </PageProblem>;
}
