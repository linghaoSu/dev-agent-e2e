// @covers webhook,plan
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadE2eEnv, taskTimeout } from "./support/env.ts";
import { GitLabE2eClient } from "./support/gitlab.ts";
import { E2eServerClient } from "./support/server.ts";
import { cleanup, createManifest, trackBranch, trackIssue, trackMr, type RunManifest } from "./support/manifest.ts";
import { assertAfterSettle, assertEventually } from "./support/retry.ts";
import { pollBudget, WEBHOOK_SETTLE_MS } from "./support/budgets.ts";
const env = loadE2eEnv();
const gitlab = new GitLabE2eClient({
    gitlabUrl: env.gitlabUrl,
    projectId: env.projectId,
    expectedProjectPath: env.expectedProjectPath,
    botToken: env.botToken,
    driverToken: env.driverToken,
    guestToken: env.guestToken,
});
const server = new E2eServerClient({ baseUrl: env.baseUrl });
const WEBHOOK_URL = `${env.baseUrl}/gitlab/webhook`;
async function postWebhook(body: unknown, headers: Record<string, string> = {}): Promise<{
    status: number;
    body: unknown;
}> {
    const response = await fetch(WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
    });
    const text = await response.text();
    let parsed: unknown;
    try {
        parsed = text ? JSON.parse(text) : undefined;
    }
    catch {
        parsed = text;
    }
    return { status: response.status, body: parsed };
}
function notePayload(input: {
    note: string;
    username: string;
    mergeRequestIid: number;
    sourceBranch: string;
    targetBranch: string;
}): Record<string, unknown> {
    return {
        object_kind: "note",
        event_type: "note",
        user: { id: 1, username: input.username },
        project: {
            id: env.projectId,
            path_with_namespace: env.expectedProjectPath,
        },
        object_attributes: { note: input.note, noteable_type: "MergeRequest" },
        merge_request: {
            iid: input.mergeRequestIid,
            title: "negative e2e note payload",
            state: "opened",
            action: "update",
            source_branch: input.sourceBranch,
            target_branch: input.targetBranch,
        },
    };
}
function webhookSecretHeaders(): Record<string, string> {
    return env.webhookSecret ? { "X-Gitlab-Token": env.webhookSecret } : {};
}
describe("negative/defensive e2e", () => {
    let manifest: RunManifest;
    beforeAll(async () => {
        manifest = createManifest(env.projectId);
        await gitlab.assertSandbox();
    });
    afterAll(async () => {
        const result = await cleanup(manifest, gitlab, env.projectId);
        if (!result.ok) {
            console.error("negative e2e cleanup had errors:", result.errors);
        }
    });
    it.skipIf(!env.webhookSecret)("rejects a webhook with a wrong X-Gitlab-Token with 401 and does not parse the payload", async () => {
        const branchName = `e2e/negative-secret-${manifest.runId}`;
        await gitlab.createBranch(branchName);
        trackBranch(manifest, branchName);
        const mr = await gitlab.createMr({
            sourceBranch: branchName,
            title: `E2E negative secret scenario (${manifest.runId})`,
        });
        trackMr(manifest, mr.iid);
        const payload = notePayload({
            note: "/review",
            username: env.botUsername,
            mergeRequestIid: mr.iid,
            sourceBranch: branchName,
            targetBranch: mr.target_branch,
        });
        const wrong = await postWebhook(payload, { "X-Gitlab-Token": `${env.webhookSecret}-wrong` });
        expect(wrong.status).toBe(401);
        expect(wrong.body).toEqual({ error: "Invalid GitLab webhook token" });
        const correct = await postWebhook(payload, { "X-Gitlab-Token": env.webhookSecret! });
        expect(correct.status).toBe(200);
    });
    it("ignores a slash command note authored by the bot itself (no task created)", async () => {
        const branchName = `e2e/negative-botnote-${manifest.runId}`;
        await gitlab.createBranch(branchName);
        trackBranch(manifest, branchName);
        const mr = await gitlab.createMr({
            sourceBranch: branchName,
            title: `E2E negative bot-note scenario (${manifest.runId})`,
        });
        trackMr(manifest, mr.iid);
        const beforeNote = await server.snapshotTaskIds();
        const payload = notePayload({
            note: "/review",
            username: env.botUsername,
            mergeRequestIid: mr.iid,
            sourceBranch: branchName,
            targetBranch: mr.target_branch,
        });
        const response = await postWebhook(payload, webhookSecretHeaders());
        expect(response.status).toBe(200);
        expect(response.body).toEqual({ status: "ignored" });
        const tasks = await server.listTasks({ mergeRequestIid: mr.iid, excludeIds: beforeNote });
        expect(tasks).toHaveLength(0);
    });
    it.skipIf(!env.guestToken)("rejects /fix from a non-Developer actor with a rejection note and no task", async () => {
        const branchName = `e2e/negative-devaccess-${manifest.runId}`;
        await gitlab.createBranch(branchName);
        trackBranch(manifest, branchName);
        const mr = await gitlab.createMr({
            sourceBranch: branchName,
            title: `E2E negative developer-access scenario (${manifest.runId})`,
        });
        trackMr(manifest, mr.iid);
        const guestAccess = await gitlab.projectAccessLevel(env.guestToken!);
        expect(guestAccess, `E2E_GUEST_TOKEN must belong to an account with less than Developer (30) access on project ${env.projectId}, got access_level=${guestAccess}`).toBeLessThan(30);
        const beforeNote = await server.snapshotTaskIds();
        const note = await gitlab.postMrNoteAsGuest(mr.iid, "/fix 修复xxx");
        expect(note.body).toContain("/fix 修复xxx");
        await assertEventually(async () => {
            const notes = await gitlab.getMrNotes(mr.iid);
            const hasRejection = notes.some((n) => n.body.includes("仅 Developer 及以上项目成员可执行该命令"));
            expect(hasRejection).toBe(true);
        }, { ...pollBudget(env.mode, "remoteNote"), label: "developer-access rejection note" });
        const tasks = await server.listTasks({ mergeRequestIid: mr.iid, excludeIds: beforeNote });
        expect(tasks).toHaveLength(0);
    });
    it("silently ignores an unknown slash command word", async () => {
        const branchName = `e2e/negative-unknowncmd-${manifest.runId}`;
        await gitlab.createBranch(branchName);
        trackBranch(manifest, branchName);
        const mr = await gitlab.createMr({
            sourceBranch: branchName,
            title: `E2E negative unknown-command scenario (${manifest.runId})`,
        });
        trackMr(manifest, mr.iid);
        const beforeNote = await server.snapshotTaskIds();
        const payload = notePayload({
            note: "/notacommand foo",
            username: "alice-nonbot",
            mergeRequestIid: mr.iid,
            sourceBranch: branchName,
            targetBranch: mr.target_branch,
        });
        const response = await postWebhook(payload, webhookSecretHeaders());
        expect(response.status).toBe(200);
        expect(response.body).toEqual({ status: "ignored" });
        const tasks = await server.listTasks({ mergeRequestIid: mr.iid, excludeIds: beforeNote });
        expect(tasks).toHaveLength(0);
    });
    it("returns 400 for a malformed (but recognized) slash command", async () => {
        const branchName = `e2e/negative-malformedcmd-${manifest.runId}`;
        await gitlab.createBranch(branchName);
        trackBranch(manifest, branchName);
        const mr = await gitlab.createMr({
            sourceBranch: branchName,
            title: `E2E negative malformed-command scenario (${manifest.runId})`,
        });
        trackMr(manifest, mr.iid);
        const beforeNote = await server.snapshotTaskIds();
        const payload = notePayload({
            note: "/session badaction",
            username: "alice-nonbot",
            mergeRequestIid: mr.iid,
            sourceBranch: branchName,
            targetBranch: mr.target_branch,
        });
        const response = await postWebhook(payload, webhookSecretHeaders());
        expect(response.status).toBe(400);
        expect(response.body).toEqual({
            error: "Invalid GitLab webhook payload",
            reason: "invalid slash command",
        });
        const tasks = await server.listTasks({ mergeRequestIid: mr.iid, excludeIds: beforeNote });
        expect(tasks).toHaveLength(0);
    });
    it("serves /api/tasks without authentication when OAuth is not configured", async () => {
        const response = await fetch(`${env.baseUrl}/api/tasks`);
        expect(response.status).toBe(200);
    });
    it("ignores /review once the MR lifecycle has been closed", async () => {
        const branchName = `e2e/negative-closedmr-${manifest.runId}`;
        await gitlab.createBranch(branchName);
        trackBranch(manifest, branchName);
        const mr = await gitlab.createMr({
            sourceBranch: branchName,
            title: `E2E negative closed-MR scenario (${manifest.runId})`,
        });
        trackMr(manifest, mr.iid);
        const botUserId = await gitlab.botUserId(env.botUsername);
        await gitlab.setMrReviewers(mr.iid, [botUserId]);
        const seed = await server.waitForTask((task) => task.mergeRequest?.iid === mr.iid && task.trigger === "MR_ASSIGNED_REVIEW", { until: ["PENDING", "RUNNING", "COMPLETED"], timeoutMs: taskTimeout(env.mode, "enqueue"), pollMs: 2000, label: "lifecycle seed review task" });
        const seedHeadSha = seed.headSha;
        expect(seedHeadSha).toBeTruthy();
        const closedGeneration = seed.generation ?? 1;
        await gitlab.closeMr(mr.iid);
        const probe = {
            object_kind: "merge_request",
            user: { username: env.botUsername },
            project: { id: env.projectId, path_with_namespace: await gitlab.pathWithNamespace() },
            object_attributes: {
                iid: mr.iid,
                title: `E2E negative closed-MR scenario (${manifest.runId})`,
                state: "opened",
                action: "update",
                source_branch: branchName,
                target_branch: await gitlab.defaultBranch(),
                last_commit: { id: seedHeadSha },
            },
            changes: { reviewers: { previous: [], current: [{ username: env.botUsername }] } },
        };
        const probeOnce = async () => postWebhook(probe, webhookSecretHeaders());
        expect((await probeOnce()).status).toBe(200);
        await assertEventually(async () => {
            expect((await probeOnce()).body).toMatchObject({ reason: "merge_request_lifecycle_closed" });
        }, { ...pollBudget(env.mode, "remoteState"), label: "server lifecycle CLOSED for this MR" });
        const beforeNote = await server.snapshotTaskIds();
        const note = await gitlab.postMrNoteAsDriver(mr.iid, "/review");
        expect(note.body).toBe("/review");
        await assertAfterSettle(WEBHOOK_SETTLE_MS, "give GitLab's webhook delivery for this note time to wrongly create a task", async () => {
            const tasksNow = await server.listTasks({ mergeRequestIid: mr.iid, excludeIds: beforeNote });
            const probeBody = (await probeOnce()).body as {
                reason?: string;
            };
            const stillClosed = probeBody.reason === "merge_request_lifecycle_closed";
            const describeTask = (task: (typeof tasksNow)[number]) => [
                task.id,
                `trigger=${task.trigger}`,
                `status=${task.status}`,
                `gen=${task.generation ?? "-"}`,
                `closedGen=${closedGeneration}`,
                `head=${task.headSha ?? "-"}`,
                `seedHead=${seedHeadSha}`,
                `created=${task.createdAt}`,
                `seedCreated=${seed.createdAt}`,
                `dedupe=${task.dedupeKey}`,
                `rerun=${task.rerunReason ?? "-"}`,
                `err=${task.errorMessage ?? "-"}`,
            ].join(" ");
            const rowReport = tasksNow.length === 0 ? "(no rows)" : tasksNow.map(describeTask).join("\n");
            const context = `probe at assertion time=${JSON.stringify(probeBody)}\n` +
                `closedGeneration=${closedGeneration}\nrows since the Phase 1 cursor:\n${rowReport}`;
            expect(tasksNow, `unexpected tasks on a server-confirmed CLOSED lifecycle (cursor taken after Phase 1);\n` +
                `lifecycle at ASSERTION time: ${stillClosed
                    ? "still CLOSED -> these rows leaked past a CLOSED guard (product bug)"
                    : "REOPENED -> a post-close merge_request delivery advanced updated_at past " +
                        "closedAt, so these rows are legitimate; see the product note above this case"}\n${context}`).toHaveLength(0);
            const wrongGeneration = tasksNow.filter((task) => (task.generation ?? closedGeneration) !== closedGeneration);
            expect(wrongGeneration, `rows from a generation other than the closed one.\n${context}`).toHaveLength(0);
            expect(stillClosed, "the lifecycle did not stay CLOSED across the dwell, so the zero-row result above " +
                "proves nothing about the CLOSED guards: no rows appeared, but the premise this " +
                "case asserts (a closed MR ignores /review) stopped holding mid-case. " +
                `A post-close merge_request delivery whose object_attributes.updated_at is newer ` +
                `than closedAt reopens the row at generation+1 (lifecycleForReservation in ` +
                `apps/server/src/store.ts).\n${context}`).toBe(true);
        });
    });
    it("does not create a second task when the same slash-command note webhook is replayed", async () => {
        const branchName = `e2e/negative-dup-${manifest.runId}`;
        await gitlab.createBranch(branchName);
        trackBranch(manifest, branchName);
        const mr = await gitlab.createMr({
            sourceBranch: branchName,
            title: `E2E negative duplicate-delivery scenario (${manifest.runId})`,
        });
        trackMr(manifest, mr.iid);
        const payload = notePayload({
            note: "/review",
            username: "alice-nonbot",
            mergeRequestIid: mr.iid,
            sourceBranch: branchName,
            targetBranch: mr.target_branch,
        });
        const headers = webhookSecretHeaders();
        const first = await postWebhook(payload, headers);
        expect(first.status).toBe(200);
        const firstTaskId = (first.body as {
            taskId?: string;
        }).taskId;
        expect(typeof firstTaskId).toBe("string");
        const second = await postWebhook(payload, headers);
        expect(second.status).toBe(200);
        const secondTaskId = (second.body as {
            taskId?: string;
        }).taskId;
        expect(secondTaskId).toBe(firstTaskId);
        const tasks = await server.listTasks({ mergeRequestIid: mr.iid, trigger: "SLASH_REVIEW" });
        expect(tasks).toHaveLength(1);
        expect(tasks[0]?.id).toBe(firstTaskId);
    });
    it("rejects /plan approve on an issue with no plan artifact yet", async () => {
        const issue = await gitlab.createIssue({
            title: `E2E negative missing-plan scenario (${manifest.runId})`,
            description: "Created by tests/e2e/negative.e2e.ts. Safe to close automatically.",
        });
        trackIssue(manifest, issue.iid);
        const beforeApprove = await server.snapshotTaskIds();
        await gitlab.postIssueNote(issue.iid, "/plan approve");
        await assertEventually(async () => {
            const notes = await gitlab.getIssueNotes(issue.iid);
            const hasRejection = notes.some((note) => note.body.includes("还没有可审批的 issue plan 制品") && note.body.includes("计划审批被拒绝"));
            const replies = notes.filter((note) => note.body.trim() !== "/plan approve").map((note) => note.body.slice(0, 120));
            expect(hasRejection, `other notes on the issue: ${JSON.stringify(replies)}`).toBe(true);
        }, { ...pollBudget(env.mode, "remoteNote"), label: "missing-plan rejection note" });
        const tasks = await server.listTasks({ issueIid: issue.iid, excludeIds: beforeApprove });
        expect(tasks).toHaveLength(0);
    });
});
