"use client";

import { ChevronDown, Loader2 } from "lucide-react";
import { CHANNEL_STATUSES, type ChannelOperation, type ChannelStatus } from "@/lib/youtube-process/operations";
import { PLATFORMS, type Group } from "@/lib/youtube-process/publishing";

export const operationLabels: Record<ChannelStatus, string> = {
  active: "운영 중", improving: "공정 개선 중", paused: "일시 중단", preparing: "개설 준비 중",
};

export type OperationControl = {
  editable: boolean;
  saving: string;
  change: (group: Group, status: ChannelStatus) => void;
};

export function OperationPicker({ group, control }: { group: Group; control: OperationControl }) {
  const operation = group.operation;
  if (!operation) return null;
  const { status } = operation;
  const waiting = control.saving === group.key;
  const label = PLATFORMS[group.platform] + " " + group.name + " 운영 상태";
  return <span className="yp-operation" data-operation={status} data-editable={control.editable}>
    <span aria-hidden="true" className="yp-operation-dot" />
    {waiting ? "저장 중" : operationLabels[status]}
    {control.editable && <>
      {waiting ? <Loader2 size={13} /> : <ChevronDown size={13} />}
      <select aria-label={label} disabled={!!control.saving} value={status} onChange={e => control.change(group, e.target.value as ChannelStatus)}>
        {CHANNEL_STATUSES.map(value => <option key={value} value={value}>{operationLabels[value]}</option>)}
      </select>
    </>}
  </span>;
}

// Demo data stays local to the browser. The signed-in dashboard only uses the server.
const demoKey = (key: string) => "yp-demo-operation-v1:" + key;

export function demoOperation(key: string): ChannelOperation {
  try {
    const value = JSON.parse(localStorage.getItem(demoKey(key)) || "null");
    if (value && CHANNEL_STATUSES.includes(value.status) && Number.isInteger(value.version) && Number.isFinite(Date.parse(value.since))) return value;
  } catch { /* Default to the fixture if storage is not available. */ }
  return { status: "active", since: "", version: 0 };
}

export function setDemoOperation(key: string, operation: ChannelOperation) {
  localStorage.setItem(demoKey(key), JSON.stringify(operation));
}
