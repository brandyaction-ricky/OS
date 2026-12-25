import Link from "next/link";

/** One look for 「주소가 틀림」 and 「화면이 멈춤」: what happened, then the way back. */
export function PageProblem({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return <div className="boot-screen page-problem"><h1>{title}</h1><p>{children}</p><div className="page-problem-actions">{action}<Link className="secondary-button" href="/home">홈으로 가기</Link></div></div>;
}
