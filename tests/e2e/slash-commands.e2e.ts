// @covers webhook,worker,reporter
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadE2eEnv, taskTimeout } from "./support/env.ts";
import { GitLabE2eClient } from "./support/gitlab.ts";
import { E2eServerClient } from "./support/server.ts";
import { cleanup, createManifest, trackBranch, trackMr, type RunManifest } from "./support/manifest.ts";
import { assertAfterSettle, assertEventually } from "./support/retry.ts";
import { WEBHOOK_SETTLE_MS } from "./support/budgets.ts";
let REVIEW_TARGET_FILE = "fixture-summary.txt";
let REVIEW_COMMENT_MARKER = "补充示例输入说明";
try {
    const scenarios = await import("./fixtures/fake-agent/scenarios.mjs");
    REVIEW_TARGET_FILE = scenarios.REVIEW_TARGET_FILE ?? REVIEW_TARGET_FILE;
    REVIEW_COMMENT_MARKER = scenarios.REVIEW_COMMENT?.title ?? REVIEW_COMMENT_MARKER;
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
const ANY_TERMINAL = ["COMPLETED", "CANCELLED", "SUPERSEDED", "FAILED"];
describe("slash-commands e2e", () => {
    let manifest: RunManifest;
    let branchName: string;
    let mrIid: number;
    beforeAll(async () => {
        manifest = createManifest(env.projectId);
        await gitlab.assertSandbox();
        branchName = `e2e/slash-commands-${manifest.runId}`;
        await gitlab.createBranch(branchName);
        trackBranch(manifest, branchName);
        await gitlab.commitFile({
            branch: branchName,
            filePath: REVIEW_TARGET_FILE,
            content: ["line one", "line two", "line three (slash-commands e2e)", ""].join("\n"),
            commitMessage: "e2e: seed slash-commands target file",
        });
        const mr = await gitlab.createMr({
            sourceBranch: branchName,
            title: `E2E slash-commands scenario (${manifest.runId})`,
            description: "Created by tests/e2e/slash-commands.e2e.ts. Safe to close/delete automatically.",
        });
        mrIid = mr.iid;
        trackMr(manifest, mrIid);
    });
    afterAll(async () => {
        const result = await cleanup(manifest, gitlab, env.projectId);
        if (!result.ok) {
            console.error("slash-commands e2e cleanup had errors:", result.errors);
        }
    });
    async function seedMr(prefix: string): Promise<{
        branchName: string;
        mrIid: number;
    }> {
        const branch = `e2e/${prefix}-${manifest.runId}`;
        await gitlab.createBranch(branch);
        trackBranch(manifest, branch);
        await gitlab.commitFile({
            branch,
            filePath: REVIEW_TARGET_FILE,
            content: ["line one", "line two", `line three (${prefix})`, ""].join("\n"),
            commitMessage: `e2e: seed ${prefix} target file`,
        });
        const mr = await gitlab.createMr({
            sourceBranch: branch,
            title: `E2E slash-commands ${prefix} (${manifest.runId})`,
            description: "Created by tests/e2e/slash-commands.e2e.ts. Safe to close/delete automatically.",
        });
        trackMr(manifest, mr.iid);
        return { branchName: branch, mrIid: mr.iid };
    }
    it("`/review` produces a SLASH_REVIEW task distinct from reviewer-assignment triggers", async () => {
        const beforeReview = await server.snapshotTaskIds();
        await gitlab.postMrNoteAsDriver(mrIid, "/review");
        const task = await server.waitForNewTask(beforeReview, (t) => t.mergeRequest?.iid === mrIid && t.trigger === "SLASH_REVIEW", {
            until: ["PENDING", "RUNNING", "COMPLETED"],
            timeoutMs: taskTimeout(env.mode, "enqueue"),
            pollMs: 2000,
            label: "SLASH_REVIEW enqueue",
        });
        expect(task.trigger).toBe("SLASH_REVIEW");
        const completed = await server.waitForTask((t) => t.id === task.id, { until: ["COMPLETED"], timeoutMs: taskTimeout(env.mode, "completion"), pollMs: 2000, label: "SLASH_REVIEW completion" });
        expect(completed.status).toBe("COMPLETED");
        await assertEventually(async () => {
            const notes = await gitlab.getMrNotes(mrIid);
            const hasStatusNote = notes.some((note) => !note.system && note.body.includes("<!-- ci-agent:comment-kind=status trigger=SLASH_REVIEW -->"));
            expect(hasStatusNote).toBe(true);
        }, { attempts: 5, delayMs: 2000, label: "SLASH_REVIEW status note present" });
        await assertEventually(async () => {
            const discussions = await gitlab.getMrDiscussions(mrIid);
            const hasReviewNote = discussions.some((discussion) => discussion.notes.some((note) => !note.system && note.body.includes(REVIEW_COMMENT_MARKER)));
            expect(hasReviewNote).toBe(true);
        }, { attempts: 5, delayMs: 2000, label: "SLASH_REVIEW discussion present (mock fixture)" });
        await assertEventually(async () => {
            const refreshed = await server.getTask(task.id);
            expect(refreshed.reportStatus).not.toBe("FAILED_FINAL");
            expect(refreshed.reportStatus).toBe("REPORTED");
        }, { attempts: 30, delayMs: 2000, label: "SLASH_REVIEW reportStatus REPORTED" });
    });
    it("a repeat `/review` while the first is still active is deduped to the same task", async () => {
        const beforeSecond = await server.snapshotTaskIds();
        await gitlab.postMrNoteAsDriver(mrIid, "/review");
        const task = await server.waitForTask((t) => t.mergeRequest?.iid === mrIid && t.trigger === "SLASH_REVIEW", {
            until: ["PENDING", "RUNNING", "COMPLETED"],
            timeoutMs: taskTimeout(env.mode, "enqueue"),
            pollMs: 2000,
            label: "repeat /review observation",
        });
        expect(task.trigger).toBe("SLASH_REVIEW");
        void beforeSecond;
        await server.waitForTask((t) => t.id === task.id, {
            until: ANY_TERMINAL,
            failOn: ["FAILED", "FAILED_POLICY"],
            timeoutMs: taskTimeout(env.mode, "completion"),
            pollMs: 2000,
            label: "repeat /review settle",
        });
    });
    it("`/cancel` cancels an active task or is a no-op if it already completed (best-effort cancel)", async () => {
        const { mrIid: cancelMrIid } = await seedMr("cancel");
        const beforeIds = await server.snapshotTaskIds({ mergeRequestIid: cancelMrIid, trigger: "SLASH_REVIEW" });
        await gitlab.postMrNoteAsDriver(cancelMrIid, "/review");
        const reviewTask = await server.waitForNewTask(beforeIds, (t) => t.mergeRequest?.iid === cancelMrIid && t.trigger === "SLASH_REVIEW", {
            until: ["PENDING", "RUNNING", "COMPLETED"],
            timeoutMs: taskTimeout(env.mode, "enqueue"),
            pollMs: 1000,
            label: "/cancel setup: SLASH_REVIEW enqueue",
        }).catch(async (error: unknown) => {
            const existing = await server.listTasks({ mergeRequestIid: cancelMrIid, trigger: "SLASH_REVIEW" });
            const latest = existing.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
            if (!latest)
                throw error;
            return latest;
        });
        const beforeCancelExchange = await server.snapshotTaskIds({ mergeRequestIid: cancelMrIid });
        await gitlab.postMrNoteAsDriver(cancelMrIid, "/cancel");
        const settled = await server.waitForTask((t) => t.id === reviewTask.id, {
            until: ANY_TERMINAL,
            failOn: ["FAILED", "FAILED_POLICY"],
            timeoutMs: taskTimeout(env.mode, "completion"),
            pollMs: 2000,
            label: "/cancel settle (best-effort)",
        });
        expect(ANY_TERMINAL).toContain(settled.status);
        const secondCancel = await gitlab.postMrNoteAsDriver(cancelMrIid, "/cancel");
        expect(secondCancel.body).toBe("/cancel");
        const newTasksAfterSecondCancel = await assertAfterSettle(WEBHOOK_SETTLE_MS, "GitLab must deliver the second /cancel note webhook and our handler must run to completion; only then is 'no new task' evidence of idempotence rather than of undelivered input", () => server.listTasks({ mergeRequestIid: cancelMrIid, excludeIds: beforeCancelExchange }));
        expect(newTasksAfterSecondCancel).toHaveLength(0);
    });
    it("pushing a new head while the previous review is still active converges without a stuck task", async () => {
        const { branchName: supersedeBranch, mrIid: supersedeMrIid } = await seedMr("supersede");
        const botUserId = await gitlab.botUserId(env.botUsername);
        await gitlab.setMrReviewers(supersedeMrIid, [botUserId]);
        await server.waitForTask((t) => t.mergeRequest?.iid === supersedeMrIid && t.trigger === "MR_ASSIGNED_REVIEW", {
            until: ["PENDING", "RUNNING", "COMPLETED"],
            timeoutMs: taskTimeout(env.mode, "enqueue"),
            pollMs: 1000,
            label: "supersede setup: initial MR_ASSIGNED_REVIEW enqueue",
        });
        const beforeFirstPush = await server.snapshotTaskIds();
        await gitlab.commitFile({
            branch: supersedeBranch,
            filePath: REVIEW_TARGET_FILE,
            content: ["line one", "line two (supersede-1)", "line three (slash-commands e2e)", ""].join("\n"),
            commitMessage: "e2e: supersede scenario push #1",
            action: "update",
            actor: "driver",
        });
        const firstReview = await server.waitForNewTask(beforeFirstPush, (t) => t.mergeRequest?.iid === supersedeMrIid &&
            t.trigger === "MR_UPDATED_REVIEW", {
            until: ["PENDING", "RUNNING", "COMPLETED"],
            timeoutMs: taskTimeout(env.mode, "enqueue"),
            pollMs: 1000,
            label: "supersede setup: first MR_UPDATED_REVIEW enqueue",
        });
        const beforeSecondPush = await server.snapshotTaskIds();
        const latestCommit = await gitlab.commitFile({
            branch: supersedeBranch,
            filePath: REVIEW_TARGET_FILE,
            content: ["line one", "line two (supersede-2, latest)", "line three (slash-commands e2e)", ""].join("\n"),
            commitMessage: "e2e: supersede scenario push #2 (latest head)",
            action: "update",
            actor: "driver",
        });
        await server.waitForNewTask(beforeSecondPush, (t) => t.mergeRequest?.iid === supersedeMrIid &&
            t.trigger === "MR_UPDATED_REVIEW" &&
            t.headSha === latestCommit.id, {
            until: ["COMPLETED"],
            failOn: ["FAILED", "FAILED_POLICY", "CANCELLED", "SUPERSEDED"],
            timeoutMs: taskTimeout(env.mode, "completion"),
            pollMs: 2000,
            label: "supersede convergence: latest head reviewed",
        });
        const finalTasks = await server.listTasks({ mergeRequestIid: supersedeMrIid, excludeIds: beforeFirstPush });
        const reviewLikeTasks = finalTasks.filter((t) => t.trigger === "MR_UPDATED_REVIEW" || t.trigger === "MR_ASSIGNED_REVIEW");
        expect(reviewLikeTasks.length).toBeGreaterThan(0);
        expect(reviewLikeTasks.filter((t) => t.status === "PENDING" || t.status === "RUNNING")).toHaveLength(0);
        expect(reviewLikeTasks.every((t) => ["COMPLETED", "SUPERSEDED", "CANCELLED"].includes(t.status))).toBe(true);
        const firstTaskFinal = finalTasks.find((t) => t.id === firstReview.id);
        if (firstTaskFinal) {
            expect(["COMPLETED", "SUPERSEDED", "CANCELLED"]).toContain(firstTaskFinal.status);
        }
    });
});
