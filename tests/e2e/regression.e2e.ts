// @covers webhook,worker,reporter,plan
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadE2eEnv, taskTimeout } from "./support/env.ts";
import { GitLabE2eClient } from "./support/gitlab.ts";
import { E2eServerClient } from "./support/server.ts";
import { cleanup, createManifest, trackBranch, trackIssue, trackMr, type RunManifest } from "./support/manifest.ts";
import { assertAfterSettle, assertEventually } from "./support/retry.ts";
import { WEBHOOK_SETTLE_MS } from "./support/budgets.ts";
let REVIEW_TARGET_FILE = "fixture-summary.txt";
let REVIEW_COMMENT_MARKER = "补充示例输入说明";
let REVIEW_NO_ISSUES_MARKER = "verification-clean-review";
let REVIEW_NO_ISSUES_CONCLUSION = "无明显问题，审查通过。";
try {
    const scenarios = await import("./fixtures/fake-agent/scenarios.mjs");
    REVIEW_TARGET_FILE = scenarios.REVIEW_TARGET_FILE ?? REVIEW_TARGET_FILE;
    REVIEW_COMMENT_MARKER = scenarios.REVIEW_COMMENT?.title ?? REVIEW_COMMENT_MARKER;
    REVIEW_NO_ISSUES_MARKER = scenarios.REVIEW_NO_ISSUES_MARKER ?? REVIEW_NO_ISSUES_MARKER;
    REVIEW_NO_ISSUES_CONCLUSION = scenarios.REVIEW_NO_ISSUES_CONCLUSION ?? REVIEW_NO_ISSUES_CONCLUSION;
}
catch {
}
const env = loadE2eEnv();
const gitlab = new GitLabE2eClient({
    gitlabUrl: env.gitlabUrl,
    projectId: env.projectId,
    expectedProjectPath: env.expectedProjectPath,
    botToken: env.botToken,
    driverToken: env.driverToken,
});
const server = new E2eServerClient({ baseUrl: env.baseUrl });
describe("GitLab workflow regressions", () => {
    let manifest: RunManifest;
    beforeAll(async () => {
        manifest = createManifest(env.projectId);
        await gitlab.assertSandbox();
    });
    afterAll(async () => {
        const result = await cleanup(manifest, gitlab, env.projectId);
        if (!result.ok) {
            console.error("regression e2e cleanup had errors:", result.errors);
        }
    });
    async function seedMr(prefix: string, titleMarker?: string): Promise<{
        branchName: string;
        mrIid: number;
    }> {
        const branchName = `e2e/${prefix}-${manifest.runId}`;
        await gitlab.createBranch(branchName);
        trackBranch(manifest, branchName);
        await gitlab.commitFile({
            branch: branchName,
            filePath: REVIEW_TARGET_FILE,
            content: ["line one", "line two", `line three (${prefix})`, ""].join("\n"),
            commitMessage: `e2e: seed ${prefix} target file`,
        });
        const mr = await gitlab.createMr({
            sourceBranch: branchName,
            title: `E2E regression scenario: ${prefix}${titleMarker ? ` ${titleMarker}` : ""} (${manifest.runId})`,
            description: "Created by tests/e2e/regression.e2e.ts. Safe to close/delete automatically.",
        });
        trackMr(manifest, mr.iid);
        return { branchName, mrIid: mr.iid };
    }
    it("human-approved agent commits are authored by the approver and co-author the agent identity", async () => {
        const issue = await gitlab.createIssue({
            title: `E2E synthetic scenario git identity (${manifest.runId})`,
            description: "Created by tests/e2e/regression.e2e.ts. Safe to close automatically.",
        });
        trackIssue(manifest, issue.iid);
        const botUserId = await gitlab.botUserId(env.botUsername);
        await gitlab.assignIssue(issue.iid, [botUserId]);
        const beforeRevise = await server.snapshotTaskIds();
        await gitlab.postIssueNote(issue.iid, "/plan revise Please draft an implementation plan for synthetic scenario.");
        const planTask = await server.waitForNewTask(beforeRevise, (task) => task.issue?.iid === issue.iid &&
            (task.trigger === "ISSUE_ASSIGNED_PLAN" || task.trigger === "ISSUE_PLAN_REVISED"), { until: ["COMPLETED"], timeoutMs: taskTimeout(env.mode, "completion"), pollMs: 3000, label: "plan completion" });
        expect(planTask.status).toBe("COMPLETED");
        const approval = await server.waitForApprovalReady((item) => item.type === "issue" && item.target.iid === issue.iid, { timeoutMs: taskTimeout(env.mode, "approvalReady"), pollMs: 2000, label: "approval ready" });
        expect(approval.approvalStatus).toBe("PENDING");
        const beforeApprove = await server.snapshotTaskIds();
        await gitlab.postIssueNote(issue.iid, "/plan approve");
        const implementationTask = await server.waitForNewTask(beforeApprove, (task) => task.issue?.iid === issue.iid &&
            task.trigger === "ISSUE_PLAN_APPROVED_IMPLEMENTATION", { until: ["COMPLETED"], timeoutMs: taskTimeout(env.mode, "longCompletion"), pollMs: 3000, label: "implementation completion" });
        expect(implementationTask.status).toBe("COMPLETED");
        const expectedBranchPrefix = `ci-agent/issue-${issue.iid}-task-${implementationTask.id.slice(0, 8)}`;
        const mr = await assertEventually(async () => {
            const mrs = await gitlab.findMrs({ sourceBranchStartsWith: expectedBranchPrefix });
            expect(mrs.length).toBeGreaterThan(0);
            return mrs[0]!;
        }, { attempts: 10, delayMs: 3000, label: "Draft MR for approved plan" });
        trackMr(manifest, mr.iid);
        trackBranch(manifest, mr.source_branch);
        const commits = await assertEventually(async () => {
            const visible = await gitlab.getMrCommits(mr.iid);
            expect(visible.length).toBeGreaterThan(0);
            return visible;
        }, { attempts: 10, delayMs: 3000, label: "Draft MR commits" });
        const agentName = env.agentGitUserName;
        const agentEmail = env.agentGitUserEmail;
        expect(agentName, "CI_AGENT_GIT_USER_NAME must be exported to the e2e vitest process").toBeTruthy();
        expect(agentEmail, "CI_AGENT_GIT_USER_EMAIL must be exported to the e2e vitest process").toBeTruthy();
        const trailer = `Co-authored-by: ${agentName} <${agentEmail}>`;
        for (const commit of commits) {
            expect(commit.author_name.trim(), `commit ${commit.id} has a blank author name`).not.toBe("");
            expect(commit.author_email, `commit ${commit.id} has a malformed author email`).toMatch(/^[^\s<>@]+@[^\s<>@]+$/);
            if (commit.author_email === agentEmail)
                continue;
            expect(commit.message, `commit ${commit.id}: GitLab returned no message, cannot verify attribution`).toBeTruthy();
            const trailerCount = commit.message!.split("\n").filter((line) => line.trim() === trailer).length;
            expect(trailerCount, `commit ${commit.id} (authored by ${commit.author_name} <${commit.author_email}>) must carry exactly one "${trailer}"; ` +
                "this trailer is appended and then re-verified by the protected pre-push hook, so a wrong count also means the hook did not run").toBe(1);
        }
        const humanAuthored = commits.filter((commit) => commit.author_email !== agentEmail);
        expect(humanAuthored.length, "expected at least one commit authored by the approving human (resolveTaskGitIdentity source=approval); " +
            "an all-bot-authored branch would make the attribution check vacuous").toBeGreaterThan(0);
    });
    async function countAuthoredDiscussions(mrIid: number): Promise<number> {
        const discussions = await gitlab.getMrDiscussions(mrIid);
        return discussions.filter((discussion) => discussion.notes.some((note) => !note.system)).length;
    }
    it("a review with no issues returns a clean-pass conclusion and creates no new discussion", async () => {
        const { mrIid } = await seedMr("regression-noissues", REVIEW_NO_ISSUES_MARKER);
        await gitlab.postMrNoteAsDriver(mrIid, `e2e marker: ${REVIEW_NO_ISSUES_MARKER}`);
        const beforeReview = await server.snapshotTaskIds();
        await gitlab.postMrNoteAsDriver(mrIid, "/review");
        const beforeDiscussionCount = await countAuthoredDiscussions(mrIid);
        const task = await server.waitForNewTask(beforeReview, (t) => t.mergeRequest?.iid === mrIid && t.trigger === "SLASH_REVIEW", { until: ["COMPLETED"], timeoutMs: taskTimeout(env.mode, "completion"), pollMs: 2000, label: "no-issues review completion" });
        expect(task.status).toBe("COMPLETED");
        await assertEventually(async () => {
            const task2 = await server.getTask(task.id);
            expect(task2.reportStatus).not.toBe("FAILED_FINAL");
            expect(task2.reportStatus).toBe("REPORTED");
        }, { attempts: 30, delayMs: 2000, label: "reportStatus REPORTED" });
        await assertEventually(async () => {
            const notes = await gitlab.getMrNotes(mrIid);
            const hasConclusion = notes.some((note) => note.body.includes(REVIEW_NO_ISSUES_CONCLUSION));
            expect(hasConclusion).toBe(true);
        }, { attempts: 6, delayMs: 2000, label: "clean-pass conclusion note" });
        const discussionsAfter = await countAuthoredDiscussions(mrIid);
        expect(discussionsAfter).toBeLessThanOrEqual(beforeDiscussionCount + 1);
        const hasFictitiousComment = (await gitlab.getMrDiscussions(mrIid)).some((discussion) => discussion.notes.some((note) => !note.system && note.body.includes(REVIEW_COMMENT_MARKER)));
        expect(hasFictitiousComment).toBe(false);
    });
    it("a plain non-slash MR comment does not trigger MR_AUTO_FIX while /fix still creates a task", async () => {
        const { mrIid } = await seedMr("regression-autofixoff");
        const beforePlainComment = await server.snapshotTaskIds();
        await gitlab.postMrNoteAsDriver(mrIid, "这里有个 bug，能帮忙修一下吗？看起来测试跑不过。");
        const autoFixTasks = await assertAfterSettle(WEBHOOK_SETTLE_MS, "give the plain comment's webhook a real chance to wrongly enqueue auto-fix work before asserting it did not", () => server.listTasks({
            mergeRequestIid: mrIid,
            trigger: ["MR_AUTO_FIX", "MR_FIX_PLAN"],
            excludeIds: beforePlainComment,
        }));
        expect(autoFixTasks).toHaveLength(0);
        const beforeFix = await server.snapshotTaskIds();
        await gitlab.postMrNoteAsDriver(mrIid, "/fix --no-plan 修复上面提到的问题");
        const fixTask = await server.waitForNewTask(beforeFix, (t) => t.mergeRequest?.iid === mrIid && t.trigger === "SLASH_FIX", { until: ["PENDING", "RUNNING", "COMPLETED"], timeoutMs: taskTimeout(env.mode, "enqueue"), pollMs: 2000, label: "SLASH_FIX enqueue" });
        expect(fixTask.trigger).toBe("SLASH_FIX");
        const completed = await server.waitForTask((t) => t.id === fixTask.id, { until: ["COMPLETED"], timeoutMs: taskTimeout(env.mode, "completion"), pollMs: 2000, label: "SLASH_FIX completion" });
        expect(completed.status).toBe("COMPLETED");
    });
    it("a follow-on /fix after /review reuses the same status note rather than spamming new ones", async () => {
        const { mrIid } = await seedMr("regression-notereuse");
        const beforeReview = await server.snapshotTaskIds();
        await gitlab.postMrNoteAsDriver(mrIid, "/review");
        const reviewTask = await server.waitForNewTask(beforeReview, (t) => t.mergeRequest?.iid === mrIid && t.trigger === "SLASH_REVIEW", { until: ["COMPLETED"], timeoutMs: taskTimeout(env.mode, "completion"), pollMs: 2000, label: "review completion" });
        expect(reviewTask.status).toBe("COMPLETED");
        expect(reviewTask.statusNoteId).toBeTruthy();
        const beforeFix = await server.snapshotTaskIds();
        await gitlab.postMrNoteAsDriver(mrIid, "/fix --no-plan 处理审查中提到的问题");
        const fixTask = await server.waitForNewTask(beforeFix, (t) => t.mergeRequest?.iid === mrIid && t.trigger === "SLASH_FIX", { until: ["COMPLETED"], timeoutMs: taskTimeout(env.mode, "completion"), pollMs: 2000, label: "follow-on fix completion" });
        expect(fixTask.status).toBe("COMPLETED");
        const notesAfterFix = await gitlab.getMrNotes(mrIid);
        const statusNotesByTrigger = new Map<string, number>();
        for (const note of notesAfterFix) {
            const marker = /<!-- ci-agent:comment-kind=status trigger=([A-Z_]+) -->/.exec(note.body);
            if (!marker)
                continue;
            const trigger = marker[1]!;
            statusNotesByTrigger.set(trigger, (statusNotesByTrigger.get(trigger) ?? 0) + 1);
        }
        expect(statusNotesByTrigger.get("SLASH_REVIEW")).toBe(1);
        expect(statusNotesByTrigger.get("SLASH_FIX")).toBe(1);
    });
    it("a bare `/fix` with no instruction text still creates a task and completes", async () => {
        const { mrIid } = await seedMr("regression-barefix");
        const beforeFix = await server.snapshotTaskIds();
        await gitlab.postMrNoteAsDriver(mrIid, "/fix");
        const fixTask = await server.waitForNewTask(beforeFix, (t) => t.mergeRequest?.iid === mrIid && t.trigger === "MR_FIX_PLAN", { until: ["PENDING", "RUNNING", "COMPLETED"], timeoutMs: taskTimeout(env.mode, "enqueue"), pollMs: 2000, label: "bare /fix enqueue" });
        expect(fixTask.trigger).toBe("MR_FIX_PLAN");
        const completed = await server.waitForTask((t) => t.id === fixTask.id, { until: ["COMPLETED"], timeoutMs: taskTimeout(env.mode, "completion"), pollMs: 2000, label: "bare /fix completion" });
        expect(completed.status).toBe("COMPLETED");
    });
    it("`/fix` without --no-plan produces a plan artifact, not a direct commit", async () => {
        const { mrIid } = await seedMr("regression-fixplan");
        const commitsBefore = (await gitlab.getMrCommits(mrIid)).map(commit => commit.id);
        const beforeFix = await server.snapshotTaskIds();
        await gitlab.postMrNoteAsDriver(mrIid, "/fix implement the requested change for synthetic scenario (plan mode)");
        const fixTask = await server.waitForNewTask(beforeFix, (t) => t.mergeRequest?.iid === mrIid && t.trigger === "MR_FIX_PLAN", { until: ["COMPLETED"], timeoutMs: taskTimeout(env.mode, "completion"), pollMs: 2000, label: "fix-plan completion" });
        expect(fixTask.status).toBe("COMPLETED");
        if (fixTask.command && fixTask.command.kind === "fix") {
            expect(fixTask.command.noPlan).not.toBe(true);
        }
        const commits = await gitlab.getMrCommits(mrIid);
        expect(commits.map(commit => commit.id)).toEqual(commitsBefore);
    });
    it("`/clear-context` creates no task and does not break a subsequent /fix", async () => {
        const { mrIid } = await seedMr("regression-clearcontext");
        const beforeFirstFix = await server.snapshotTaskIds();
        await gitlab.postMrNoteAsDriver(mrIid, "/fix --no-plan 建立上下文");
        await server.waitForNewTask(beforeFirstFix, (t) => t.mergeRequest?.iid === mrIid && t.trigger === "SLASH_FIX", { until: ["COMPLETED"], timeoutMs: taskTimeout(env.mode, "completion"), pollMs: 2000, label: "seed fix completion" });
        const beforeClear = await server.snapshotTaskIds();
        await gitlab.postMrNoteAsDriver(mrIid, "/clear-context");
        const beforeSecondFix = await server.snapshotTaskIds();
        await gitlab.postMrNoteAsDriver(mrIid, "/fix --no-plan 上下文清除后的新修复");
        const secondFix = await server.waitForNewTask(beforeSecondFix, (t) => t.mergeRequest?.iid === mrIid && t.trigger === "SLASH_FIX", { until: ["PENDING", "RUNNING", "COMPLETED"], timeoutMs: taskTimeout(env.mode, "enqueue"), pollMs: 2000, label: "post-clear fix enqueue" });
        const tasksAfterClear = await server.listTasks({ mergeRequestIid: mrIid, excludeIds: beforeClear });
        expect(tasksAfterClear.filter((t) => t.id !== secondFix.id)).toHaveLength(0);
        const completedSecondFix = await server.waitForTask((t) => t.id === secondFix.id, { until: ["COMPLETED"], timeoutMs: taskTimeout(env.mode, "completion"), pollMs: 2000, label: "post-clear fix completion" });
        expect(completedSecondFix.status).toBe("COMPLETED");
    });
    it("`/ci-rebase` creates a dispatchable task that reaches a defined terminal state", async () => {
        const { mrIid } = await seedMr("regression-cirebase");
        const beforeRebase = await server.snapshotTaskIds();
        await gitlab.postMrNoteAsDriver(mrIid, "/ci-rebase");
        const rebaseTask = await server.waitForNewTask(beforeRebase, (t) => t.mergeRequest?.iid === mrIid && t.trigger === "CI_REBASE", {
            until: ["PENDING", "RUNNING", "COMPLETED"],
            failOn: ["IGNORED"],
            timeoutMs: taskTimeout(env.mode, "enqueue"),
            pollMs: 2000,
            label: "/ci-rebase enqueue",
        });
        expect(rebaseTask.trigger).toBe("CI_REBASE");
        const settled = await server.waitForTask((t) => t.id === rebaseTask.id, {
            until: ["COMPLETED", "FAILED", "SUPERSEDED", "CANCELLED"],
            failOn: [],
            timeoutMs: taskTimeout(env.mode, "completion"),
            pollMs: 2000,
            label: "/ci-rebase terminal state",
        });
        expect(["COMPLETED", "FAILED", "SUPERSEDED", "CANCELLED"]).toContain(settled.status);
    });
});
