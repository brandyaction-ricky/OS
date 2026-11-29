import type { ReactNode } from "react";

/** Keep the full editing path available without making it a prerequisite for an AI draft. */
export function AdOptional({ enabled, title, open, children }: { enabled: boolean; title: string; open?: boolean; children: ReactNode }) {
  return enabled ? <details className="ad-optional" open={open || undefined}><summary>{title}</summary><div className="ad-optional-body">{children}</div></details> : <>{children}</>;
}
