import type { AgentName } from "./types.ts";
import type { ReviewViewProfileFiltered } from "./project-profile.ts";
export interface DiffSnapshot {
    baseSha: string;
    startSha: string;
    headSha: string;
    files: DiffFile[];
    truncated: boolean;
    commits?: ReviewViewCommit[];
    commitsTruncated?: boolean;
    lineage?: ReviewViewLineage;
    findingTrack?: ReviewViewFindingTrack;
}
export type ReviewViewFindingFate = "persists" | "moved" | "maybe_resolved" | "not_reported";
export interface ReviewViewFindingTrack {
    fromViewId: string;
    fromHeadSha: string;
    items: Array<{
        title: string;
        severity?: string;
        category?: string;
        excerpt: string;
        was: {
            path: string;
            line: number;
        };
        at?: {
            path: string;
            line: number;
        };
        fate: ReviewViewFindingFate;
        noteUrl?: string;
    }>;
}
export interface ReviewViewLineage {
    fromViewId: string;
    fromHeadSha: string;
    same: Record<string, string>;
    changedFrom: Record<string, string[]>;
    heads: string[];
}
export interface ReviewViewViewerCarry {
    fromViewId: string;
    fromHeadSha: string;
    changedSinceSeen: string[];
    carried: number;
}
export interface ReviewViewCommit {
    sha: string;
    parentSha: string | null;
    title: string;
    authorName: string;
    authoredAt: string;
    additions: number;
    deletions: number;
    files: number;
    merge: boolean;
}
export type ReviewViewDiffLineEntry = {
    hunkId: string;
    index: number;
} | null | "undone";
export type ReviewViewDiffLineMap = Record<string, ReviewViewDiffLineEntry[]>;
export type ReviewViewDiffResponse = {
    status: "PENDING";
} | {
    status: "FAILED";
    error: string;
} | {
    status: "READY";
    fromSha: string;
    toSha: string;
    diff: DiffSnapshot;
    map: ReviewViewDiffLineMap;
    changedLines: Record<string, number>;
    diffLinesOmitted?: boolean;
};
export type DiffFileChange = "added" | "deleted" | "renamed" | "modified";
export interface DiffFile {
    fileId: string;
    oldPath: string | null;
    newPath: string | null;
    change: DiffFileChange;
    binary: boolean;
    generated: boolean;
    generatedBy?: DiffFileGeneratedReason;
    ignoredBy?: DiffFileIgnoreRule;
    additions: number;
    deletions: number;
    hunks: DiffHunk[];
    truncated: boolean;
    oldLineCount: number | null;
    newLineCount: number | null;
    newSameAsHead?: boolean;
    oldSameAsBase?: boolean;
}
export type DiffFileGeneratedReason = "rename" | "lockfile" | "glob" | "linguistGenerated" | "gitlabGenerated" | "gitlab" | "ignoreRule";
export declare function generatedReasonText(file: Pick<DiffFile, "generated" | "generatedBy" | "ignoredBy">): string | null;
export interface DiffHunk {
    hunkId: string;
    oldStart: number;
    oldLines: number;
    newStart: number;
    newLines: number;
    header: string;
    lines?: DiffLine[];
    trivia?: DiffHunkTrivia;
    movedFrom?: HunkRef[];
    movedTo?: HunkRef[];
    movedLines?: number;
    wrap?: DiffHunkWrap;
}
export interface DiffHunkWrap {
    reindentedLines: number;
    changedLines: number;
}
export declare function hunkLines(hunk: Pick<DiffHunk, "lines">): DiffLine[];
export type DiffHunkTrivia = "whitespace" | "format" | "moved" | "wrap";
export interface HunkRef {
    hunkId: string;
    line: number;
    side: "old" | "new";
}
export interface DiffLine {
    kind: "context" | "add" | "del";
    oldLine?: number;
    newLine?: number;
    text: string;
    moved?: HunkRef;
    reindent?: true;
    reindentPair?: number;
}
export declare const DEFAULT_TRIVIA_MAX_CHANGED_LINES = 20;
export declare const DEFAULT_TRIVIA_EXTENSIONS: readonly string[];
export declare const DEFAULT_TRIVIA_MAX_FILE_BYTES: number;
export declare function triviaEligible(path: string | null, extensions: readonly string[]): boolean;
export interface DiffTriviaSummary {
    mostlyTrivia: boolean;
    whitespace: number;
    format: number;
    moved: number;
    wrap: number;
    explainedLines: number;
    changedLines: number;
    unknownFiles: number;
    maxChangedLines: number;
}
export declare function summarizeDiffTrivia(files: DiffFile[], maxChangedLines: number, extensions?: readonly string[]): DiffTriviaSummary;
export interface DiffManifest {
    baseSha: string;
    headSha: string;
    truncated: boolean;
    files: Array<Pick<DiffFile, "fileId" | "oldPath" | "newPath" | "change" | "generated"> & {
        hunks: Array<Omit<DiffHunk, "lines">>;
    }>;
}
export interface ReviewView {
    schemaVersion: 1;
    batch: {
        title: string;
        summary: string;
    };
    units: ReviewUnit[];
    evidence: Evidence[];
    readingOrder?: string[];
    intent?: string;
    splitRationale?: string;
}
export type UnitRole = "core" | "wiring" | "mechanical";
export declare const UNIT_ROLES: readonly UnitRole[];
export type UnitRiskKind = "subtle" | "breaking" | "race" | "perf";
export interface UnitRisk {
    kind: UnitRiskKind;
    note: string;
    evidenceIds: string[];
}
export interface UnitTrace {
    input: string;
    steps: Array<{
        before?: string;
        after?: string;
        diverges?: true;
    }>;
    evidenceId: string;
}
export type ReviewTier = "human" | "suggested" | "agentic" | "static";
export type SelfAssessmentLevel = "clean" | "concern" | "defect";
export declare const SELF_ASSESSMENT_LEVELS: readonly SelfAssessmentLevel[];
export declare const SELF_ASSESSMENT_LABELS: Record<SelfAssessmentLevel, string>;
export interface UnitSelfAssessment {
    level: SelfAssessmentLevel;
    reason: string;
    evidenceIds: string[];
    adjusted?: {
        from: SelfAssessmentLevel | null;
        reasons: string[];
    };
}
export interface ReviewUnit {
    unitId: string;
    title: string;
    tier: ReviewTier;
    tierReason: string;
    selfAssessment?: UnitSelfAssessment;
    hunkIds: string[];
    narrative: {
        facts: RichText;
        briefed: RichText;
        explained: RichText;
        guided: RichText;
    };
    flow?: ChangeFlow;
    keyLines: KeyLine[];
    criteria?: AcceptanceCriteria;
    blastRadius: BlastItem[];
    conflicts: IntentConflict[];
    suggestion: UnitSuggestion;
    role?: UnitRole;
    dependsOn?: string[];
    fileIds?: string[];
    trace?: UnitTrace;
    pseudocode?: string;
    risks?: UnitRisk[];
}
export type RichText = Array<{
    text: string;
    evidenceId?: string;
    cites?: string[];
}>;
export interface ChangeFlow {
    subject: string;
    anchor?: {
        path: string;
        startLine: number;
        endLine: number;
    };
    before: FlowStep[];
    after: FlowStep[];
}
export interface FlowStep {
    label: string;
    tone: "normal" | "error" | "result";
    edge?: string;
    repeat?: number;
}
export interface KeyLine {
    path: string;
    line: number;
    code: string;
    note: string;
}
export interface AcceptanceCriteria {
    source: {
        kind: "issue";
        iid: number;
        title: string;
    };
    items: CriterionItem[];
}
export type CriterionStatus = "done" | "not_done" | "no_evidence";
export interface CriterionItem {
    text: string;
    status: CriterionStatus;
    detail: string;
    evidenceIds: string[];
}
export interface BlastItem {
    title: string;
    detail: string;
    level: "info" | "warn" | "risk";
    evidenceIds: string[];
    upstreamImpact?: {
        changeSetId: string;
        changeIds: string[];
    };
}
export interface IntentConflict {
    conflictId: string;
    title: string;
    anchor: {
        path: string;
        line: number;
    };
    sides: [ConflictSide, ConflictSide];
    current: 0 | 1 | null;
    note: string;
}
export interface ConflictSide {
    label: string;
    statement: string;
    evidenceId: string;
}
export type SuggestionVerdict = "approve" | "request_changes" | "needs_decision";
export interface UnitSuggestion {
    verdict: SuggestionVerdict;
    items: SuggestionItem[];
    findingIndexes: number[];
}
export interface SuggestionItem {
    itemId: string;
    text: string;
    evidenceIds: string[];
    findingIndexes: number[];
}
export type Evidence = SourceEvidence | DocEvidence | HistoryEvidence | TicketEvidence | GraphEvidence | FindingEvidence | GapEvidence | RunEvidence;
export type EvidenceKind = Evidence["kind"];
export interface SourceEvidence {
    id: string;
    kind: "source";
    label: string;
    path: string;
    startLine: number;
    endLine?: number;
}
export interface DocEvidence {
    id: string;
    kind: "doc";
    label: string;
    path: string;
    quote: string;
    at?: LineRef;
}
export interface HistoryEvidence {
    id: string;
    kind: "history";
    label: string;
    commitSha: string;
    quote?: string;
}
export interface TicketEvidence {
    id: string;
    kind: "ticket";
    label: string;
    issueIid: number;
    quote: string;
}
export interface GraphEvidence {
    id: string;
    kind: "graph";
    label: string;
    symbol: string;
    callers: Array<{
        path: string;
        line: number;
    }>;
}
export interface FindingEvidence {
    id: string;
    kind: "finding";
    label: string;
    findingIndex: number;
}
export interface GapEvidence {
    id: string;
    kind: "gap";
    label: string;
    description: string;
    at?: LineRef;
}
export type RunTestStatus = "passed" | "failed" | "skipped" | "error";
export declare const RUN_TEST_STATUSES: readonly RunTestStatus[];
export interface RunEvidence {
    id: string;
    kind: "run";
    label: string;
    test?: {
        pipelineId: number;
        jobId: number;
        suite?: string;
        classname?: string;
        name: string;
        status: RunTestStatus;
    };
    browser?: {
        taskId: string;
        operationId: string;
    };
}
export interface RunEvidenceDetail {
    test?: {
        status: RunTestStatus;
        suite: string;
        classname?: string;
        jobName: string;
        jobWebUrl?: string;
        parallelJobs?: number;
        pipelineWebUrl?: string;
        durationMs?: number;
        failureMessage?: string;
    };
    browser?: {
        screenshotPath?: string;
        videoPath?: string;
        videoTimeMs?: number;
        action?: string;
        url?: string;
    };
}
export interface LineRef {
    path: string;
    line: number;
}
export type EvidenceVerificationStatus = "verified" | "unverified" | "not_applicable";
export interface EvidenceVerification {
    verification: EvidenceVerificationStatus;
    verificationNote?: string;
    anchor?: {
        hunkId: string;
        newLine: number;
    };
    run?: RunEvidenceDetail;
}
export type VerifiedEvidence = Evidence & EvidenceVerification;
export interface NormalizedUnit extends ReviewUnit {
    hunkCount: number;
    synthetic?: true;
    placeholder?: true;
    groupId: string;
    carriedFrom?: ReviewUnitCarriedFrom;
    matchedPrevious?: ReviewUnitMatch;
    absorbed?: AbsorbedUnit[];
    islands?: string[][];
}
export interface AbsorbedUnit {
    unitId: string;
    title: string;
    kind: "test" | "serve";
    hunkIds: string[];
    summary: string;
}
export declare function isTestPath(path: string): boolean;
export declare function pathStem(path: string): string;
export interface ReviewUnitCarriedFrom {
    viewId: string;
    headSha: string;
    unitId: string;
}
export interface ReviewUnitMatch extends ReviewUnitCarriedFrom {
    similarity: number;
}
export declare const REVIEW_UNIT_MATCH_MIN_SIMILARITY = 0.3;
export declare const REVIEW_UNIT_COVER_MIN_RATIO = 0.2;
export interface ReviewViewIncremental {
    baselineViewId: string;
    baselineHeadSha: string;
    totalHunks: number;
    carriedHunks: number;
    rerunHunks: number;
    carriedUnits: number;
    carriedGroups: number;
    rerunGroups: number;
    newGroups: number;
}
export interface ReviewGroup {
    groupId: string;
    title: string;
    summary: string;
    unitIds: string[];
    hunkCount: number;
    status: "ok" | "failed" | "pending";
    synthetic?: true;
    dependsOn?: string[];
}
export interface NormalizedReviewView extends Omit<ReviewView, "units" | "evidence"> {
    groups: ReviewGroup[];
    units: NormalizedUnit[];
    evidence: VerifiedEvidence[];
    incremental?: ReviewViewIncremental;
    layout?: ReviewLayout;
    linkedIssues?: ReviewViewLinkedIssue[];
    coverage?: ReviewViewCoverage;
    dependencySource?: ReviewViewDependencySource;
    readingPath?: ReviewViewReadingPath;
}
export interface ReviewViewReadingPath {
    direction: "outside-in";
    source: "code-index" | "agent";
    entries: string[];
    reordered: number;
    groupsReordered?: true;
}
export interface ReviewViewDependencySource {
    kind: "code-index";
    headSha: string;
    units: number;
    dependencies: number;
}
export type ReviewLayout = "diff" | "units";
export interface ReviewViewLinkedIssue {
    iid: number;
    title: string;
    webUrl?: string;
}
export interface ReviewViewCoverage {
    unassignedFiles: Array<{
        fileId: string;
        path: string;
        reason: "binary" | "renamed" | "mode" | "no_hunks";
    }>;
    truncatedFiles: Array<{
        fileId: string;
        path: string;
        omittedLines: number;
        unitIds: string[];
    }>;
}
export interface ValidationIssue {
    rule: string;
    path: string;
    message: string;
}
export interface ValidationReport {
    fatal: ValidationIssue[];
    repairs: ValidationIssue[];
    warnings: ValidationIssue[];
}
export type ReviewViewStatus = "GENERATING" | "READY" | "FAILED" | "SKIPPED" | "SUPERSEDED" | "CLOSED" | "EXPIRED" | "DEFERRED";
export interface ReviewViewStats {
    units: number;
    humanUnits: number;
    hunks: number;
    changedLines: number;
    evidence: number;
    unverified: number;
    tokens?: number;
    carriedUnits?: number;
    rerunHunks?: number;
    compareTokens?: number;
}
export interface ReviewViewProgress {
    phase: "plan" | "units";
    groupsDone: number;
    groupsTotal: number;
    groups?: ReviewViewProgressGroup[];
}
export interface ReviewViewProgressGroup {
    groupId: string;
    title: string;
    status: "done" | "running" | "pending" | "failed";
}
export interface ReviewViewMeta {
    id: string;
    projectId: number;
    mergeRequestIid: number;
    generation: number;
    headSha: string;
    status: ReviewViewStatus;
    statusReason: string | null;
    agent: AgentName;
    reviewTaskId: string;
    viewTaskId: string | null;
    createdAt: string;
    readyAt: string | null;
    closedAt: string | null;
    stats: ReviewViewStats | null;
    progress: ReviewViewProgress | null;
}
export interface ReviewViewViewerState {
    viewedHunkIds: string[];
    decidedUnitIds: string[];
    fold?: ReviewViewFoldOverrides;
    seenLines?: Record<string, number[]>;
    carry?: ReviewViewViewerCarry;
}
export type ReviewViewFoldState = "open" | "closed";
export type ReviewViewFoldOverrides = Record<string, ReviewViewFoldState>;
export type ReviewViewViewerUpdate = Partial<ReviewViewViewerState>;
export interface ReviewViewFindingDiscussion {
    findingIndex: number;
    discussionId: string;
    noteUrl: string;
}
export interface ReviewViewUser {
    username: string;
    name: string;
    avatarUrl?: string;
}
export interface ReviewViewResponse {
    view: ReviewViewMeta;
    currentUser: ReviewViewUser | null;
    capabilities: ReviewViewCapabilities;
    diff?: DiffSnapshot;
    diffLinesOmitted?: boolean;
    triviaSummary?: DiffTriviaSummary;
    content?: NormalizedReviewView;
    validation?: ValidationReport;
    viewer?: ReviewViewViewerState;
    mergeRequest: {
        title: string;
        webUrl: string;
        sourceBranch: string;
        targetBranch: string;
        state: string;
    };
    newer?: {
        id: string;
        status: ReviewViewStatus;
        files?: boolean;
    };
    readOnly: boolean;
    previousComparison?: ReviewViewPreviousComparison;
    hover?: ReviewViewHoverSummary;
    expiresAt?: string;
    findingDiscussions?: ReviewViewFindingDiscussion[];
    profileFiltered?: ReviewViewProfileFiltered;
    generationInfo?: ReviewViewGenerationInfo;
}
export interface ReviewViewGenerationInfo {
    trigger?: ReviewViewGenerationTrigger;
    triggeredBy?: {
        username: string;
        name?: string;
    };
    startedAt?: string;
    queued?: boolean;
    estimate?: ReviewViewEstimate;
    deferred?: {
        canStart: boolean;
        blocked?: ReviewViewStartBlock;
        reason?: string;
    };
    notResumed?: {
        reason: string;
    };
}
export interface ReviewViewEstimate {
    lowSeconds: number;
    highSeconds: number;
    basis: "history" | "default";
    samples: number;
}
export type ReviewViewStartBlock = "disabled" | "review_task_unavailable" | "stale" | "login_required" | "bot";
export interface ReviewViewStartResponse {
    status: ReviewViewStatus;
    started: boolean;
}
export interface ReviewViewCapabilities {
    regenerate: boolean;
    approve: boolean;
    adopt: boolean;
    editViewer: boolean;
    comment: boolean;
    reply: boolean;
}
export interface ReviewViewCapabilityInput {
    lifecycleOpen: boolean;
    isDeveloper: boolean;
    hasWriteOAuth: boolean;
    isLoggedIn: boolean;
    hasSuggestionItems: boolean;
    actionsAvailable: boolean;
    hasDiff: boolean;
}
export declare function reviewViewCapabilities(status: ReviewViewStatus, input: ReviewViewCapabilityInput): ReviewViewCapabilities;
export interface ReviewViewFileResponse {
    fileId: string;
    hunks: DiffHunk[];
    hover?: ReviewViewHoverFile;
    hoverPending?: true;
    hoverPendingUnchanged?: true;
}
export type ReviewViewHoverStatus = "pending" | "ready" | "partial" | "unavailable";
export interface ReviewViewHoverSource {
    tool: string;
    version: string;
}
export interface ReviewViewHoverDef {
    path: string;
    line: number;
    col?: number;
    fileId?: string;
    external?: string;
    side?: "base";
    startLine?: number;
    endLine?: number;
    snippet?: string;
    cachePath?: string;
}
export type ReviewViewDependencyFallback = "not_recorded" | "evicted" | "too_large" | "unreadable" | "rejected";
export interface ReviewViewHoverSnippet {
    start: number;
    lines: string[];
    truncated?: boolean;
    commentOmitted?: number;
    elidedAt?: number;
}
export interface ReviewViewHoverReference {
    path: string;
    line: number;
    col: number;
    len: number;
    text?: string;
    textCol?: number;
    write?: true;
    in?: string;
}
export interface ReviewViewHoverReferenceSet {
    total: number;
    refs: ReviewViewHoverReference[];
    partial?: string;
}
export type ReviewViewHoverReferenceSkip = "budget" | "too_many" | "lib_global" | "size_cap" | "error";
export interface ReviewViewHoverReferenceTable {
    sets: Record<string, ReviewViewHoverReferenceSet>;
    skipped: Record<string, ReviewViewHoverReferenceSkip>;
    scope?: string[];
}
export interface ReviewViewHoverToken {
    line: number;
    col: number;
    len: number;
    hover: string;
    doc?: string;
    def?: ReviewViewHoverDef;
    refs?: ReviewViewHoverRef[];
    component?: ReviewViewHoverComponentRef;
    member?: ReviewViewHoverMember;
}
export interface ReviewViewHoverComponentRef {
    name: string;
    package?: string;
    doc?: string;
}
export type ReviewViewComponentMemberKind = "prop" | "event" | "slot";
export interface ReviewViewHoverMember extends ReviewViewHoverComponentRef {
    kind: ReviewViewComponentMemberKind;
    member: string;
    jsdoc?: {
        default?: string;
        description?: string;
    };
}
export interface ReviewViewComponentDocMember {
    label: string;
    names: string[];
    type?: string;
    default?: string;
    options?: string;
    params?: string;
    description?: string;
}
export type ReviewViewComponentDocSourceKind = "package" | "configured" | "homepage";
export interface ReviewViewComponentDocCard {
    component: string;
    package: string;
    title: string;
    summary?: string;
    parent?: {
        title: string;
        via: "heading" | "mention" | "prefix";
        section?: true;
    };
    props: ReviewViewComponentDocMember[];
    events: ReviewViewComponentDocMember[];
    slots: ReviewViewComponentDocMember[];
    source: {
        kind: ReviewViewComponentDocSourceKind;
        url: string;
    };
}
export type ReviewViewDocBlock = {
    kind: "heading";
    level: 2 | 3 | 4;
    text: string;
} | {
    kind: "paragraph";
    text: string;
} | {
    kind: "code";
    lang?: string;
    text: string;
    truncated?: true;
} | {
    kind: "table";
    header: string[];
    rows: string[][];
} | {
    kind: "list";
    items: string[];
} | {
    kind: "note";
    text: string;
};
export interface ReviewViewComponentDoc extends ReviewViewComponentDocCard {
    blocks: ReviewViewDocBlock[];
    truncated?: true;
}
export interface ReviewViewComponentDocPackage {
    package: string;
    status: "ready" | "none" | "error";
    source?: ReviewViewComponentDocSourceKind;
    url?: string;
    reason?: string;
}
export interface ReviewViewHoverRef {
    at: number;
    len: number;
    id?: string;
}
export type ReviewViewHoverSymbolKind = "interface" | "type" | "class" | "enum" | "function" | "variable" | "namespace" | "component";
export interface ReviewViewHoverSymbol {
    name: string;
    kind: ReviewViewHoverSymbolKind;
    text: string;
    doc?: string;
    def?: ReviewViewHoverDef;
    refs?: ReviewViewHoverRef[];
    truncated?: boolean;
}
export interface ReviewViewHoverDiagnostic {
    line: number;
    col?: number;
    len?: number;
    severity: "error" | "warning";
    code?: string;
    message: string;
    source: string;
}
export interface ReviewViewHoverFile {
    tokens: ReviewViewHoverToken[];
    diagnostics: ReviewViewHoverDiagnostic[];
    truncated?: boolean;
    symbols?: Record<string, ReviewViewHoverSymbol>;
    oldTokens?: ReviewViewHoverToken[];
    componentDocs?: Record<string, ReviewViewComponentDocCard>;
}
export interface ReviewViewHoverOldSide {
    status: "ready" | "partial" | "unavailable";
    reason?: string;
}
export interface ReviewViewHoverFullFile {
    status: "ready" | "partial" | "unavailable";
    reason?: string;
}
export interface ReviewViewHoverUnindexedFile {
    fileId: string;
    path: string;
    reason: string;
}
export interface ReviewViewHoverOutsideDiagnostic extends ReviewViewHoverDiagnostic {
    path: string;
    fileId?: string;
}
export interface ReviewViewHoverIndex {
    headSha: string;
    baseSha: string;
    status: ReviewViewHoverStatus;
    unavailableReason?: string;
    source: Record<string, ReviewViewHoverSource>;
    files: Record<string, ReviewViewHoverFile>;
    unindexedFiles: ReviewViewHoverUnindexedFile[];
    newDiagnosticsOutsideDiff: number;
    outsideDiffDiagnostics: ReviewViewHoverOutsideDiagnostic[];
    durationMs?: number;
    snippets?: Record<string, ReviewViewHoverSnippet>;
    oldSide?: ReviewViewHoverOldSide;
    fullFile?: ReviewViewHoverFullFile;
    docs?: Record<string, ReviewViewComponentDoc>;
    componentDocs?: ReviewViewHoverSummary["componentDocs"];
    references?: ReviewViewHoverReferenceTable;
}
export interface ReviewViewHoverDiagnosticRef extends ReviewViewHoverDiagnostic {
    fileId: string;
    path: string;
}
export interface ReviewViewHoverSummary {
    status: ReviewViewHoverStatus;
    reason?: string;
    source: Record<string, ReviewViewHoverSource>;
    headSha: string;
    newDiagnostics: number;
    newDiagnosticsOutsideDiff: number;
    diagnostics: ReviewViewHoverDiagnosticRef[];
    outsideDiffDiagnostics: ReviewViewHoverOutsideDiagnostic[];
    unindexedFiles: ReviewViewHoverUnindexedFile[];
    indexedFileIds: string[];
    oldSide?: ReviewViewHoverOldSide;
    fullFile?: ReviewViewHoverFullFile;
    finalFileIds?: string[];
    diffFinalFileIds?: string[];
    updatedAt: string;
    references?: {
        status: "ready" | "partial" | "unavailable";
        reason?: string;
        computed: number;
        skipped: number;
    };
    componentDocs?: {
        packages: ReviewViewComponentDocPackage[];
    };
}
export interface MergeRequestReviewViewRef {
    id: string;
    status: ReviewViewStatus;
}
export interface AdoptedItem {
    itemId: string;
    text: string;
}
export type ReviewViewAction = {
    action: "approve";
    headSha: string;
} | {
    action: "adopt_suggestions";
    headSha: string;
    items: AdoptedItem[];
    summary?: string;
};
export interface ReviewViewCommentAnchor {
    hunkId: string;
    side: "old" | "new";
    line: number;
    endLine?: number;
    endSide?: "old" | "new";
}
export interface ReviewViewNoteAuthor {
    id?: number;
    username: string;
    name: string;
    avatarUrl?: string;
    bot: boolean;
}
export interface ReviewViewOriginalPosition {
    oldPath?: string;
    newPath?: string;
    oldLine?: number;
    newLine?: number;
    headSha: string;
}
export interface ReviewViewNote {
    noteId: string;
    author: ReviewViewNoteAuthor;
    bodyHtml: string;
    body: string;
    createdAt: string;
    updatedAt: string;
    webUrl: string;
    canEdit: boolean;
    resolvable: boolean;
    resolved: boolean;
    awards: Array<{
        name: string;
        count: number;
        mine: boolean;
    }>;
}
export interface ReviewViewDiscussion {
    discussionId: string;
    resolvable: boolean;
    resolved: boolean;
    outdated: boolean;
    anchor?: ReviewViewCommentAnchor;
    file?: {
        fileId: string;
    };
    path: {
        oldPath: string | null;
        newPath: string | null;
    };
    originalPosition?: ReviewViewOriginalPosition;
    notes: ReviewViewNote[];
}
export interface ReviewViewFileLines {
    start: number;
    end: number;
    totalLines: number;
    lines: string[];
}
export interface ReviewViewDefinitionSource {
    origin: "diff" | "repo" | "dependency";
    path: string;
    external?: string;
    side: "new" | "old";
    sha?: string;
    fileId?: string;
    declStart: number;
    declEnd: number;
    nameLine: number;
    start: number;
    end: number;
    totalLines?: number;
    lines: string[];
    truncated?: boolean;
    elidedAt?: number;
    commentOmitted?: number;
    fallback?: ReviewViewDependencyFallback;
    at?: string;
}
export interface ReviewViewReferences {
    status: "ready" | "pending" | "none";
    source?: "precise" | "index" | "ondemand";
    computing?: "ondemand";
    ondemand?: {
        status: "busy" | "unavailable";
        reason: string;
    };
    reason?: ReviewViewHoverReferenceSkip | "not_indexed" | "unavailable";
    tool?: string;
    scope?: string;
    partial?: string;
    total: number;
    listed: number;
    changed: number;
    files: ReviewViewReferenceFile[];
}
export interface ReviewViewReferenceFile {
    path: string;
    fileId?: string;
    refs: ReviewViewReferencePlace[];
}
export interface ReviewViewReferencePlace {
    id: number;
    line: number;
    col?: number;
    len?: number;
    text?: string;
    textCol?: number;
    write?: true;
    in?: string;
    where: "changed" | "diff" | "gap" | "outside";
    hunkId?: string;
    unitId?: string;
}
export type ReviewViewLookupAnchor = {
    token: {
        fileId: string;
        side: "new";
        token: number;
        symbol?: string;
    };
} | {
    lookup: string;
};
export interface ReviewViewLookupRequest {
    at: ReviewViewLookupAnchor;
    kind: "quickinfo" | "references" | "open";
    line: number;
    col?: number;
    start?: number;
    end?: number;
}
export type ReviewViewLookupResponse = {
    status: "ready";
    token?: ReviewViewHoverToken;
    symbols?: Record<string, ReviewViewHoverSymbol>;
    defAt?: string;
    symbolAt?: Record<string, string>;
    componentDocs?: Record<string, ReviewViewComponentDocCard>;
    references?: ReviewViewReferences;
    fileAt?: Record<string, string>;
    source?: ReviewViewDefinitionSource;
} | {
    status: "none";
} | {
    status: "pending";
    retryAfterMs: number;
} | {
    status: "busy" | "unavailable";
    reason: string;
};
export type ReviewViewReferencesUnavailable = "no_def" | "not_current" | "old_side";
export type ReviewViewDefinitionUnavailable = "no_def" | "no_source" | "not_current";
export interface ReviewViewDiscussionsResponse {
    currentUser: ReviewViewUser | null;
    discussions: ReviewViewDiscussion[];
}
export interface ReviewViewDraft {
    draftId: string;
    body: string;
    discussionId?: string;
    anchor?: ReviewViewCommentAnchor;
    file?: {
        fileId: string;
    };
    path?: {
        oldPath: string | null;
        newPath: string | null;
    };
    outdated: boolean;
    originalPosition?: ReviewViewOriginalPosition;
    resolveDiscussion: boolean;
}
export interface ReviewViewPublishRequest {
    summary?: string;
}
export interface ReviewViewCommentRequest {
    headSha: string;
    anchor: ReviewViewCommentAnchor;
    body: string;
    draft: boolean;
}
export type ReviewViewCommentResult = {
    draft: false;
    discussionId: string;
    noteId: string;
} | {
    draft: true;
    draftId: string;
};
export interface ReviewViewUpload {
    markdown: string;
    url: string;
    alt?: string;
    fullPath?: string;
}
export declare const REVIEW_VIEW_SYSTEM_MODES: readonly ["default_on", "default_off", "disabled"];
export type ReviewViewSystemMode = (typeof REVIEW_VIEW_SYSTEM_MODES)[number];
export declare const REVIEW_VIEW_SCOPE_MODES: readonly ["inherit", "on", "off"];
export type ReviewViewScopeMode = (typeof REVIEW_VIEW_SCOPE_MODES)[number];
export declare const DEFAULT_REVIEW_VIEW_SYSTEM_MODE: ReviewViewSystemMode;
export type ReviewViewDecisionSource = {
    layer: "deployment";
} | {
    layer: "operator";
} | {
    layer: "system";
    mode: ReviewViewSystemMode;
} | {
    layer: "group";
    groupPath: string;
} | {
    layer: "project";
    projectId: number;
};
export interface ReviewViewDecision {
    enabled: boolean;
    source: ReviewViewDecisionSource;
}
export type ReviewViewLock = "deployment" | "system" | "operator";
interface ReviewViewSettingsBase {
    deploymentEnabled: boolean;
    systemTiming?: ReviewViewTiming;
    effectiveTiming?: ReviewViewTimingDecision;
    systemMode: ReviewViewSystemMode;
    effective: ReviewViewDecision;
    lock: ReviewViewLock | null;
    updatedAt: string | null;
    updatedByUserId: number | null;
}
export interface SystemReviewViewSettings extends ReviewViewSettingsBase {
    scope: "system";
    mode: ReviewViewSystemMode;
    timing?: ReviewViewTiming;
    readOnly: boolean;
}
export interface GroupReviewViewSettings extends ReviewViewSettingsBase {
    scope: "group";
    groupPath: string;
    mode: ReviewViewScopeMode;
    timing?: ReviewViewTimingScopeMode;
    inheritedTiming?: ReviewViewTimingDecision;
    inherited: ReviewViewDecision;
    actingAsSystemManager?: true;
}
export interface ProjectReviewViewSettings extends ReviewViewSettingsBase {
    scope: "project";
    projectId: number;
    mode: ReviewViewScopeMode;
    timing?: ReviewViewTimingScopeMode;
    inheritedTiming?: ReviewViewTimingDecision;
    inherited: ReviewViewDecision;
    operatorDisabled: boolean;
    groupPathMissing?: true;
    actingAsSystemManager?: true;
}
export interface ReviewViewSettingsRequest<Mode extends string = ReviewViewScopeMode> {
    mode: Mode;
}
export declare const REVIEW_VIEW_TIMINGS: readonly ["immediate", "on_open"];
export type ReviewViewTiming = (typeof REVIEW_VIEW_TIMINGS)[number];
export declare const REVIEW_VIEW_TIMING_SCOPE_MODES: readonly ["inherit", "immediate", "on_open"];
export type ReviewViewTimingScopeMode = (typeof REVIEW_VIEW_TIMING_SCOPE_MODES)[number];
export declare const DEFAULT_REVIEW_VIEW_TIMING: ReviewViewTiming;
export type ReviewViewTimingSource = {
    layer: "system";
} | {
    layer: "group";
    groupPath: string;
} | {
    layer: "project";
    projectId: number;
};
export interface ReviewViewTimingDecision {
    timing: ReviewViewTiming;
    source: ReviewViewTimingSource;
}
export interface ReviewViewTimingRequest<Timing extends string = ReviewViewTimingScopeMode> {
    timing: Timing;
}
export declare const DEFAULT_REVIEW_AUTO_RESOLVE_SYSTEM_MODE: ReviewViewSystemMode;
export type ReviewAutoResolveLock = "system";
interface ReviewAutoResolveSettingsBase {
    systemMode: ReviewViewSystemMode;
    effective: ReviewViewDecision;
    lock: ReviewAutoResolveLock | null;
    updatedAt: string | null;
    updatedByUserId: number | null;
}
export interface SystemReviewAutoResolveSettings extends ReviewAutoResolveSettingsBase {
    scope: "system";
    mode: ReviewViewSystemMode;
    readOnly: boolean;
}
export interface GroupReviewAutoResolveSettings extends ReviewAutoResolveSettingsBase {
    scope: "group";
    groupPath: string;
    mode: ReviewViewScopeMode;
    inherited: ReviewViewDecision;
    actingAsSystemManager?: true;
}
export interface ProjectReviewAutoResolveSettings extends ReviewAutoResolveSettingsBase {
    scope: "project";
    projectId: number;
    mode: ReviewViewScopeMode;
    inherited: ReviewViewDecision;
    groupPathMissing?: true;
    actingAsSystemManager?: true;
}
export declare const REVIEW_VIEW_FILE_TYPES: readonly ["added", "deleted", "renamed", "binary", "lockfile"];
export type ReviewViewFileType = (typeof REVIEW_VIEW_FILE_TYPES)[number];
export type ReviewViewIgnoreRuleMatch = {
    kind: "glob";
    pattern: string;
} | {
    kind: "type";
    type: ReviewViewFileType;
};
export declare const REVIEW_VIEW_IGNORE_RULE_ACTIONS: readonly ["ignore", "off"];
export type ReviewViewIgnoreRuleAction = (typeof REVIEW_VIEW_IGNORE_RULE_ACTIONS)[number];
export interface ReviewViewIgnoreRule {
    match: ReviewViewIgnoreRuleMatch;
    action: ReviewViewIgnoreRuleAction;
    note?: string;
}
export declare const REVIEW_VIEW_IGNORE_RULE_LIMITS: {
    readonly rulesPerLayer: 50;
    readonly pattern: 200;
    readonly note: 80;
};
export type ReviewViewIgnoreRuleSource = {
    layer: "system";
} | {
    layer: "group";
    groupPath: string;
} | {
    layer: "project";
    projectId: number;
};
export interface EffectiveReviewViewIgnoreRule {
    id: string;
    match: ReviewViewIgnoreRuleMatch;
    note?: string;
    source: ReviewViewIgnoreRuleSource;
}
export interface DiffFileIgnoreRule {
    rule: string;
    source: ReviewViewIgnoreRuleSource;
}
export type ReviewViewIgnoreRuleScope = {
    layer: "system";
} | {
    layer: "group";
    groupPath: string;
} | {
    layer: "project";
    projectId: number;
    path?: string;
};
export interface ReviewViewIgnoreRuleSettings {
    scope: ReviewViewIgnoreRuleScope;
    rules: ReviewViewIgnoreRule[];
    inherited: EffectiveReviewViewIgnoreRule[];
    effective: EffectiveReviewViewIgnoreRule[];
    readOnly: boolean;
    updatedAt: string | null;
    updatedByUserId: number | null;
    groupPathMissing?: true;
    actingAsSystemManager?: true;
}
export interface ReviewViewIgnoreRulesRequest {
    rules: ReviewViewIgnoreRule[] | null;
}
export interface ReviewViewIgnoreRulePreviewTarget {
    viewId: string;
    projectId: number;
    projectPath: string | null;
    mergeRequestIid: number;
    title: string | null;
    headSha: string;
    createdAt: string;
}
export interface ReviewViewIgnoreRulePreviewRequest {
    viewId: string;
    scope: ReviewViewIgnoreRuleScope;
    rules: ReviewViewIgnoreRule[] | null;
}
export interface ReviewViewIgnoreRulePreviewFile {
    fileId: string;
    path: string;
    change: DiffFileChange;
    binary: boolean;
    additions: number;
    deletions: number;
    generatedByV3: boolean;
    ignoredBy: (DiffFileIgnoreRule & {
        note?: string;
    }) | null;
}
export interface ReviewViewIgnoreRulePreview {
    target: ReviewViewIgnoreRulePreviewTarget;
    files: ReviewViewIgnoreRulePreviewFile[];
    counts: {
        ignored: number;
        generatedByV3: number;
        reviewed: number;
    };
}
export type ReviewViewUsagePart = "generate" | "autoCompare" | "manualCompare";
export interface ReviewViewUsageSide {
    taskCount: number;
    totalTokens: number;
    uncachedTokens: number;
}
export interface ReviewViewUsageSummary {
    windowDays: number;
    since: string;
    until: string;
    view: ReviewViewUsageSide;
    viewParts: Record<ReviewViewUsagePart, ReviewViewUsageSide>;
    review: ReviewViewUsageSide;
    ratio: {
        total: number | null;
        uncached: number | null;
    };
    opens?: ReviewViewOpenUsage;
}
export interface ReviewViewOpenUsage {
    generatedViews: number;
    neverOpenedViews: number;
    neverOpenedTokens: number;
    neverOpenedUncachedTokens: number;
    waitingViews?: number;
    notGeneratedViews?: number;
}
export type ReviewViewGenerationTrigger = "immediate" | "open" | "regenerate";
export declare const REVIEW_VIEW_ENDED_STATUSES: readonly ReviewViewStatus[];
export type PreviousItemStatusKind = "addressed" | "open" | "unknown";
export interface PreviousItemStatus {
    itemId: string;
    status: PreviousItemStatusKind;
    note: string;
    evidenceIds: string[];
}
export type ReviewViewComparisonKind = "auto" | "manual";
export type ReviewViewComparisonStatus = "GENERATING" | "READY" | "FAILED" | "CLOSED";
export interface ReviewViewAutoComparisonContent {
    items: Array<PreviousItemStatus & {
        unitId: string;
        text: string;
    }>;
    evidence: VerifiedEvidence[];
}
export interface ReviewViewPreviousComparison extends ReviewViewAutoComparisonContent {
    comparisonId: string;
    fromViewId: string;
    fromHeadSha: string;
    status: ReviewViewComparisonStatus;
    statusReason?: string;
    tokens: number | null;
    counts: Record<PreviousItemStatusKind, number>;
}
export interface ReviewViewVersion {
    id: string;
    version: number;
    generation: number;
    headSha: string;
    status: ReviewViewStatus;
    createdAt: string;
    readyAt: string | null;
    units: number | null;
    current: boolean;
    expired: boolean;
    closedAt: string | null;
}
export interface ReviewViewUnitRef {
    unitId: string;
    groupId: string;
    title: string;
    tier: ReviewTier;
    role?: UnitRole;
    verdict: SuggestionVerdict;
    selfAssessment?: SelfAssessmentLevel;
}
export type ReviewViewUnitChangeKind = "unchanged" | "changed" | "added" | "removed" | "merged";
export interface ReviewViewUnitFieldChange {
    field: "title" | "tier" | "selfAssessment" | "role" | "verdict" | "criteria" | "risks";
    before: string;
    after: string;
}
export interface ReviewViewUnitDiff {
    kind: ReviewViewUnitChangeKind;
    from?: ReviewViewUnitRef;
    to?: ReviewViewUnitRef;
    similarity?: number;
    via?: "carried" | "matched" | "computed";
    changes?: ReviewViewUnitFieldChange[];
    into?: string[];
}
export interface ReviewViewStructuralDiff {
    matchSource: "stored" | "computed";
    units: ReviewViewUnitDiff[];
    splits: Array<{
        fromUnitId: string;
        toUnitIds: string[];
    }>;
    merges: Array<{
        toUnitId: string;
        fromUnitIds: string[];
    }>;
    counts: Record<ReviewViewUnitChangeKind, number>;
}
export interface ReviewViewRangeDiffLine {
    kind: "add" | "del";
    text: string;
    count: number;
}
export interface ReviewViewRangeDiffFile {
    path: string;
    oldPath?: string;
    status: "changed" | "added_to_mr" | "removed_from_mr" | "undetermined";
    fromFileId?: string;
    toFileId?: string;
    added: ReviewViewRangeDiffLine[];
    reverted: ReviewViewRangeDiffLine[];
    addedLines: number;
    revertedLines: number;
    linesOmitted?: true;
    truncated?: true;
    binary?: true;
}
export interface ReviewViewRangeDiff {
    files: ReviewViewRangeDiffFile[];
    unchangedFiles: number;
}
export declare const REVIEW_VIEW_RANGE_DIFF_MAX_LINES = 200;
export interface ReviewViewCompareExplanation {
    summary: string;
    items: Array<{
        title: string;
        detail: string;
        unitIds: string[];
        evidenceIds: string[];
    }>;
    evidence: VerifiedEvidence[];
}
export interface ReviewViewComparisonMeta {
    id: string;
    kind: ReviewViewComparisonKind;
    status: ReviewViewComparisonStatus;
    statusReason?: string;
    taskId: string | null;
    triggeredBy: {
        userId: number;
        username?: string;
        name?: string;
    } | null;
    tokens: number | null;
    createdAt: string;
    readyAt: string | null;
}
export interface ReviewViewCompareResponse {
    from: ReviewViewVersion;
    to: ReviewViewVersion;
    structural: ReviewViewStructuralDiff;
    rangeDiff: ReviewViewRangeDiff;
    explanation?: ReviewViewCompareExplanation;
    comparison?: ReviewViewComparisonMeta;
    estimate: {
        tokens: number | null;
        samples: number;
    };
    capabilities: {
        explain: boolean;
        reason?: string;
    };
}
export interface ReviewViewCompareExplanationRequest {
    fromViewId: string;
}
export interface ReviewViewCodeRef {
    path: string;
    line: number;
}
export interface ReviewViewRouteChange {
    kind: "added" | "modified";
    hunkId: string;
    unitId?: string;
    unitTitle?: string;
}
export interface ReviewViewVueRoute {
    id: string;
    fullPath: string;
    name?: string;
    component?: {
        path: string;
        name: string;
    } | {
        text: string;
    };
    definedAt: ReviewViewCodeRef;
    permissions: Array<{
        key: string;
        value: string;
        at: ReviewViewCodeRef;
        inherited: boolean;
    }>;
    beforeEnter: Array<{
        name: string;
        at?: ReviewViewCodeRef;
        inherited: boolean;
    }>;
    redirect?: string;
    change?: ReviewViewRouteChange;
}
export interface ReviewViewPermissionKey {
    key: string;
    routes: number;
    changedRoutes: number;
    readers: Array<{
        symbol: string;
        at: ReviewViewCodeRef;
        usedBy: Array<{
            symbol: string;
            at: ReviewViewCodeRef;
            distance: number;
        }>;
        change?: ReviewViewRouteChange;
    }>;
}
export interface ReviewViewHttpRoute {
    id: string;
    framework: "fastify" | "express";
    method: string;
    path: string;
    at: ReviewViewCodeRef;
    hooks: Array<{
        hook: string;
        scope: "route" | "global";
        name?: string;
        at?: ReviewViewCodeRef;
    }>;
    guards: Array<{
        name: string;
        at?: ReviewViewCodeRef;
        via?: string;
        reason: "name" | "denies";
    }>;
    change?: ReviewViewRouteChange;
}
export interface ReviewViewRouteTable {
    status: "ready" | "unavailable";
    reason?: string;
    headSha: string;
    vue: ReviewViewVueRoute[];
    permissionKeys: ReviewViewPermissionKey[];
    http: ReviewViewHttpRoute[];
}
export {};
