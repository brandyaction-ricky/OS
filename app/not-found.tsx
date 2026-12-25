import type { Metadata } from "next";
import { PageProblem } from "@/components/page-problem";

export const metadata: Metadata = { title: "화면을 찾을 수 없습니다 | 브랜디 OS" };

export default function NotFound() {
  return <PageProblem title="화면을 찾을 수 없습니다">주소가 바뀌었거나 지워진 화면입니다. 홈에서 다시 찾아 주세요.</PageProblem>;
}
