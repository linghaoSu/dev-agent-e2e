export interface GitLabClientOptions {
    gitlabUrl: string;
    projectId: number;
    expectedProjectPath: string;
    botToken: string;
    driverToken: string;
    guestToken?: string;
}
export interface GitLabMr {
    iid: number;
    id: number;
    web_url: string;
    state: string;
    source_branch: string;
    target_branch: string;
}
export interface GitLabIssue {
    iid: number;
    id: number;
    web_url: string;
}
export interface GitLabNote {
    id: number;
    body: string;
    author: {
        username: string;
    };
    created_at: string;
    system: boolean;
}
export interface GitLabDiscussion {
    id: string;
    notes: GitLabNote[];
}
export class GitLabE2eClient {
    private readonly apiBase: string;
    private defaultBranchPromise: Promise<string> | undefined;
    private pathWithNamespacePromise: Promise<string> | undefined;
    private sandboxPromise: Promise<void> | undefined;
    constructor(private readonly options: GitLabClientOptions) {
        this.apiBase = `${options.gitlabUrl}/api/v4`;
    }
    assertSandbox(): Promise<void> {
        this.sandboxPromise ??= this.request<{
            id: number;
            path_with_namespace: string;
        }>(this.options.botToken, "GET", this.projectPath).then(({ id, path_with_namespace }) => {
            if (id !== this.options.projectId || path_with_namespace !== this.options.expectedProjectPath) {
                throw new Error("GitLab target does not match the protected E2E sandbox");
            }
        });
        return this.sandboxPromise;
    }
    async defaultBranch(): Promise<string> {
        this.defaultBranchPromise ??= this.request<{
            default_branch: string;
        }>(this.options.botToken, "GET", this.projectPath).then((project) => project.default_branch);
        return this.defaultBranchPromise;
    }
    async pathWithNamespace(): Promise<string> {
        this.pathWithNamespacePromise ??= this.request<{
            path_with_namespace: string;
        }>(this.options.botToken, "GET", this.projectPath).then((project) => project.path_with_namespace);
        return this.pathWithNamespacePromise;
    }
    private async request<T>(token: string, method: string, path: string, body?: unknown): Promise<T> {
        if (method !== "GET")
            await this.assertSandbox();
        const url = `${this.apiBase}${path}`;
        const response = await fetch(url, {
            method,
            redirect: "error",
            headers: {
                "PRIVATE-TOKEN": token,
                ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
            },
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        if (!response.ok) {
            const text = await response.text().catch(() => "");
            throw new Error(`GitLab API ${method} ${path} failed: ${response.status} ${response.statusText} ${text}`);
        }
        if (response.status === 204) {
            return undefined as T;
        }
        return (await response.json()) as T;
    }
    private get projectPath(): string {
        return `/projects/${this.options.projectId}`;
    }
    async createBranch(branchName: string, ref?: string): Promise<{
        name: string;
    }> {
        const baseRef = ref ?? (await this.defaultBranch());
        const params = new URLSearchParams({ branch: branchName, ref: baseRef });
        return this.request(this.options.botToken, "POST", `${this.projectPath}/repository/branches?${params.toString()}`);
    }
    async commitFile(input: {
        branch: string;
        filePath: string;
        content: string;
        commitMessage: string;
        action?: "create" | "update";
        actor?: "bot" | "driver";
    }): Promise<{
        id: string;
    }> {
        const token = input.actor === "driver" ? this.options.driverToken : this.options.botToken;
        return this.request(token, "POST", `${this.projectPath}/repository/commits`, {
            branch: input.branch,
            commit_message: input.commitMessage,
            actions: [
                {
                    action: input.action ?? "create",
                    file_path: input.filePath,
                    content: input.content,
                },
            ],
        });
    }
    async deleteBranch(branchName: string): Promise<void> {
        await this.request(this.options.botToken, "DELETE", `${this.projectPath}/repository/branches/${encodeURIComponent(branchName)}`);
    }
    async createMr(input: {
        sourceBranch: string;
        targetBranch?: string;
        title: string;
        description?: string;
    }): Promise<GitLabMr> {
        return this.request(this.options.botToken, "POST", `${this.projectPath}/merge_requests`, {
            source_branch: input.sourceBranch,
            target_branch: input.targetBranch ?? (await this.defaultBranch()),
            title: input.title,
            description: input.description,
        });
    }
    async setMrReviewers(mrIid: number, reviewerUserIds: number[]): Promise<GitLabMr> {
        return this.request(this.options.botToken, "PUT", `${this.projectPath}/merge_requests/${mrIid}`, {
            reviewer_ids: reviewerUserIds,
        });
    }
    async closeMr(mrIid: number): Promise<GitLabMr> {
        return this.request(this.options.botToken, "PUT", `${this.projectPath}/merge_requests/${mrIid}`, {
            state_event: "close",
        });
    }
    async getMr(mrIid: number): Promise<GitLabMr> {
        return this.request(this.options.botToken, "GET", `${this.projectPath}/merge_requests/${mrIid}`);
    }
    async getMrCommits(mrIid: number): Promise<Array<{
        id: string;
        author_name: string;
        author_email: string;
        message?: string;
        committer_name?: string;
        committer_email?: string;
    }>> {
        return this.request(this.options.botToken, "GET", `${this.projectPath}/merge_requests/${mrIid}/commits`);
    }
    async findMrs(query: {
        sourceBranchStartsWith?: string;
        state?: string;
    } = {}): Promise<GitLabMr[]> {
        const params = new URLSearchParams();
        if (query.state)
            params.set("state", query.state);
        const mrs = await this.request<GitLabMr[]>(this.options.botToken, "GET", `${this.projectPath}/merge_requests?${params.toString()}`);
        if (!query.sourceBranchStartsWith)
            return mrs;
        return mrs.filter((mr) => mr.source_branch.startsWith(query.sourceBranchStartsWith!));
    }
    async getMrNotes(mrIid: number): Promise<GitLabNote[]> {
        return this.request(this.options.botToken, "GET", `${this.projectPath}/merge_requests/${mrIid}/notes`);
    }
    async getMrDiscussions(mrIid: number): Promise<GitLabDiscussion[]> {
        return this.request(this.options.botToken, "GET", `${this.projectPath}/merge_requests/${mrIid}/discussions`);
    }
    async postNote(mrIid: number, body: string): Promise<GitLabNote> {
        return this.request(this.options.botToken, "POST", `${this.projectPath}/merge_requests/${mrIid}/notes`, { body });
    }
    async postMrNoteAsDriver(mrIid: number, body: string): Promise<GitLabNote> {
        return this.request(this.options.driverToken, "POST", `${this.projectPath}/merge_requests/${mrIid}/notes`, { body });
    }
    async postMrNoteAsGuest(mrIid: number, body: string): Promise<GitLabNote> {
        const token = this.options.guestToken;
        if (!token) {
            throw new Error("postMrNoteAsGuest requires E2E_GUEST_TOKEN to be exported");
        }
        return this.request(token, "POST", `${this.projectPath}/merge_requests/${mrIid}/notes`, { body });
    }
    async projectAccessLevel(token: string): Promise<number> {
        const user = await this.request<{
            id: number;
        }>(token, "GET", "/user");
        try {
            const member = await this.request<{
                access_level: number;
            }>(token, "GET", `${this.projectPath}/members/all/${user.id}`);
            return member.access_level;
        }
        catch {
            return 0;
        }
    }
    async createIssue(input: {
        title: string;
        description?: string;
    }): Promise<GitLabIssue> {
        return this.request(this.options.driverToken, "POST", `${this.projectPath}/issues`, {
            title: input.title,
            description: input.description,
        });
    }
    async assignIssue(issueIid: number, assigneeUserIds: number[]): Promise<GitLabIssue> {
        return this.request(this.options.driverToken, "PUT", `${this.projectPath}/issues/${issueIid}`, {
            assignee_ids: assigneeUserIds,
        });
    }
    async closeIssue(issueIid: number): Promise<GitLabIssue> {
        return this.request(this.options.driverToken, "PUT", `${this.projectPath}/issues/${issueIid}`, {
            state_event: "close",
        });
    }
    async postIssueNote(issueIid: number, body: string): Promise<GitLabNote> {
        return this.request(this.options.driverToken, "POST", `${this.projectPath}/issues/${issueIid}/notes`, { body });
    }
    async getIssueNotes(issueIid: number): Promise<GitLabNote[]> {
        return this.request(this.options.driverToken, "GET", `${this.projectPath}/issues/${issueIid}/notes`);
    }
    async findUserId(username: string, token: string): Promise<number> {
        const users = await this.request<Array<{
            id: number;
            username: string;
        }>>(token, "GET", `/users?username=${encodeURIComponent(username)}`);
        const match = users.find((user) => user.username === username);
        if (!match) {
            throw new Error(`GitLab user not found: ${username}`);
        }
        return match.id;
    }
    async botUserId(botUsername: string): Promise<number> {
        return this.findUserId(botUsername, this.options.botToken);
    }
}
