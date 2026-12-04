import { announceInactiveGates } from "./gates.ts";
export type E2eMode = "mock";
export interface E2eEnv {
    expectedProjectPath: string;
    baseUrl: string;
    gitlabUrl: string;
    projectId: number;
    botToken: string;
    driverToken: string;
    botUsername: string;
    mode: E2eMode;
    webhookSecret?: string;
    agentGitUserName?: string;
    agentGitUserEmail?: string;
    guestToken?: string;
}
export type TaskWaitKind = "enqueue" | "completion" | "longCompletion" | "approvalReady";
const TASK_TIMEOUTS: Record<E2eMode, Record<TaskWaitKind, number>> = {
    mock: {
        enqueue: 30000,
        completion: 120000,
        longCompletion: 150000,
        approvalReady: 60000,
    },
};
export function taskTimeout(mode: E2eMode, kind: TaskWaitKind): number {
    return TASK_TIMEOUTS[mode][kind];
}
const REQUIRED_VARS: readonly string[] = [
    "GITLAB_URL",
    "E2E_DRIVER_TOKEN",
    "E2E_EXPECTED_PROJECT_PATH",
];
function firstDefined(source: NodeJS.ProcessEnv, ...names: string[]): string | undefined {
    for (const name of names) {
        const value = source[name];
        if (value !== undefined && value !== "") {
            return value;
        }
    }
    return undefined;
}
export function loadE2eEnv(source: NodeJS.ProcessEnv = process.env): E2eEnv {
    const missing = REQUIRED_VARS.filter((name) => !source[name] || source[name] === "");
    const baseUrl = firstDefined(source, "E2E_BASE_URL", "PUBLIC_BASE_URL");
    const projectIdRaw = firstDefined(source, "E2E_PROJECT_ID", "E2E_GITLAB_PROJECT_ID");
    const botToken = firstDefined(source, "E2E_BOT_TOKEN", "GITLAB_FE_PR_TOKEN");
    if (!baseUrl)
        missing.push("E2E_BASE_URL (or PUBLIC_BASE_URL)");
    if (!projectIdRaw)
        missing.push("E2E_PROJECT_ID (or E2E_GITLAB_PROJECT_ID)");
    if (!botToken)
        missing.push("E2E_BOT_TOKEN (or GITLAB_FE_PR_TOKEN)");
    if (missing.length > 0) {
        throw new Error(`e2e environment is missing required variable(s): ${missing.join(", ")}. ` +
            "Export them in the isolated CI environment before running scripts/run-gitlab-scenarios.sh.");
    }
    const projectId = Number(projectIdRaw);
    if (!Number.isInteger(projectId) || projectId <= 0) {
        throw new Error(`E2E_PROJECT_ID/E2E_GITLAB_PROJECT_ID must be a positive integer GitLab project id, got: ${JSON.stringify(projectIdRaw)}`);
    }
    const expectedProjectPath = source["E2E_EXPECTED_PROJECT_PATH"]!;
    if (!/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+$/.test(expectedProjectPath)) {
        throw new Error("E2E_EXPECTED_PROJECT_PATH must be a GitLab project namespace and path");
    }
    const modeRaw = source["E2E_MODE"];
    const mode: E2eMode = "mock";
    if (modeRaw !== undefined && modeRaw !== "mock") {
        throw new Error(`E2E_MODE must be "mock" if set (the real-agent mode was removed), got: ${JSON.stringify(modeRaw)}`);
    }
    const resolved = {
        baseUrl: stripTrailingSlash(baseUrl!),
        gitlabUrl: stripTrailingSlash(source["GITLAB_URL"]!),
        projectId,
        expectedProjectPath,
        botToken: botToken!,
        driverToken: source["E2E_DRIVER_TOKEN"]!,
        botUsername: source["E2E_BOT_USERNAME"] || source["GITLAB_FE_PR_TOKEN_NAME"] || "labmate",
        mode,
        webhookSecret: source["GITLAB_WEBHOOK_SECRET"] || undefined,
        agentGitUserName: source["CI_AGENT_GIT_USER_NAME"] || undefined,
        agentGitUserEmail: source["CI_AGENT_GIT_USER_EMAIL"] || undefined,
        guestToken: source["E2E_GUEST_TOKEN"] || undefined,
    };
    announceInactiveGates(resolved);
    return resolved;
}
function stripTrailingSlash(value: string): string {
    return value.endsWith("/") ? value.slice(0, -1) : value;
}
