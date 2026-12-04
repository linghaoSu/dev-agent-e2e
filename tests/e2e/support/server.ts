import type { LogStream, Task } from "../../../packages/shared/src/types.ts";
import type { MergeRequestReviewViewRef, ProjectReviewViewSettings, ReviewViewScopeMode, ReviewViewResponse, } from "../../../packages/shared/src/review-view.ts";
import type { AgentTokenUsageSummary } from "../../../packages/shared/src/agent-transcript.ts";
export interface E2eServerClientOptions {
    baseUrl: string;
}
export interface TaskListFilter {
    mergeRequestIid?: number;
    issueIid?: number;
    trigger?: string | string[];
    excludeIds?: ReadonlySet<string>;
}
export interface AgentLogRow {
    stream: LogStream;
    message: string;
    timestamp: string;
}
export interface TaskEnvelope {
    task: Task;
    logs: AgentLogRow[];
    tokenUsage?: AgentTokenUsageSummary;
}
export interface ApprovalItem {
    id: string;
    type: "issue" | "merge_request";
    approvalStatus: string;
    task: Task;
    target: {
        iid?: number;
        kind: string;
        title?: string;
        webUrl?: string;
    };
    links: {
        plannotatorUrl?: string;
        plannotatorPending: boolean;
        planArchiveUrl: string;
        gitlabTargetUrl?: string;
    };
}
export interface WaitForTaskOptions {
    until: string[];
    failOn?: string[];
    timeoutMs?: number;
    pollMs?: number;
    label?: string;
    excludeIds?: ReadonlySet<string>;
}
const DEFAULT_FAIL_ON = ["FAILED", "CANCELLED", "FAILED_POLICY", "IGNORED"];
export class E2eServerClient {
    constructor(private readonly options: E2eServerClientOptions) { }
    private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
        const response = await fetch(`${this.options.baseUrl}${path}`, {
            method,
            headers: {
                ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
            },
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        if (!response.ok) {
            const text = await response.text().catch(() => "");
            throw new Error(`e2e server API ${method} ${path} failed: ${response.status} ${response.statusText} ${text}`);
        }
        return (await response.json()) as T;
    }
    async listTasks(filter: TaskListFilter = {}): Promise<Task[]> {
        const { tasks } = await this.request<{
            tasks: Task[];
        }>("GET", "/api/tasks");
        return tasks.filter((task) => {
            if (filter.mergeRequestIid !== undefined && task.mergeRequest?.iid !== filter.mergeRequestIid)
                return false;
            if (filter.issueIid !== undefined && task.issue?.iid !== filter.issueIid)
                return false;
            if (filter.trigger !== undefined) {
                const triggers = Array.isArray(filter.trigger) ? filter.trigger : [filter.trigger];
                if (!triggers.includes(task.trigger))
                    return false;
            }
            if (filter.excludeIds !== undefined && filter.excludeIds.has(task.id))
                return false;
            return true;
        });
    }
    async snapshotTaskIds(filter: TaskListFilter = {}): Promise<Set<string>> {
        const tasks = await this.listTasks(filter);
        return new Set(tasks.map((task) => task.id));
    }
    async getTask(taskId: string): Promise<Task> {
        const { task } = await this.request<{
            task: Task;
        }>("GET", `/api/tasks/${encodeURIComponent(taskId)}`);
        return task;
    }
    async getTaskLogs(taskId: string): Promise<Array<{
        stream: string;
        message: string;
        timestamp: string;
    }>> {
        const { logs } = await this.request<{
            logs: Array<{
                stream: string;
                message: string;
                timestamp: string;
            }>;
        }>("GET", `/api/tasks/${encodeURIComponent(taskId)}/logs`);
        return logs;
    }
    async getTaskEnvelope(taskId: string): Promise<TaskEnvelope> {
        return this.request<TaskEnvelope>("GET", `/api/tasks/${encodeURIComponent(taskId)}`);
    }
    async getReviewView(viewId: string): Promise<ReviewViewResponse> {
        return this.request<ReviewViewResponse>("GET", `/api/review-views/${encodeURIComponent(viewId)}`);
    }
    async getMergeRequestReviewView(projectId: number, mergeRequestIid: number): Promise<MergeRequestReviewViewRef> {
        return this.request<MergeRequestReviewViewRef>("GET", `/api/merge-requests/${encodeURIComponent(String(projectId))}/${encodeURIComponent(String(mergeRequestIid))}/review-view`);
    }
    async setProjectReviewView(projectId: number, mode: ReviewViewScopeMode): Promise<ProjectReviewViewSettings> {
        return this.request<ProjectReviewViewSettings>("PUT", `/api/projects/${encodeURIComponent(String(projectId))}/review-view`, { mode });
    }
    async setProjectReviewViewTiming(projectId: number, timing: "inherit" | "immediate" | "on_open"): Promise<ProjectReviewViewSettings> {
        return this.request<ProjectReviewViewSettings>("PUT", `/api/projects/${encodeURIComponent(String(projectId))}/review-view/timing`, { timing });
    }
    async regenerateReviewView(viewId: string): Promise<{
        status: number;
        body: Record<string, unknown>;
    }> {
        const response = await fetch(`${this.options.baseUrl}/api/review-views/${encodeURIComponent(viewId)}/regenerate`, { method: "POST" });
        const text = await response.text();
        let body: Record<string, unknown>;
        try {
            body = JSON.parse(text) as Record<string, unknown>;
        }
        catch {
            body = { raw: text };
        }
        return { status: response.status, body };
    }
    async listApprovals(): Promise<ApprovalItem[]> {
        const { approvals } = await this.request<{
            approvals: ApprovalItem[];
        }>("GET", "/api/approvals");
        return approvals;
    }
    async waitForTask(matcher: (task: Task) => boolean, options: WaitForTaskOptions): Promise<Task> {
        const timeoutMs = options.timeoutMs ?? 120000;
        const pollMs = options.pollMs ?? 2000;
        const failOn = options.failOn ?? DEFAULT_FAIL_ON;
        const label = options.label ?? "task";
        const deadline = Date.now() + timeoutMs;
        let lastSeen: Task | undefined;
        while (Date.now() < deadline) {
            const tasks = await this.listTasks({ excludeIds: options.excludeIds });
            const candidate = tasks.find(matcher);
            if (candidate) {
                lastSeen = candidate;
                if (options.until.includes(candidate.status)) {
                    return candidate;
                }
                if (failOn.includes(candidate.status)) {
                    const logs = await this.getTaskLogs(candidate.id).catch(() => []);
                    const logTail = logs.slice(-20).map((log) => `[${log.stream}] ${log.message}`).join("\n");
                    throw new Error(`waitForTask(${label}): task ${candidate.id} reached unexpected terminal status ` +
                        `${candidate.status} (expected one of ${options.until.join(", ")}).\n` +
                        `errorMessage=${candidate.errorMessage ?? "<none>"}\nrecent logs:\n${logTail}`);
                }
            }
            await sleep(pollMs);
        }
        throw new Error(`waitForTask(${label}): timed out after ${timeoutMs}ms waiting for a task reaching status ` +
            `${options.until.join(", ")}. Last matching task seen: ${lastSeen ? `${lastSeen.id} (status=${lastSeen.status})` : "<none>"}${await this.timeoutDiagnostics(lastSeen)}`);
    }
    private async timeoutDiagnostics(lastSeen: Task | undefined): Promise<string> {
        if (!lastSeen)
            return "";
        try {
            const logs = await this.getTaskLogs(lastSeen.id);
            const logTail = logs.slice(-20).map((log) => `[${log.stream}] ${log.message}`).join("\n");
            return `\nerrorMessage=${lastSeen.errorMessage ?? "<none>"}\nrecent logs for last-seen task:\n${logTail}`;
        }
        catch (error) {
            return `\n(failed to fetch diagnostic logs for last-seen task: ${error instanceof Error ? error.message : String(error)})`;
        }
    }
    async waitForNewTask(snapshot: ReadonlySet<string>, matcher: (task: Task) => boolean, options: WaitForTaskOptions): Promise<Task> {
        return this.waitForTask(matcher, { ...options, excludeIds: snapshot });
    }
    async waitForApprovalReady(matcher: (approval: ApprovalItem) => boolean, options: {
        timeoutMs?: number;
        pollMs?: number;
        label?: string;
    } = {}): Promise<ApprovalItem> {
        const timeoutMs = options.timeoutMs ?? 120000;
        const pollMs = options.pollMs ?? 2000;
        const label = options.label ?? "approval";
        const deadline = Date.now() + timeoutMs;
        let lastSeen: ApprovalItem | undefined;
        while (Date.now() < deadline) {
            const approvals = await this.listApprovals();
            const candidate = approvals.find(matcher);
            if (candidate) {
                lastSeen = candidate;
                if (candidate.approvalStatus === "PENDING" &&
                    !candidate.links.plannotatorPending &&
                    candidate.links.plannotatorUrl !== undefined) {
                    return candidate;
                }
            }
            await sleep(pollMs);
        }
        throw new Error(`waitForApprovalReady(${label}): timed out after ${timeoutMs}ms. Last matching approval seen: ${lastSeen
            ? `${lastSeen.id} (approvalStatus=${lastSeen.approvalStatus}, plannotatorPending=${lastSeen.links.plannotatorPending})`
            : "<none>"}`);
    }
}
function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
