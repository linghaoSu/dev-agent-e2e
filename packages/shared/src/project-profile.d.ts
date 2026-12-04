import type { PromptSegment } from "./prompt-layers.ts";
import type { TriggerType } from "./types.ts";
export declare const PROFILE_RULE_STATUSES: readonly ["candidate", "active", "disabled", "rejected", "expired"];
export type ProfileRuleStatus = (typeof PROFILE_RULE_STATUSES)[number];
export declare const PROFILE_RULE_CATEGORIES: readonly ["correctness", "security", "compat", "performance", "test", "style", "arch", "fix-style"];
export type ProfileRuleCategory = (typeof PROFILE_RULE_CATEGORIES)[number];
export declare const PROFILE_RULE_STRENGTHS: readonly ["must", "should", "avoid"];
export type ProfileRuleStrength = (typeof PROFILE_RULE_STRENGTHS)[number];
export declare const PROFILE_RULE_TRIGGERS: readonly ["review", "fix", "plan"];
export type ProfileRuleTrigger = (typeof PROFILE_RULE_TRIGGERS)[number];
export declare const PROFILE_RULE_ORIGINS: readonly ["manual", "harvest_comment", "harvest_finding", "harvest_fix", "calibration"];
export type ProfileRuleOrigin = (typeof PROFILE_RULE_ORIGINS)[number];
export declare const PROFILE_EVIDENCE_KINDS: readonly ["manual", "mr_note", "finding_outcome", "fix_rewrite"];
export type ProfileEvidenceKind = (typeof PROFILE_EVIDENCE_KINDS)[number];
export type ProfileScopeKind = "project" | "group";
export interface ProfileScope {
    scopeKind: ProfileScopeKind;
    scopeRef: string;
}
export declare const PROFILE_RULE_LIMITS: {
    readonly title: 60;
    readonly body: 600;
    readonly why: 200;
    readonly example: 1500;
    readonly pathGlobs: 10;
    readonly pathGlob: 200;
    readonly languages: 10;
    readonly language: 20;
    readonly statusNote: 200;
};
export interface ProfileRuleExamples {
    bad?: string;
    good?: string;
}
export interface ProfileRuleEvidence {
    id: string;
    kind: ProfileEvidenceKind;
    mergeRequestIid?: number;
    url?: string;
    quote?: string;
    authorUsername?: string;
    observedAt: string;
    backfill?: true;
}
export interface ProfileRuleContent {
    title: string;
    body: string;
    why?: string;
    category: ProfileRuleCategory;
    strength: ProfileRuleStrength;
    pathGlobs: string[];
    languages: string[];
    triggers: ProfileRuleTrigger[];
    examples: ProfileRuleExamples;
    pinned: boolean;
}
export interface ProfileRule extends ProfileRuleContent, ProfileScope {
    id: string;
    seq: number;
    status: ProfileRuleStatus;
    origin: ProfileRuleOrigin;
    version: number;
    mergedIntoSeq?: number;
    confidence?: number;
    injectCount: number;
    lastInjectedAt?: string;
    citeCount: number;
    lastCitedAt?: string;
    createdByUsername?: string;
    confirmedByUsername?: string;
    confirmedAt?: string;
    statusNote?: string;
    promotionDueAt?: string;
    staleSince?: string;
    acceptCount: number;
    rejectCount: number;
    evidence: ProfileRuleEvidence[];
    createdAt: string;
    updatedAt: string;
}
export interface ProfileSettings {
    injectTokenBudget: number;
    injectMaxRules: number;
    citeFooter: boolean;
    promotionPolicy: ProfilePromotionPolicy;
    promotionThreshold: number;
    promotionDelayDays: number;
    negativeAutoDisable: boolean;
    negativeDisableThreshold: number;
    negativeDisableRate: number;
    outputFilterEnabled: boolean;
    outputFilterThreshold: number;
    embeddingCredentialId?: string;
    embeddingModel?: string;
    updatedAt?: string;
}
export declare const PROFILE_PROMOTION_POLICIES: readonly ["manual", "threshold", "auto"];
export type ProfilePromotionPolicy = (typeof PROFILE_PROMOTION_POLICIES)[number];
export declare const DEFAULT_PROFILE_SETTINGS: Readonly<ProfileSettings>;
export declare const PROFILE_SETTINGS_LIMITS: {
    readonly injectTokenBudget: {
        readonly min: 200;
        readonly max: 6000;
    };
    readonly injectMaxRules: {
        readonly min: 1;
        readonly max: 50;
    };
    readonly promotionThreshold: {
        readonly min: 2;
        readonly max: 20;
    };
    readonly promotionDelayDays: {
        readonly min: 0;
        readonly max: 30;
    };
    readonly negativeDisableThreshold: {
        readonly min: 2;
        readonly max: 50;
    };
    readonly negativeDisableRate: {
        readonly min: 0.5;
        readonly max: 1;
    };
    readonly outputFilterThreshold: {
        readonly min: 0.75;
        readonly max: 0.97;
    };
};
export declare const FINDING_OUTCOMES: readonly ["accepted", "rejected", "ignored"];
export type FindingOutcomeKind = (typeof FINDING_OUTCOMES)[number];
export declare const FINDING_OUTCOME_SIGNALS: readonly ["fixed", "resolved_unchanged", "replied_disagree", "open_at_merge"];
export type FindingOutcomeSignal = (typeof FINDING_OUTCOME_SIGNALS)[number];
export interface FindingOutcomeRecord {
    id: string;
    projectId: number;
    mergeRequestIid: number;
    reviewTaskId: string;
    findingIndex: number;
    discussionId?: string;
    category?: string;
    severity?: string;
    path?: string;
    line?: number;
    excerpt?: string;
    ruleSeqs?: number[];
    outcome: FindingOutcomeKind;
    signal: FindingOutcomeSignal;
    decidedAt: string;
    harvestTaskId?: string;
    createdAt: string;
}
export declare const PROFILE_HARVEST_PAUSED_REASONS: readonly ["consecutive_failures", "monthly_cap"];
export type ProfileHarvestPausedReason = (typeof PROFILE_HARVEST_PAUSED_REASONS)[number];
export interface ProfileHarvestStateRecord {
    projectId: number;
    enabled: boolean;
    cursorAt?: string;
    cursorIid?: number;
    lastTaskId?: string;
    lastRunAt?: string;
    nextRunAt?: string;
    lastManualAt?: string;
    monthTokens: number;
    monthKey?: string;
    monthlyTokenCap: number;
    runInputTokenCap: number;
    modelOverride?: {
        agent?: string;
        model?: string;
    };
    consecutiveFailures: number;
    pausedReason?: ProfileHarvestPausedReason;
    lastError?: string;
    updatedByUserId?: number;
    coveredFromAt?: string;
    createdAt?: string;
    updatedAt?: string;
}
export declare function defaultProfileHarvestState(projectId: number): ProfileHarvestStateRecord;
export declare const PROFILE_HARVEST_LIMITS: {
    readonly monthlyTokenCap: {
        readonly min: 10000;
        readonly max: 100000000;
    };
    readonly runInputTokenCap: {
        readonly min: 5000;
        readonly max: 500000;
    };
};
export interface ProfileHarvestSettingsPatch {
    enabled?: boolean;
    monthlyTokenCap?: number;
    runInputTokenCap?: number;
    modelOverride?: {
        agent?: string;
        model?: string;
    } | null;
}
export interface ProfileHarvestResult {
    mergeRequests: number;
    outcomes: number;
    candidatesCreated: number;
    evidenceAdded: number;
    revived: number;
    activated: number;
    disabled: number;
    agentRan: boolean;
    tokens: number;
    droppedEntries?: number;
    truncated?: boolean;
    notes?: string[];
}
export declare const PROFILE_HARVEST_RESULT_KEY = "profileHarvestResult";
export interface ProfileHarvestRunSummary {
    taskId: string;
    status: string;
    createdAt: string;
    completedAt?: string;
    manual: boolean;
    errorMessage?: string;
    result?: ProfileHarvestResult;
}
export interface ProfileHarvestView {
    projectId: number;
    state: ProfileHarvestStateRecord;
    role: ProfileRole;
    schedulerEnabled: boolean;
    manualAvailableAt?: string;
    runs: ProfileHarvestRunSummary[];
    outcomeCounts: {
        accepted: number;
        rejected: number;
        ignored: number;
        since: string;
    };
    effectiveAgent?: ProfileHarvestEffectiveAgent;
}
export type ProfileTaskAgentSource = "explicit" | "project" | "group" | "system" | "deployment";
export interface ProfileHarvestEffectiveAgent {
    agent: string;
    source: ProfileTaskAgentSource;
    ref?: string;
}
export interface ProfileFalsePositiveGroup {
    category: string;
    severity: string;
    accepted: number;
    rejected: number;
    ignored: number;
    rate: number | null;
    mergeRequestIids: number[];
}
export interface ProfileOutcomeStatsView {
    projectId: number;
    since: string;
    groups: ProfileFalsePositiveGroup[];
    rules: Array<{
        seq: number;
        title: string;
        status: ProfileRuleStatus;
        acceptCount: number;
        rejectCount: number;
        acceptRate: number | null;
        staleSince?: string;
    }>;
}
export declare const DEFAULT_PROFILE_EMBEDDING_MODEL = "text-embedding-3-small";
export declare const PROFILE_EMBEDDING_MIN_WEIGHT = 0.25;
export declare const PROFILE_FILTER_OVERRIDE_WARN_RATE = 0.2;
export declare const PROFILE_EMBEDDING_TOKEN_PHASE = "profile_embedding";
export declare const PROFILE_OUTPUT_FILTER_RESULT_KEY = "profileOutputFilter";
export declare const PROFILE_EMBEDDING_SOURCE_KINDS: readonly ["rejected_finding", "avoid_rule"];
export type ProfileEmbeddingSourceKind = (typeof PROFILE_EMBEDDING_SOURCE_KINDS)[number];
export type ProfileEmbeddingReadiness = "ready" | "extension_missing" | "error" | "unavailable";
export interface ProfileFilteredSample {
    kind: ProfileEmbeddingSourceKind;
    id: string;
    text: string;
    url?: string;
    label?: string;
}
export interface ProfileFilteredFinding {
    index: number;
    title: string;
    body: string;
    path?: string;
    line?: number;
    category?: string;
    severity?: string;
    similarity: number;
    sample: ProfileFilteredSample;
    overriddenBy?: {
        username?: string;
        at: string;
        noteUrl?: string;
    };
}
export interface ProfileOutputFilterResult {
    at: string;
    model?: string;
    threshold?: number;
    checked: number;
    filteredFindings: ProfileFilteredFinding[];
    error?: string;
}
export interface ProfileEmbeddingCredentialOption {
    id: string;
    label: string;
    method: string;
    ownerUsername: string;
    source: "own" | "project" | "group" | "system";
    reviewCredential?: true;
    disabledReason?: string;
}
export interface ProfileEmbeddingOptions {
    credentials: ProfileEmbeddingCredentialOption[];
    defaultCredentialId?: string;
    credentialId?: string;
    models: Array<{
        id: string;
        name?: string;
    }>;
    modelsError?: string;
    defaultModel: string;
}
export interface ProfileEmbeddingSampleView {
    id: string;
    kind: ProfileEmbeddingSourceKind;
    sourceId: string;
    text: string;
    label?: string;
    url?: string;
    model: string;
    weight: number;
    hits30d: number;
}
export interface ProfileOutputFilterView {
    projectId: number;
    role: ProfileRole;
    readiness: ProfileEmbeddingReadiness;
    readinessDetail?: string;
    enabled: boolean;
    threshold: number;
    embeddingCredentialId?: string;
    embeddingModel?: string;
    effectiveCredential?: {
        id: string;
        label: string;
        method: string;
    };
    effectiveModel: string;
    since: string;
    filtered30d: number;
    restored30d: number;
    overrideRate: number | null;
    sampleCount: number;
    samples: ProfileEmbeddingSampleView[];
    lastFailure?: {
        at: string;
        taskId: string;
        message: string;
    };
}
export interface ReviewViewProfileFiltered {
    taskId: string;
    projectId: number;
    findings: ProfileFilteredFinding[];
    canRestore: boolean;
}
export declare function profileRulesLookSimilar(a: Pick<ProfileRuleContent, "title" | "category" | "pathGlobs">, b: Pick<ProfileRuleContent, "title" | "category" | "pathGlobs">): boolean;
export declare function profileIndependentSignalCount(evidence: ReadonlyArray<Pick<ProfileRuleEvidence, "mergeRequestIid" | "backfill">>): number;
export declare const PROFILE_REVIVED_NOTE_PATTERN: RegExp;
export declare function isRevivedProfileRule(rule: Pick<ProfileRule, "statusNote">): boolean;
export declare function profileAutoPromotedNote(signals: number): string;
export declare function profileAutoPromotedSignals(rule: Pick<ProfileRule, "statusNote">): number | undefined;
export declare const PROFILE_AUTO_DISABLED_SUFFIX = "\u7CFB\u7EDF\u81EA\u52A8\u505C\u7528";
export declare function isAutoDisabledProfileRule(rule: Pick<ProfileRule, "status" | "statusNote">): boolean;
export declare function profileTitleTokens(title: string): Set<string>;
export type ProfileRole = "maintainer" | "developer" | "reporter";
export interface ProjectProfileView extends ProfileScope {
    projectId: number;
    projectPath?: string;
    settings: ProfileSettings;
    rules: ProfileRule[];
    role: ProfileRole;
    actingAsSystemManager?: true;
}
export interface ProfileMergeRequestSummary {
    iid: number;
    title: string;
    state: string;
    updatedAt?: string;
    webUrl?: string;
}
export interface ProfileMergeRequestPaths {
    iid: number;
    paths: string[];
    truncated: boolean;
}
export type ProfileRuleAction = {
    action: "confirm";
    version: number;
} | {
    action: "reject";
    note?: string;
} | {
    action: "disable";
    note?: string;
} | {
    action: "enable";
} | {
    action: "restore";
} | {
    action: "merge";
    intoSeq: number;
};
export declare const PROFILE_RULE_ID_PREFIX = "P-";
export declare const profileRuleId: (seq: number) => string;
export declare function estimateProfileTokens(text: string): number;
export declare function profileLanguageOf(path: string): string;
export declare const PROFILE_PREAMBLE: string;
type RenderableRule = Pick<ProfileRule, "seq" | "strength" | "pathGlobs" | "title" | "body" | "why" | "examples">;
export declare function renderProfileRule(rule: RenderableRule, withExamples: boolean): string;
export declare function profileRuleMatchesPath(rule: Pick<ProfileRule, "pathGlobs" | "languages">, path: string): boolean;
export interface ProfileSelectedRule<R extends ProfileRule = ProfileRule> {
    rule: R;
    matchedPaths: string[];
    matchedGlobs: string[];
    tokens: number;
    withExamples: boolean;
}
export interface ProfileOmittedRule<R extends ProfileRule = ProfileRule> {
    rule: R;
    reason: "budget" | "max_rules";
    tokens: number;
}
export interface ProfileSelection<R extends ProfileRule = ProfileRule> {
    selected: Array<ProfileSelectedRule<R>>;
    omitted: Array<ProfileOmittedRule<R>>;
    unmatched: R[];
    usedTokens: number;
    budget: number;
    maxRules: number;
}
export declare function selectProfileRules<R extends ProfileRule>(input: {
    rules: readonly R[];
    paths: readonly string[];
    trigger: ProfileRuleTrigger;
    budget: number;
    maxRules: number;
}): ProfileSelection<R>;
export declare function renderProfileBlock(selection: Pick<ProfileSelection, "selected" | "omitted">): string;
export declare function profileTriggerOf(trigger: TriggerType): ProfileRuleTrigger | undefined;
export declare function profileCiteFooter(seqs: readonly number[]): string;
export interface ProfileInjectionRecord {
    injected: Array<{
        seq: number;
        id: string;
        version: number;
    }>;
    omitted: Array<{
        seq: number;
        reason: "budget" | "max_rules";
    }>;
    usedTokens: number;
}
export interface ProfilePromptPreview {
    trigger: ProfileRuleTrigger;
    sampleTrigger: TriggerType;
    injectedSeqs: number[];
    usedTokens: number;
    budget: number;
    chars: number;
    segments: PromptSegment[];
}
export declare const PROFILE_BACKFILL_STATUSES: readonly ["running", "paused", "completed"];
export type ProfileBackfillStatus = (typeof PROFILE_BACKFILL_STATUSES)[number];
export declare const PROFILE_BACKFILL_PAUSED_REASONS: readonly ["user", "budget", "failures", "interrupted"];
export type ProfileBackfillPausedReason = (typeof PROFILE_BACKFILL_PAUSED_REASONS)[number];
export declare const PROFILE_BACKFILL_MAX_MERGE_REQUESTS = 5000;
export declare const PROFILE_BACKFILL_MIN_BUDGET = 200000;
export interface ProfileBackfillMergeRequest {
    iid: number;
    state: "merged" | "closed";
    endedAt: string;
    headSha?: string;
    title: string;
    notes: number;
    reviewed: boolean;
}
export interface ProfileBackfillRecord {
    projectId: number;
    status: ProfileBackfillStatus;
    pausedReason?: ProfileBackfillPausedReason;
    rangeFrom: string;
    rangeTo: string;
    mergeRequests: ProfileBackfillMergeRequest[];
    total: number;
    cursorIndex: number;
    skippedIids: number[];
    tokenBudget: number;
    tokensUsed: number;
    outcomesWritten: number;
    candidatesCreated: number;
    evidenceAdded: number;
    batches: number;
    currentTaskId?: string;
    nextBatchAt?: string;
    consecutiveFailures: number;
    lastError?: string;
    stuckIid?: number;
    startedByUserId?: number;
    startedByUsername?: string;
    pausedByUsername?: string;
    pausedAt?: string;
    startedAt: string;
    completedAt?: string;
    updatedAt: string;
}
export type ProfileBackfillSummary = Omit<ProfileBackfillRecord, "mergeRequests">;
export interface ProfileBackfillView {
    projectId: number;
    role: ProfileRole;
    firstTaskAt?: string;
    backfill?: ProfileBackfillSummary;
    defaultBudget: number;
    maxBudget: number;
}
export interface ProfileBackfillEstimate {
    rangeFrom: string;
    rangeTo: string;
    total: number;
    reviewed: number;
    withNotes: number;
    empty: number;
    cappedFrom?: string;
    reviewTasksRetainedFrom?: string;
    perMergeRequestTokens: number;
    perMergeRequestSource: "history" | "default";
    estimatedTokens: {
        low: number;
        high: number;
    };
    estimatedBatches: number;
    suggestedBudget: number;
    maxBudget: number;
}
export {};
