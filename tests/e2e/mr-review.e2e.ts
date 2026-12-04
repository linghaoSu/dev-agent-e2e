// @covers webhook,worker,reporter
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadE2eEnv, taskTimeout } from "./support/env.ts";
import { GitLabE2eClient } from "./support/gitlab.ts";
import { E2eServerClient } from "./support/server.ts";
import { cleanup, createManifest, trackBranch, trackMr, type RunManifest } from "./support/manifest.ts";
import { assertEventually } from "./support/retry.ts";
import { pollBudget } from "./support/budgets.ts";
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
describe("mr-review e2e", () => {
    let manifest: RunManifest;
    let branchName: string;
    let mrIid: number;
    let tasksBeforeRun: ReadonlySet<string>;
    beforeAll(async () => {
        manifest = createManifest(env.projectId);
        await gitlab.assertSandbox();
        tasksBeforeRun = await server.snapshotTaskIds();
        branchName = `e2e/mr-review-${manifest.runId}`;
        await gitlab.createBranch(branchName);
        trackBranch(manifest, branchName);
        await gitlab.commitFile({
            branch: branchName,
            filePath: REVIEW_TARGET_FILE,
            content: [
                "line one",
                "line two",
                "line three (this is the reviewed line)",
                "",
            ].join("\n"),
            commitMessage: "e2e: seed review target file",
        });
        const mr = await gitlab.createMr({
            sourceBranch: branchName,
            title: `E2E MR review scenario (${manifest.runId})`,
            description: "Created by tests/e2e/mr-review.e2e.ts. Safe to close/delete automatically.",
        });
        mrIid = mr.iid;
        trackMr(manifest, mrIid);
    });
    afterAll(async () => {
        const result = await cleanup(manifest, gitlab, env.projectId);
        if (!result.ok) {
            console.error("mr-review e2e cleanup had errors:", result.errors);
        }
    });
    it("triggers a review task when the bot self-assigns as reviewer", async () => {
        const botUserId = await gitlab.botUserId(env.botUsername);
        await gitlab.setMrReviewers(mrIid, [botUserId]);
        await server.waitForTask((task) => task.mergeRequest?.iid === mrIid && task.trigger === "MR_ASSIGNED_REVIEW", {
            until: ["PENDING", "RUNNING", "COMPLETED"],
            timeoutMs: taskTimeout(env.mode, "enqueue"),
            pollMs: 2000,
            label: "MR_ASSIGNED_REVIEW enqueue",
        }).catch((error) => {
            throw new Error(`reviewer payload 未触发 review 任务入队 (MR iid=${mrIid}): ${error instanceof Error ? error.message : error}`);
        });
    });
    it("completes the review task and reports it back to the MR", async () => {
        const completed = await server.waitForNewTask(tasksBeforeRun, (task) => task.mergeRequest?.iid === mrIid &&
            task.trigger === "MR_ASSIGNED_REVIEW", {
            until: ["COMPLETED"],
            timeoutMs: taskTimeout(env.mode, "completion"),
            pollMs: 3000,
            label: "MR_ASSIGNED_REVIEW completion",
        });
        expect(completed.status).toBe("COMPLETED");
        await assertEventually(async () => {
            const discussions = await gitlab.getMrDiscussions(mrIid);
            const hasReviewNote = discussions.some((discussion) => discussion.notes.some((note) => !note.system));
            expect(hasReviewNote).toBe(true);
            const hasFixtureMarker = discussions.some((discussion) => discussion.notes.some((note) => note.body.includes(REVIEW_COMMENT_MARKER)));
            expect(hasFixtureMarker).toBe(true);
        }, { attempts: 5, delayMs: 2000, label: "MR review discussion present" });
        await assertEventually(async () => {
            const task = await server.getTask(completed.id);
            expect(task.reportStatus).not.toBe("FAILED_FINAL");
            expect(task.reportStatus).toBe("REPORTED");
        }, { ...pollBudget(env.mode, "reportWriteback"), label: "review task reportStatus REPORTED" });
        const reported = await server.getTask(completed.id);
        const funnel = reported.reviewExtractionFunnel;
        expect(funnel).toBeDefined();
        if (funnel) {
            expect(funnel.parsedBlocks).toBeLessThanOrEqual(funnel.candidateBlocks);
            expect(funnel.candidateBlocks).toBe(1);
            expect(funnel.parsedBlocks).toBe(1);
            expect(funnel.extractedComments).toBe(1);
        }
    });
    it("re-reviews on a follow-up push", async () => {
        const beforeSecondPush = await server.snapshotTaskIds();
        await gitlab.commitFile({
            branch: branchName,
            filePath: REVIEW_TARGET_FILE,
            content: [
                "line one",
                "line two (updated)",
                "line three (this is the reviewed line)",
                "line four (new)",
                "",
            ].join("\n"),
            commitMessage: "e2e: follow-up push to trigger re-review",
            action: "update",
            actor: "driver",
        });
        const updated = await server.waitForNewTask(beforeSecondPush, (task) => task.mergeRequest?.iid === mrIid &&
            task.trigger === "MR_UPDATED_REVIEW", {
            until: ["COMPLETED"],
            timeoutMs: taskTimeout(env.mode, "completion"),
            pollMs: 2000,
            label: "MR_UPDATED_REVIEW completion",
        });
        expect(updated.status).toBe("COMPLETED");
    });
    it("stops producing new tasks once the MR is closed", async () => {
        const headSha = (await gitlab.getMrCommits(mrIid))[0]?.id;
        expect(headSha).toBeTruthy();
        await gitlab.closeMr(mrIid);
        const probe = {
            object_kind: "merge_request",
            user: { username: env.botUsername },
            project: { id: env.projectId, path_with_namespace: await gitlab.pathWithNamespace() },
            object_attributes: {
                iid: mrIid,
                title: `E2E MR review scenario (${manifest.runId})`,
                state: "opened",
                action: "update",
                source_branch: branchName,
                target_branch: await gitlab.defaultBranch(),
                last_commit: { id: headSha },
            },
            changes: { reviewers: { previous: [], current: [{ username: env.botUsername }] } },
        };
        const probeOnce = async () => {
            const response = await fetch(`${env.baseUrl}/gitlab/webhook`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(env.webhookSecret ? { "X-Gitlab-Token": env.webhookSecret } : {}),
                },
                body: JSON.stringify(probe),
            });
            return { status: response.status, body: await response.json() };
        };
        expect((await probeOnce()).status).toBe(200);
        await assertEventually(async () => {
            expect((await probeOnce()).body).toMatchObject({ reason: "merge_request_lifecycle_closed" });
        }, { ...pollBudget(env.mode, "remoteState"), label: "server lifecycle CLOSED for this MR" });
        const beforeCommand = await server.snapshotTaskIds();
        const note = await gitlab.postMrNoteAsDriver(mrIid, "/review");
        expect(note.body).toBe("/review");
        await assertEventually(async () => {
            const notes = await gitlab.getMrNotes(mrIid);
            expect(notes.some((n) => n.author.username === env.botUsername && n.body.includes("`/review` 未执行") && n.body.includes("这个 MR 已关闭"))).toBe(true);
        }, { ...pollBudget(env.mode, "remoteNote"), label: "bot explains the ignored /review on the closed MR" });
        const tasksAfterClose = await server.listTasks({ mergeRequestIid: mrIid, excludeIds: beforeCommand });
        expect(tasksAfterClose).toHaveLength(0);
        const lifecycleAfter = (await probeOnce()).body as {
            reason?: string;
        };
        expect(lifecycleAfter.reason === "merge_request_lifecycle_closed", "the lifecycle did not stay CLOSED across the stimulus, so the zero above proves " +
            "nothing about the CLOSED guards. " +
            `Probe answered ${JSON.stringify(lifecycleAfter.reason ?? lifecycleAfter)}.`).toBe(true);
    });
    let readdMrIid: number;
    let readdBranch: string;
    let readdFirstReview: {
        id: string;
        headSha?: string;
    };
    it("D-17: reviews a fresh MR the bot self-assigns as reviewer", async () => {
        readdBranch = `e2e/mr-review-readd-${manifest.runId}`;
        await gitlab.createBranch(readdBranch);
        trackBranch(manifest, readdBranch);
        await gitlab.commitFile({
            branch: readdBranch,
            filePath: REVIEW_TARGET_FILE,
            content: ["line one", "line two", "line three (reviewer re-add)", ""].join("\n"),
            commitMessage: "e2e: seed reviewer re-add target file",
        });
        const mr = await gitlab.createMr({
            sourceBranch: readdBranch,
            title: `E2E MR reviewer re-add scenario (${manifest.runId})`,
            description: "Created by tests/e2e/mr-review.e2e.ts. Safe to close/delete automatically.",
        });
        readdMrIid = mr.iid;
        trackMr(manifest, readdMrIid);
        const before = await server.snapshotTaskIds({ mergeRequestIid: readdMrIid });
        await gitlab.setMrReviewers(readdMrIid, [await gitlab.botUserId(env.botUsername)]);
        const first = await server.waitForNewTask(before, (task) => task.mergeRequest?.iid === readdMrIid && task.trigger === "MR_ASSIGNED_REVIEW", {
            until: ["COMPLETED"],
            timeoutMs: taskTimeout(env.mode, "completion"),
            pollMs: 3000,
            label: "D-17 first MR_ASSIGNED_REVIEW completion",
        });
        expect(first.headSha).toBeTruthy();
        readdFirstReview = { id: first.id, headSha: first.headSha };
    });
    it("D-17: reviews the same head again after the bot is removed and re-added as reviewer", async () => {
        expect(readdFirstReview, "the previous case did not complete the first review").toBeDefined();
        const botUserId = await gitlab.botUserId(env.botUsername);
        const before = await server.snapshotTaskIds({ mergeRequestIid: readdMrIid });
        await gitlab.setMrReviewers(readdMrIid, []);
        const probe = {
            object_kind: "merge_request",
            user: { username: "e2e-readd-probe" },
            project: { id: env.projectId, path_with_namespace: await gitlab.pathWithNamespace() },
            object_attributes: {
                iid: readdMrIid,
                title: `E2E MR reviewer re-add scenario (${manifest.runId})`,
                state: "opened",
                action: "update",
                source_branch: readdBranch,
                target_branch: await gitlab.defaultBranch(),
                last_commit: { id: readdFirstReview.headSha },
            },
            changes: { reviewers: { previous: [], current: [{ username: env.botUsername }] } },
        };
        const probeOnce = async () => {
            const response = await fetch(`${env.baseUrl}/gitlab/webhook`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(env.webhookSecret ? { "X-Gitlab-Token": env.webhookSecret } : {}),
                },
                body: JSON.stringify(probe),
            });
            return { status: response.status, body: await response.json() as {
                    reason?: string;
                } };
        };
        expect((await probeOnce()).status).toBe(200);
        await assertEventually(async () => {
            expect((await probeOnce()).body).toMatchObject({ reason: "merge_request_lifecycle_closed" });
        }, { ...pollBudget(env.mode, "remoteState"), label: "D-17 server lifecycle CLOSED after the bot's removal" });
        await gitlab.setMrReviewers(readdMrIid, [botUserId]);
        const again = await server.waitForNewTask(before, (task) => task.mergeRequest?.iid === readdMrIid && task.trigger === "MR_ASSIGNED_REVIEW", {
            until: ["COMPLETED"],
            timeoutMs: taskTimeout(env.mode, "completion"),
            pollMs: 3000,
            label: "D-17 MR_ASSIGNED_REVIEW after reviewer re-add",
        }).catch((error) => {
            throw new Error(`移除再加回机器人评审人后没有重新评审 (MR iid=${readdMrIid})，D-17 回归: ${error instanceof Error ? error.message : error}`);
        });
        expect(again.id).not.toBe(readdFirstReview.id);
        expect(again.headSha).toBe(readdFirstReview.headSha);
    });
});
