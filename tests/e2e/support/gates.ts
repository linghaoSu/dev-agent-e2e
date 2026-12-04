export type GateStatus = "provisioned" | "unprovisionable";
export interface EnvGate {
    readonly field: string;
    readonly envVar: string;
    readonly file: string;
    readonly guard: string;
    readonly status: GateStatus;
    readonly why: string;
}
export const ENV_GATES: readonly EnvGate[] = [
    {
        field: "webhookSecret",
        envVar: "GITLAB_WEBHOOK_SECRET",
        file: "negative.e2e.ts",
        guard: "invalid webhook secret is rejected with 401",
        status: "provisioned",
        why: "Use the webhook secret of the isolated sandbox service to compare the accepted and rejected request paths.",
    },
    {
        field: "agentGitUserName",
        envVar: "CI_AGENT_GIT_USER_NAME",
        file: "regression.e2e.ts",
        guard: "agent commit attribution",
        status: "provisioned",
        why: "Use the commit identity configured for the agent in the isolated service.",
    },
    {
        field: "agentGitUserEmail",
        envVar: "CI_AGENT_GIT_USER_EMAIL",
        file: "regression.e2e.ts",
        guard: "agent commit attribution",
        status: "provisioned",
        why: "Use the commit identity configured for the agent in the isolated service.",
    },
    {
        field: "guestToken",
        envVar: "E2E_GUEST_TOKEN",
        file: "negative.e2e.ts",
        guard: "non-Developer /fix is rejected",
        status: "unprovisionable",
        why: "Needs a THIRD real GitLab account holding access_level < 30 on the sandbox project. " +
            "No placeholder works: the case asserts projectAccessLevel(token) < 30 before using it, " +
            "and authorizeWriteSlashCommand only emits the rejection note below Developer. The driver " +
            "cannot stand in — it issues every /fix and /plan approve in this suite and is by " +
            "construction >= Developer. Creating that " +
            "account is a GitLab admin action, not a repo change. The rejection note comes from the " +
            "server's own authorization, not the agent, so the case runs in mock once the token exists.",
    },
] as const;
export const MODE_GATED_FIELD = "mode";
let announced = false;
export function resetInactiveGateAnnouncement(): void {
    announced = false;
}
export interface InactiveGateReport {
    guard: string;
    file: string;
    envVar: string;
    why: string;
}
export function announceInactiveGates(values: Readonly<Record<string, unknown>>, log: (message: string) => void = (message) => {
    console.warn(message);
}): InactiveGateReport[] {
    if (announced)
        return [];
    announced = true;
    const reports: InactiveGateReport[] = [];
    const seen = new Set<string>();
    for (const gate of ENV_GATES) {
        if (values[gate.field])
            continue;
        if (seen.has(gate.guard))
            continue;
        seen.add(gate.guard);
        reports.push({ guard: gate.guard, file: gate.file, envVar: gate.envVar, why: gate.why });
    }
    for (const report of reports) {
        log(`\n[e2e] INACTIVE REGRESSION GUARD: ${report.guard}\n` +
            `      file: tests/e2e/${report.file}\n` +
            `      needs: ${report.envVar} (not supplied to this process)\n` +
            `      why: ${report.why}\n` +
            "      This is a coverage GAP for this run, not a pass.\n");
    }
    return reports;
}
