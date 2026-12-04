import type { AgentLog, LogStream } from "./types.ts";
export type TranscriptCommandStatus = "succeeded" | "failed" | "running" | "unknown";
export interface TranscriptSubagentState {
    threadId: string;
    status: string;
    message?: string;
    nickname?: string;
    role?: string;
}
export interface AgentTranscriptItemIdentity {
    id?: string;
    turnId?: string;
    lifecycle?: "started" | "completed";
    startedAt?: string;
}
export interface TranscriptFileChange {
    kind: string;
    path: string;
}
export type AgentTranscriptItem = AgentTranscriptItemIdentity & ({
    kind: "assistant";
    message: string;
    timestamp: string;
    terminal?: true;
    aggregateTerminal?: true;
} | {
    kind: "user";
    message: string;
    timestamp: string;
} | {
    kind: "command";
    command: string;
    exitCode?: number;
    output: string;
    status: TranscriptCommandStatus;
    timestamp: string;
    durationMs?: number;
} | {
    kind: "tool";
    title: string;
    tool: string;
    provider?: string;
    input?: string;
    command?: string;
    output: string;
    changes?: TranscriptFileChange[];
    status: TranscriptCommandStatus;
    timestamp: string;
    durationMs?: number;
} | {
    kind: "subagent";
    action: string;
    senderThreadId?: string;
    agentThreads: string[];
    agents: TranscriptSubagentState[];
    prompt?: string;
    status: TranscriptCommandStatus;
    timestamp: string;
} | {
    kind: "browser_action";
    operationId: string;
    action?: string;
    url?: string;
    status: TranscriptCommandStatus;
    videoTimeMs?: number;
    screenshotPath?: string;
    timestamp: string;
} | {
    kind: "reasoning";
    text: string;
    timestamp: string;
    count?: number;
} | {
    kind: "notice";
    label: string;
    message: string;
    stream: LogStream;
    timestamp: string;
    detail?: string;
} | {
    kind: "event";
    label: string;
    message: string;
    stream: LogStream;
    timestamp: string;
} | {
    kind: "terminal";
    chunks: string[];
    stream: LogStream;
    timestamp: string;
} | {
    kind: "raw";
    message: string;
    reason: "malformed_json" | "plain_text" | "unknown_event";
    stream: LogStream;
    timestamp: string;
});
export interface AgentTurn {
    id: string;
    index: number;
    threadId?: string;
    startedAt: string;
    completedAt?: string;
    status: "running" | "completed" | "failed";
    items: AgentTranscriptItem[];
    usage?: AgentTokenUsageTotals;
}
export type AgentLogLike = Pick<AgentLog, "message" | "stream" | "timestamp">;
export interface AgentTokenUsageTotals {
    inputTokens: number;
    outputTokens: number;
    cachedInputTokens: number;
    totalTokens: number;
}
export interface AgentTokenUsageSample extends AgentTokenUsageTotals {
    timestamp: string;
    label: string;
    source?: string;
    model?: string;
    phase?: string;
    position?: number;
}
export interface AgentTokenUsageSummary {
    samples: AgentTokenUsageSample[];
    total: AgentTokenUsageTotals;
}
export interface AgentTokenUsageParserState {
    pendingStdout?: {
        message: string;
        timestamp: string;
    };
    framePosition?: number;
    currentSource?: string;
    modelBySource?: Array<{
        source: string;
        model: string;
    }>;
    previousBySource: Array<{
        source: string;
        totals: AgentTokenUsageTotals;
    }>;
    phase?: string;
}
export declare const TOKEN_USAGE_PHASE_LOG_PREFIX = "[token-phase] ";
export declare const REVIEW_VIEW_COMPARE_TOKEN_PHASE = "review_view_compare";
export declare function tokenUsagePhaseLog(phase: string | undefined): string;
export declare function tokenUsagePhaseOf(log: Pick<AgentLog, "stream" | "message">): string | null | undefined;
export interface AgentTokenUsageIncrement extends AgentTokenUsageSample {
    frameIndex: number;
}
export interface AgentTokenUsageIngestResult {
    state: AgentTokenUsageParserState;
    increments: AgentTokenUsageIncrement[];
}
export declare function parseAgentTokenUsage(logs: AgentLogLike[], options?: {
    baselineLogs?: AgentLogLike[];
    baseline?: AgentTokenUsageBaseline;
}): AgentTokenUsageSummary;
export interface AgentTokenUsageBaseline {
    previousBySource: AgentTokenUsageParserState["previousBySource"];
    modelBySource: AgentTokenUsageParserState["modelBySource"];
}
export declare function agentTokenUsageBaseline(logs: AgentLogLike[]): AgentTokenUsageBaseline;
export declare function createAgentTokenUsageParserState(previousBySource?: AgentTokenUsageParserState["previousBySource"], modelBySource?: AgentTokenUsageParserState["modelBySource"]): AgentTokenUsageParserState;
export declare function ingestAgentTokenUsageLog(log: AgentLogLike, initialState?: AgentTokenUsageParserState): AgentTokenUsageIngestResult;
export declare function parseAgentTranscript(logs: AgentLogLike[], options?: {
    terminalOutput?: boolean;
}): AgentTranscriptItem[];
export declare const HIDDEN_REASONING = "\uFF08\u63A8\u7406\u5185\u5BB9\u5DF2\u9690\u85CF\uFF09";
export declare function parseObservedModels(logs: AgentLogLike[]): string[];
export declare function parseAgentThreadId(logs: AgentLogLike[]): string | undefined;
export declare function latestTranscriptItem(items: AgentTranscriptItem[]): AgentTranscriptItem | undefined;
export declare function transcriptItemGist(item: AgentTranscriptItem): string | undefined;
export declare function parseAgentTurns(logs: AgentLogLike[], options?: {
    baselineLogs?: AgentLogLike[];
    baseline?: AgentTokenUsageBaseline;
    terminalOutput?: boolean;
}): AgentTurn[];
export interface StdoutChunk {
    message: string;
    timestamp: string;
}
export interface SplitStdout {
    frames: StdoutChunk[];
    pending?: StdoutChunk;
}
export declare function splitStdout(message: string, timestamp: string): SplitStdout;
export declare const CODEX_FORK_FRAME_TYPE = "thread.forked";
export declare function codexStartedThreadId(stdout: string): string | undefined;
export declare function codexForkFrame(threadId: string, forkedFrom: string): string;
export declare function finalAssistantMessage(transcript: AgentTranscriptItem[]): string | undefined;
