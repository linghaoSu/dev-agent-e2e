// @covers webhook,worker,reporter
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Task } from "../../packages/shared/src/types.ts";
import type { ReviewViewResponse } from "../../packages/shared/src/review-view.ts";
import { loadE2eEnv, taskTimeout } from "./support/env.ts";
import { GitLabE2eClient } from "./support/gitlab.ts";
import { E2eServerClient } from "./support/server.ts";
import { cleanup, createManifest, trackBranch, trackMr, type RunManifest } from "./support/manifest.ts";
import { assertEventually } from "./support/retry.ts";
import { pollBudget } from "./support/budgets.ts";
import { REVIEW_TARGET_FILE, REVIEW_VIEW_BATCH_TITLE, REVIEW_VIEW_UNIT_TITLE, } from "./fixtures/fake-agent/scenarios.mjs";
const env = loadE2eEnv();
const gitlab = new GitLabE2eClient({
    gitlabUrl: env.gitlabUrl,
    projectId: env.projectId,
    expectedProjectPath: env.expectedProjectPath,
    botToken: env.botToken,
    driverToken: env.driverToken,
});
const server = new E2eServerClient({ baseUrl: env.baseUrl });
const REVIEW_STATUS_MARKER = "<!-- ci-agent:comment-kind=status trigger=MR_ASSIGNED_REVIEW -->";
const TASK_RECORD_PREFIX = "- 完整任务记录: ";
const REVIEW_VIEW_LINE = /^- 审查视图: (\S*\/reviews\/([^/\s]+))$/;
function hunkIdsOfDiff(response: ReviewViewResponse): string[] {
    return (response.diff?.files ?? []).flatMap((file) => file.hunks.map((hunk) => hunk.hunkId));
}
function hunkIdsOfUnits(response: ReviewViewResponse): string[] {
    return (response.content?.units ?? []).flatMap((unit) => unit.hunkIds);
}
describe("review-view e2e", () => {
    let manifest: RunManifest;
    let mrIid: number;
    let tasksBeforeReview: ReadonlySet<string>;
    let reviewTask: Task | undefined;
    let viewId: string | undefined;
    let viewTask: Task | undefined;
    let readyUnitCount = 0;
    beforeAll(async () => {
        manifest = createManifest(env.projectId);
        await gitlab.assertSandbox();
        const switched = await server.setProjectReviewView(env.projectId, "on");
        expect(switched).toMatchObject({
            mode: "on",
            lock: null,
            effective: { enabled: true, source: { layer: "project", projectId: env.projectId } },
        });
        const timed = await server.setProjectReviewViewTiming(env.projectId, "immediate");
        expect(timed).toMatchObject({
            timing: "immediate",
            effectiveTiming: { timing: "immediate", source: { layer: "project", projectId: env.projectId } },
        });
        const branchName = `e2e/review-view-${manifest.runId}`;
        await gitlab.createBranch(branchName);
        trackBranch(manifest, branchName);
        await gitlab.commitFile({
            branch: branchName,
            filePath: REVIEW_TARGET_FILE,
            content: ["line one", "line two", "line three (review view)", ""].join("\n"),
            commitMessage: "e2e: seed review view target file",
        });
        const mr = await gitlab.createMr({
            sourceBranch: branchName,
            title: `E2E review view scenario (${manifest.runId})`,
            description: "Created by tests/e2e/review-view.e2e.ts. Safe to close/delete automatically.",
        });
        mrIid = mr.iid;
        trackMr(manifest, mrIid);
    });
    afterAll(async () => {
        const result = await cleanup(manifest, gitlab, env.projectId);
        if (!result.ok) {
            console.error("review-view e2e cleanup had errors:", result.errors);
        }
    });
    it("runs the bot review on the MR", async () => {
        tasksBeforeReview = await server.snapshotTaskIds();
        const botUserId = await gitlab.botUserId(env.botUsername);
        await gitlab.setMrReviewers(mrIid, [botUserId]);
        reviewTask = await server.waitForNewTask(tasksBeforeReview, (task) => task.mergeRequest?.iid === mrIid && task.trigger === "MR_ASSIGNED_REVIEW", {
            until: ["COMPLETED"],
            timeoutMs: taskTimeout(env.mode, "completion"),
            pollMs: 3000,
            label: "MR_ASSIGNED_REVIEW completion",
        });
        expect(reviewTask.status).toBe("COMPLETED");
    });
    it("links the review view on the line after the task record in the status note", async () => {
        expect(reviewTask, "the review case did not complete").toBeDefined();
        const link = await assertEventually(async () => {
            const notes = await gitlab.getMrNotes(mrIid);
            const statusNotes = notes.filter((note) => !note.system && note.body.includes(REVIEW_STATUS_MARKER));
            expect(statusNotes.length, "no MR_ASSIGNED_REVIEW status note yet").toBeGreaterThan(0);
            const followers = statusNotes.map((note) => {
                const lines = note.body.split("\n");
                const recordIndex = lines.findIndex((line) => line.startsWith(TASK_RECORD_PREFIX));
                return recordIndex >= 0 ? (lines[recordIndex + 1] ?? "") : undefined;
            });
            const match = followers
                .map((line) => (line === undefined ? null : REVIEW_VIEW_LINE.exec(line)))
                .find((found) => found !== null);
            expect(match, `no status note has the review view link right after "${TASK_RECORD_PREFIX.trim()}"; ` +
                `lines found there: ${JSON.stringify(followers)}`).toBeDefined();
            return { url: match![1]!, id: decodeURIComponent(match![2]!) };
        }, { ...pollBudget(env.mode, "reportWriteback"), label: "review status note links the review view" });
        viewId = link.id;
        expect(viewId).not.toBe("");
    });
    it("generates the view: MR_REVIEW_VIEW completes and the view is READY", async () => {
        expect(viewId, "no review view id was parsed from the status note").toBeDefined();
        const id = viewId!;
        viewTask = await server.waitForNewTask(tasksBeforeReview, (task) => task.mergeRequest?.iid === mrIid && task.trigger === "MR_REVIEW_VIEW", {
            until: ["COMPLETED"],
            timeoutMs: taskTimeout(env.mode, "completion"),
            pollMs: 3000,
            label: "MR_REVIEW_VIEW completion",
        });
        const response = await server.getReviewView(id);
        expect(response.view.status, `view ${id} is ${response.view.status}: ${response.view.statusReason ?? "<no reason>"}; ` +
            `fatal=${JSON.stringify(response.validation?.fatal ?? [])}`).toBe("READY");
        expect(response.view.viewTaskId).toBe(viewTask.id);
        expect(response.view.reviewTaskId).toBe(reviewTask!.id);
        expect(response.view.mergeRequestIid).toBe(mrIid);
        expect(response.readOnly).toBe(false);
        const diffHunks = hunkIdsOfDiff(response);
        expect(diffHunks.length, "the stored diff has no hunks").toBeGreaterThan(0);
        const unitHunks = hunkIdsOfUnits(response);
        expect([...unitHunks].sort()).toEqual([...diffHunks].sort());
        expect(response.capabilities.approve).toBe(false);
        expect(response.capabilities.adopt).toBe(false);
        const units = response.content?.units ?? [];
        expect([...(response.content?.readingOrder ?? [])].sort()).toEqual(units.map((unit) => unit.unitId).sort());
        expect(units.every((unit) => unit.role !== undefined)).toBe(true);
        expect(response.content?.layout).toBe("diff");
        expect(response.content?.batch.title).toBe(REVIEW_VIEW_BATCH_TITLE);
        expect(response.content?.units).toHaveLength(1);
        expect(response.content?.units[0]).toMatchObject({
            title: REVIEW_VIEW_UNIT_TITLE,
            tier: "human",
            selfAssessment: { level: "clean" },
            role: "core",
            suggestion: { verdict: "approve", items: [] },
        });
        expect(response.content?.readingOrder).toEqual(["u1"]);
        readyUnitCount = response.content?.units.length ?? 0;
        const ref = await server.getMergeRequestReviewView(env.projectId, mrIid);
        expect(ref).toEqual({ id, status: "READY" });
    });
    it("closing the MR makes the view read-only, keeps its content, and refuses regenerate", async () => {
        expect(viewId, "no review view id was parsed from the status note").toBeDefined();
        expect(readyUnitCount, "the view never reached READY").toBeGreaterThan(0);
        const id = viewId!;
        await gitlab.closeMr(mrIid);
        const closed = await assertEventually(async () => {
            const response = await server.getReviewView(id);
            expect(response.view.status).toBe("CLOSED");
            return response;
        }, { ...pollBudget(env.mode, "remoteState"), label: "review view CLOSED after the MR closed" });
        expect(closed.readOnly).toBe(true);
        expect(closed.view.closedAt).toBeTruthy();
        expect(closed.capabilities.regenerate).toBe(false);
        expect(closed.content, "the closed view lost its content").toBeDefined();
        expect(closed.content!.units).toHaveLength(readyUnitCount);
        expect([...hunkIdsOfUnits(closed)].sort()).toEqual([...hunkIdsOfDiff(closed)].sort());
        const ref = await server.getMergeRequestReviewView(env.projectId, mrIid);
        expect(ref).toEqual({ id, status: "CLOSED" });
        const beforeRegenerate = await server.snapshotTaskIds({ mergeRequestIid: mrIid });
        const regenerate = await server.regenerateReviewView(id);
        expect(regenerate.status).toBe(409);
        expect(regenerate.body).toMatchObject({ error: "review_view_closed" });
        expect(await server.listTasks({ mergeRequestIid: mrIid, excludeIds: beforeRegenerate })).toHaveLength(0);
    });
});
