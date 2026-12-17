// A channel's editorial status only affects monitoring. It never changes any provider or publishing job.
export const CHANNEL_STATUSES = ["active", "improving", "paused", "preparing"] as const;
export type ChannelStatus = typeof CHANNEL_STATUSES[number];
export type ChannelOperation = { status: ChannelStatus; since: string; version: number };
export const DEFAULT_OPERATION: ChannelOperation = { status: "active", since: "", version: 0 };
