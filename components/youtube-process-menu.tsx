"use client";
import { useId, useRef, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";

/** 「⋯」: the actions a row needs now and then, so its one main button stays easy to find. Native popover: Esc and a click outside close it. */
export function MoreMenu({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const place = (menu: HTMLDivElement) => {
    const at = button.current?.getBoundingClientRect();
    if (!at) return;
    const up = at.bottom > window.innerHeight - 200;
    Object.assign(menu.style, { right: `${document.documentElement.clientWidth - at.right}px`, top: up ? "auto" : `${at.bottom + 4}px`, bottom: up ? `${window.innerHeight - at.top + 4}px` : "auto" });
  };
  return <><button ref={button} type="button" className="yp-ib yp-menu-b" popoverTarget={id} aria-label={label} title="더 보기"><MoreHorizontal size={18} aria-hidden="true" /></button>
    <div id={id} popover="auto" className="yp-menu" onBeforeToggle={event => { if (event.newState === "open") place(event.currentTarget); }}
      onClick={event => { if ((event.target as HTMLElement).closest("button")) event.currentTarget.hidePopover(); }}>{children}</div></>;
}
