/**
 * tests/rebuild-cooldown.test.ts
 *
 * Copyright (C) 2026 Michael Wong.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { env } from "cloudflare:workers"

vi.mock("../src/lib/api/database", () => ({
    purgeCacheAll: vi.fn(async () => undefined)
}))

import rebuild, { lastRebuildTrigger, rebuildCooldownRemaining, RebuildCooldownError } from "../src/lib/api/rebuild.ts"

const TRIGGER_KEY = "rebuild:last_trigger_ms"
const settable = env as unknown as Record<string, unknown>
let original_metadata: unknown

beforeEach(async () => {
    original_metadata = settable.CF_VERSION_METADATA
    // a build old enough that only the trigger key limits rebuilds
    settable.CF_VERSION_METADATA = { id: "test", tag: "", timestamp: "2000-01-01T00:00:00Z" }
    await env.KV_DB_CACHE.delete(TRIGGER_KEY)
})

afterEach(() => {
    settable.CF_VERSION_METADATA = original_metadata
    vi.restoreAllMocks()
})

describe("rebuild cooldown", () => {
    it("releases the window when the deploy hook fails", async () => {
        vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("nope", { status: 500 }))

        await expect(rebuild()).rejects.toThrow(/Deploy hook responded 500/)
        expect(await env.KV_DB_CACHE.get(TRIGGER_KEY)).toBeNull()
        expect(await rebuildCooldownRemaining()).toBe(0)
    })

    it("releases the window when the deploy hook is unreachable", async () => {
        vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"))

        await expect(rebuild()).rejects.toThrow(/network down/)
        expect(await env.KV_DB_CACHE.get(TRIGGER_KEY)).toBeNull()
    })

    it("an elevated rebuild still holds back the next standard one", async () => {
        const put = vi.spyOn(env.KV_DB_CACHE, "put")
        vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }))

        await rebuild(true)

        const ttl = (put.mock.calls[0][2] as { expirationTtl: number }).expirationTtl
        expect(ttl).toBeGreaterThan(Number(env.REBUILD_COOLDOWN_SEC))
        await expect(rebuild()).rejects.toBeInstanceOf(RebuildCooldownError)
    })

    it("keeps a successful trigger for a day so an unfinished build can be reported", async () => {
        const put = vi.spyOn(env.KV_DB_CACHE, "put")
        vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }))
        const before = Date.now()

        await rebuild()

        const ttl = (put.mock.calls[0][2] as { expirationTtl: number }).expirationTtl
        expect(ttl).toBeGreaterThanOrEqual(24 * 60 * 60)
        expect(await lastRebuildTrigger()).toBeGreaterThanOrEqual(before)
    })

    it("reports no trigger after a failed hook", async () => {
        vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("nope", { status: 500 }))

        await expect(rebuild()).rejects.toThrow()
        expect(await lastRebuildTrigger()).toBeNull()
    })
})
