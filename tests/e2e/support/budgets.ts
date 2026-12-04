import type { E2eMode } from "./env.ts";
export type PollKind = "remoteNote" | "remoteState" | "reportWriteback";
interface PollBudget {
    timeoutMs: number;
    intervalMs: number;
}
const POLL_BUDGETS: Record<E2eMode, Record<PollKind, PollBudget>> = {
    mock: {
        remoteNote: { timeoutMs: 45000, intervalMs: 2000 },
        remoteState: { timeoutMs: 30000, intervalMs: 2000 },
        reportWriteback: { timeoutMs: 51000, intervalMs: 2000 },
    },
};
export const POLL_KINDS = Object.keys(POLL_BUDGETS.mock) as PollKind[];
export function pollBudget(mode: E2eMode, kind: PollKind): PollBudget {
    return POLL_BUDGETS[mode][kind];
}
export const WEBHOOK_SETTLE_MS = 15000;
