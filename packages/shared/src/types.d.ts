import type { ProfileInjectionRecord } from "./project-profile.ts";
export type AgentName = "codex" | "claude" | "opencode" | "cursor";
export type ReviewScope = "diff" | "full";
export declare const MANUAL_REVIEW_RERUN_REASON = "manual_review_rerun";
export declare const REVIEW_RE_REQUESTED_RERUN_REASON = "review_re_requested";
export type TriggerType = "MR_ASSIGNED_REVIEW" | "MR_UPDATED_REVIEW" | "ISSUE_ASSIGNED_PLAN" | "ISSUE_PLAN_REVISED" | "MR_FIX_PLAN" | "MR_FIX_PLAN_REVISED" | "MR_FIX_PLAN_APPROVED_IMPLEMENTATION" | "MR_REVIEW_FOLLOWUP" | "MR_AUTO_FIX" | "ISSUE_PLAN_APPROVED_IMPLEMENTATION" | "ISSUE_PLANNED_IMPLEMENTATION" | "CI_REBASE" | "SLASH_REVIEW" | "SLASH_FIX" | "SLASH_BATCH" | "SESSION_OPEN" | "SESSION_CLOSE" | "SESSION_ASK" | "MR_REVIEW_VIEW" | "MR_REVIEW_VIEW_COMPARE" | "MR_REVIEW_VIEW_HOVER" | "PROFILE_HARVEST" | "PROFILE_DEPENDENCY_SCAN" | "PROFILE_CHANGE_NOTICE" | "SKILL_COMMAND";
export type TaskStatus = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED" | "BLOCKED_AUTH" | "SUPERSEDED" | "IGNORED" | "FAILED_POLICY" | "COMPLETED_WITH_POLICY_VIOLATION" | "BLOCKED_CREDENTIAL_SCOPE";
export type ReportStatus = "PENDING" | "SENDING" | "RETRY_SCHEDULED" | "REPORTED" | "FAILED_FINAL" | "SUPPRESSED";
export type StatusNoteState = "CREATING" | "CREATED" | "FAILED";
export type WorkerPhase = "PREPARING" | "EXECUTING" | "REPORTING";
export type LogStream = "stdout" | "stderr" | "system" | "gitlab";
export interface ProjectRef {
    id: number;
    pathWithNamespace: string;
    webUrl?: string;
    defaultBranch?: string;
}
export interface MergeRequestRef {
    iid: number;
    title?: string;
    sourceBranch: string;
    targetBranch: string;
    sourceProject?: ProjectRef;
    targetProject?: ProjectRef;
    webUrl?: string;
}
export interface IssueRef {
    iid: number;
    title?: string;
    description?: string;
    state?: string;
    webUrl?: string;
    labels?: string[];
}
export interface ActorIdentity {
    gitlabUserId?: number;
    username: string;
    name?: string;
    email?: string;
    avatarUrl?: string;
    profileUrl?: string;
}
export interface AxExecutionIdentity {
    task: {
        atespace: string;
        name: string;
    };
    executionId: string;
    requestHash: string;
    requestPath: string;
    directory: string;
}
export interface RunnerExecutionCheckpoint {
    backend: "ax";
    revision: number;
    execution: AxExecutionIdentity;
    phase: "prepared" | "starting" | "running" | "unconfirmed" | "exited";
    processId?: string;
    offsets: {
        stdout: number;
        stderr: number;
    };
    agentUsage?: {
        tokenPhase?: string;
        forkedFrom?: string;
        forkRecorded?: boolean;
    };
    exitCode?: number;
}
export interface Task {
    id: string;
    trigger: TriggerType;
    status: TaskStatus;
    project: ProjectRef;
    mergeRequest?: MergeRequestRef;
    issue?: IssueRef;
    agent: AgentName;
    command?: SlashCommand;
    dedupeKey: string;
    payload: unknown;
    triggerActor?: ActorIdentity;
    approvalActor?: ActorIdentity;
    headSha?: string;
    lastReviewedSha?: string;
    processAfter?: string;
    rerunReason?: string;
    awaitingActorOauthSince?: string;
    awaitingActorOauthUserId?: number;
    generation?: number;
    containerId?: string;
    workspacePath?: string;
    runnerExecution?: RunnerExecutionCheckpoint;
    createdAt: string;
    startedAt?: string;
    completedAt?: string;
    errorMessage?: string;
    reportStatus?: ReportStatus;
    reportAttempts?: number;
    nextReportAt?: string;
    lastReportError?: string;
    runOwner?: string;
    runClaimUntil?: string;
    workerPhase?: WorkerPhase;
    reportableGeneration?: number;
    reportableHeadSha?: string;
    reportDecisionAt?: string;
    statusNoteId?: string;
    statusNoteState?: StatusNoteState;
    promptComposition?: PromptComposition;
    feSkillsProbe?: FeSkillsProbe;
    reviewExtractionFunnel?: ReviewExtractionFunnel;
    reviewParseFailure?: ReviewParseFailure;
    authSource?: TaskAuthSource;
}
export type ProviderDegradedReason = "copilot_not_connected" | "proxy_token_unavailable" | "copilot_token_invalid" | "copilot_unreachable";
export type TaskAuthCredentialSource = "explicit" | "project" | "group" | "system";
export type TaskPreferenceSource = "explicit" | "project" | "group" | "user" | "system" | "deployment";
export declare function preferenceSourceLabel(source: TaskPreferenceSource): string;
export interface TaskPreferenceField {
    value: string;
    source: TaskPreferenceSource;
    ref?: string;
}
export interface TaskRunPreference {
    model?: TaskPreferenceField;
    effort?: TaskPreferenceField;
}
export declare function preferenceOriginSuffix(field: TaskPreferenceField | undefined): string;
export interface TaskAuthSource {
    actual: "copilot" | "default" | "custom";
    gateway?: "codex-apikey";
    requested?: "copilot" | "default";
    degradedReason?: ProviderDegradedReason;
    model?: string;
    nativeMethod?: "apiKey" | "oauth" | "unknown";
    credentialId?: string;
    ownerUsername?: string;
    label?: string;
    source?: TaskAuthCredentialSource;
    preference?: TaskRunPreference;
    preferenceDisabled?: boolean;
}
export type FeSkillsStatus = "available" | "degraded" | "unavailable";
export type FeSkillsCapability = "emit-ci-agent" | "fix-methodology";
export interface FeSkillsSkillRef {
    name: string;
    contentHash: string;
    capabilities?: FeSkillsCapability[];
}
export interface FeSkillsProbe {
    status: FeSkillsStatus;
    dir?: string;
    missing: string[];
    skills: FeSkillsSkillRef[];
    probeError?: string;
    probedAt: string;
}
export interface PromptComposition {
    blocks: Array<{
        id: string;
        hash: string;
    }>;
    promptHash: string;
    feSkillsSnapshotHit?: boolean;
    feSkillsStatus?: FeSkillsStatus;
    feSkillsSkills?: FeSkillsSkillRef[];
    skippedBlocks?: PromptSkippedBlock[];
    routedSkill?: RoutedSkillRecord;
    profile?: ProfileInjectionRecord;
}
export interface RoutedSkillRecord {
    role: string;
    kind?: "skill" | "text";
    skill: string;
    packageSha?: string;
    hasText?: boolean;
    outcome: "used" | "missing-capability" | "unavailable";
    detail?: string;
}
export interface PromptSkippedBlock {
    id: string;
    verdict: FeSkillsStatus;
    reason: string;
    ownedBy: string;
}
export interface ReviewExtractionFunnel {
    candidateBlocks: number;
    parsedBlocks: number;
    extractedComments: number;
}
export interface ReviewParseFailure {
    kind: "parse" | "schema" | "both";
    parseErrors: number;
    schemaErrors: number;
    rejectedComments?: number;
    details: ReviewParseFailureDetail[];
    detectedAt: string;
}
export interface ReviewParseFailureDetail {
    kind: "parse" | "schema";
    message: string;
    path?: string;
    rawPreview?: string;
}
export interface AgentLog {
    id: string;
    taskId: string;
    stream: LogStream;
    message: string;
    timestamp: string;
}
export interface AgentSession {
    id: string;
    taskId: string;
    agent: AgentName;
    status: "OPEN" | "CLOSED";
    containerId?: string;
    workspacePath?: string;
    attachTokenHash?: string;
    attachTokenUserId?: number;
    attachTokenExpiresAt?: string;
    gitlabUserId?: number;
    gitlabUsername?: string;
    expiresAt: string;
    createdAt: string;
}
export interface SkillSnapshot {
    id: string;
    taskId: string;
    name: string;
    source: "package" | "global" | "project" | "temporary-inline" | "temporary-path" | "temporary-url";
    contentHash: string;
    content: string;
    packageName?: string;
    packageSha?: string;
    role?: string;
    filePath?: string;
    createdAt: string;
}
export interface GitLabContextSnapshotBase {
    contextSnapshotId: string;
    taskId: string;
    trigger: TriggerType;
    selector: string;
    contextFetchedAt: string;
    integrationParametersDetected?: boolean;
    unavailableReason?: "api_error" | "permission_denied" | "not_found" | "budget_exhausted";
    maxItems: number;
    maxBytes: number;
    includedBytes: number;
    truncated: boolean;
    omittedItemCount: number;
    latestIncludedNoteId?: number | string;
    latestIncludedDiscussionId?: number | string;
    latestQueriedNoteId?: number | string;
    latestQueriedDiscussionId?: number | string;
    redaction: {
        applied: boolean;
        rules: string[];
    };
}
export interface GitLabNoteContext {
    id: number | string;
    orderKey: string;
    authorUsername?: string;
    authorIsBot: boolean;
    system: boolean;
    createdAt?: string;
    updatedAt?: string;
    body: string;
    redactedBodyHash: string;
    redacted: boolean;
}
export interface IssueContextSnapshot extends GitLabContextSnapshotBase {
    selector: "issue-plan";
    projectId?: number | string;
    issue: {
        iid: number;
        title: string;
        description: string;
        state: string;
        webUrl?: string;
        updatedAt?: string;
        labels?: string[];
    };
    notes: GitLabNoteContext[];
}
export interface GitLabDiscussionContext {
    id: number | string;
    notes: GitLabNoteContext[];
    resolved?: boolean;
    filePath?: string;
    line?: number;
}
export interface MergeRequestContextSnapshot extends GitLabContextSnapshotBase {
    selector: "mr-review" | "mr-status-note" | "mr-auto-fix";
    mergeRequest: {
        iid: number;
        title: string;
        description?: string;
        state: string;
        webUrl?: string;
        sourceBranch?: string;
        targetBranch?: string;
        headSha?: string;
    };
    discussions: GitLabDiscussionContext[];
    approvals?: {
        approvedBy: string[];
        approvalsRequired?: number;
    };
}
export type GitLabContextSnapshot = IssueContextSnapshot | MergeRequestContextSnapshot;
export type SlashHelpTopic = {
    command: "review" | "fix" | "batch" | "ci-rebase" | "ask" | "clear-context" | "cancel" | "help";
} | {
    command: "plan";
    action?: "status" | "revise" | "approve";
} | {
    command: "session";
    action?: "open" | "url" | "close";
} | {
    command: "unknown";
    query: string;
};
export type SlashCommand = {
    kind: "review";
    agent?: AgentName;
    scope: ReviewScope;
    integration?: boolean;
    instruction?: string;
} | {
    kind: "fix";
    instruction: string;
    inheritContext?: boolean;
    noPlan?: true;
    agent?: AgentName;
} | {
    kind: "batch";
    items: string[];
    raw: string;
    inheritContext?: boolean;
    noPlan?: true;
    agent?: AgentName;
} | {
    kind: "ci-rebase";
    inheritContext?: boolean;
    agent?: AgentName;
} | {
    kind: "session";
    action: "open" | "close" | "url";
    agent?: AgentName;
} | {
    kind: "ask";
    message: string;
    agent?: AgentName;
} | {
    kind: "plan";
    action: "approve" | "status" | "revise";
    feedback?: string;
    inheritContext?: boolean;
} | {
    kind: "help";
    topic?: SlashHelpTopic;
} | {
    kind: "cancel";
} | {
    kind: "clear_context";
    scope: "all" | "fix";
};
export interface GitLabUser {
    id?: number;
    username?: string;
    name?: string;
    email?: string;
    avatar_url?: string;
    web_url?: string;
}
export interface GitLabProjectPayload {
    id?: number;
    path_with_namespace: string;
    web_url?: string;
    default_branch?: string;
}
export interface GitLabMergeRequestPayload {
    iid: number;
    title?: string;
    state?: string;
    action?: string;
    source_branch: string;
    target_branch: string;
    source?: GitLabProjectPayload;
    target?: GitLabProjectPayload;
    source_project?: GitLabProjectPayload;
    source_project_id?: number;
    target_project?: GitLabProjectPayload;
    target_project_id?: number;
    url?: string;
    web_url?: string;
    author_id?: number;
    author?: GitLabUser;
    last_commit?: {
        id?: string;
        sha?: string;
    };
}
export interface GitLabIssuePayload {
    iid: number;
    title?: string;
    description?: string;
    state?: string;
    action?: string;
    url?: string;
    web_url?: string;
    labels?: GitLabLabelPayload[];
}
export interface GitLabLabelPayload {
    id?: number;
    title?: string;
    name?: string;
}
export interface GitLabWebhookPayload {
    object_kind?: string;
    event_type?: string;
    user?: GitLabUser;
    project?: GitLabProjectPayload;
    assignees?: GitLabUser[];
    reviewers?: GitLabUser[];
    labels?: GitLabLabelPayload[];
    merge_request?: GitLabMergeRequestPayload;
    issue?: GitLabIssuePayload;
    builds?: GitLabPipelineBuildPayload[];
    object_attributes?: Record<string, unknown>;
    changes?: Record<string, unknown>;
}
export interface GitLabPipelineBuildPayload {
    id?: number;
    name?: string;
    stage?: string;
    status?: string;
    web_url?: string;
}
