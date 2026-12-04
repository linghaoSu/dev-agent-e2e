export interface AssertEventuallyOptions {
    timeoutMs?: number;
    attempts?: number;
    delayMs?: number;
    intervalMs?: number;
    label?: string;
}
export async function assertEventually<T>(check: () => Promise<T>, options: AssertEventuallyOptions = {}): Promise<T> {
    const intervalMs = options.intervalMs ?? options.delayMs ?? 2000;
    const label = options.label ?? "assertEventually";
    if (options.timeoutMs !== undefined && options.attempts !== undefined) {
        throw new Error(`${label}: pass either timeoutMs or attempts, not both — attempts would be silently ignored.`);
    }
    const startedAt = Date.now();
    const deadline = options.timeoutMs !== undefined ? startedAt + options.timeoutMs : undefined;
    const maxAttempts = deadline === undefined ? (options.attempts ?? 5) : Number.POSITIVE_INFINITY;
    let lastError: unknown;
    let observations = 0;
    for (;;) {
        observations += 1;
        try {
            const result = await check();
            if (observations > 1) {
                console.log(`${label}: held after ${Date.now() - startedAt}ms (${observations} observations)`);
            }
            return result;
        }
        catch (error) {
            lastError = error;
        }
        if (deadline !== undefined) {
            if (Date.now() + intervalMs >= deadline)
                break;
        }
        else if (observations >= maxAttempts) {
            break;
        }
        await sleep(intervalMs);
    }
    const reason = lastError instanceof Error ? lastError.message : String(lastError);
    const budget = deadline === undefined
        ? `${observations} attempts`
        : `${observations} observations / ${Date.now() - startedAt}ms of ${options.timeoutMs}ms`;
    throw new Error(`${label}: condition did not hold after ${budget}: ${reason}`);
}
export async function assertAfterSettle<T>(dwellMs: number, because: string, check: () => Promise<T>): Promise<T> {
    if (!because.trim()) {
        throw new Error("assertAfterSettle requires a `because` explaining what the dwell is waiting out.");
    }
    await sleep(dwellMs);
    return check();
}
function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
