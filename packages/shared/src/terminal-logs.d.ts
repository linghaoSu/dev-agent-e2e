import { type AgentLogLike } from "./agent-transcript.ts";
export interface TerminalLogGroup<T extends AgentLogLike> {
    log: T;
    terminalChunks?: string[];
}
export declare function groupTerminalLogs<T extends AgentLogLike>(logs: readonly T[]): TerminalLogGroup<T>[];
