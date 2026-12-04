// @covers webhook,worker,plan
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadE2eEnv, taskTimeout } from "./support/env.ts";
import { GitLabE2eClient } from "./support/gitlab.ts";
import { E2eServerClient } from "./support/server.ts";
import { cleanup, createManifest, trackBranch, trackIssue, trackMr, type RunManifest } from "./support/manifest.ts";
import { assertEventually } from "./support/retry.ts";
const env = loadE2eEnv();
const gitlab = new GitLabE2eClient({
    gitlabUrl: env.gitlabUrl,
    projectId: env.projectId,
    expectedProjectPath: env.expectedProjectPath,
    botToken: env.botToken,
    driverToken: env.driverToken,
});
const server = new E2eServerClient({ baseUrl: env.baseUrl });
describe("issue-plan e2e", () => {
    let manifest: RunManifest;
    let issueIid: number;
    beforeAll(async () => {
        manifest = createManifest(env.projectId);
        await gitlab.assertSandbox();
        const issue = await gitlab.createIssue({
            title: `E2E issue plan scenario (${manifest.runId})`,
            description: "Created by tests/e2e/issue-plan.e2e.ts. Safe to close automatically.",
        });
        issueIid = issue.iid;
        trackIssue(manifest, issueIid);
    });
    afterAll(async () => {
        const result = await cleanup(manifest, gitlab, env.projectId);
        if (!result.ok) {
            console.error("issue-plan e2e cleanup had errors:", result.errors);
        }
    });
    it("posts a handoff note when the bot is assigned to the issue", async () => {
        const botUserId = await gitlab.botUserId(env.botUsername);
        await gitlab.assignIssue(issueIid, [botUserId]);
        await assertEventually(async () => {
            const notes = await gitlab.getIssueNotes(issueIid);
            const hasHandoff = notes.some((note) => note.body.includes("CI Agent 已接手 issue"));
            expect(hasHandoff).toBe(true);
        }, { attempts: 5, delayMs: 2000, label: "issue assignment handoff note" });
    });
    it("queues a plan task on /plan revise and reaches an annotatable approval", async () => {
        const beforeIds = await server.snapshotTaskIds({ issueIid });
        await gitlab.postIssueNote(issueIid, "/plan revise Please draft an implementation plan for this e2e issue.");
        const planTask = await server.waitForNewTask(beforeIds, (task) => task.issue?.iid === issueIid &&
            (task.trigger === "ISSUE_ASSIGNED_PLAN" || task.trigger === "ISSUE_PLAN_REVISED"), {
            until: ["PENDING", "RUNNING", "COMPLETED"],
            timeoutMs: taskTimeout(env.mode, "enqueue"),
            pollMs: 2000,
            label: "/plan revise enqueue",
        });
        expect(planTask.issue?.iid).toBe(issueIid);
        const completedPlanTask = await server.waitForTask((task) => task.id === planTask.id, {
            until: ["COMPLETED"],
            timeoutMs: taskTimeout(env.mode, "completion"),
            pollMs: 3000,
            label: "plan task completion",
        });
        expect(completedPlanTask.status).toBe("COMPLETED");
        const approval = await server.waitForApprovalReady((item) => item.type === "issue" && item.target.iid === issueIid, { timeoutMs: taskTimeout(env.mode, "approvalReady"), pollMs: 2000, label: "issue plan approval ready" });
        expect(approval.approvalStatus).toBe("PENDING");
        expect(approval.links.plannotatorUrl).toBeDefined();
    });
    it("runs the implementation task and opens a Draft MR after /plan approve", async () => {
        const beforeIds = await server.snapshotTaskIds({ issueIid });
        await gitlab.postIssueNote(issueIid, "/plan approve");
        const implementationTask = await server.waitForNewTask(beforeIds, (task) => task.issue?.iid === issueIid &&
            task.trigger === "ISSUE_PLAN_APPROVED_IMPLEMENTATION", {
            until: ["COMPLETED"],
            timeoutMs: taskTimeout(env.mode, "longCompletion"),
            pollMs: 3000,
            label: "ISSUE_PLAN_APPROVED_IMPLEMENTATION completion",
        });
        expect(implementationTask.status).toBe("COMPLETED");
        const expectedBranchPrefix = `ci-agent/issue-${issueIid}-task-${implementationTask.id.slice(0, 8)}`;
        await assertEventually(async () => {
            const mrs = await gitlab.findMrs({ sourceBranchStartsWith: expectedBranchPrefix });
            expect(mrs.length).toBeGreaterThan(0);
            for (const mr of mrs) {
                trackMr(manifest, mr.iid);
                trackBranch(manifest, mr.source_branch);
            }
        }, { attempts: 10, delayMs: 3000, label: "Draft MR for approved issue plan" });
    });
});
