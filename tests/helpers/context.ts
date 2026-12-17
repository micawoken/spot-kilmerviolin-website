/**
 * Copyright (C) 2026 Michael Wong.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test"

/**
 * Runs a call with a fresh ExecutionContext and flushes its waitUntil work, so cache invalidation
 * scheduled by the call is complete before the next assertion
 */
export async function withCtx<T>(fn: (ctx: ExecutionContext) => Promise<T>): Promise<T> {
    const ctx = createExecutionContext()
    const result = await fn(ctx)
    await waitOnExecutionContext(ctx)
    return result
}
