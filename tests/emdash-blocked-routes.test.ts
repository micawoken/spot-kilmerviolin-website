/**
 * Copyright (C) 2026 Michael Wong.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it, vi } from "vitest"
import type { MiddlewareHandler } from "astro"
import { emdashBlockedRoutes } from "../src/middleware/emdash_blocked_routes"

type Context = Parameters<MiddlewareHandler>[0]

async function run(path: string, method = "GET") {
    const next = vi.fn(async () => new Response("ok"))
    const request = new Request(`https://kilmer.example${path}`, { method })
    const response = (await emdashBlockedRoutes({ request } as Context, next)) as Response
    return { response, next }
}

describe("emdashBlockedRoutes", () => {
    // every OAuth and WordPress-plugin route EmDash 1.7.1 injects
    it.each([
        ["GET", "/.well-known/oauth-authorization-server/_emdash"],
        ["GET", "/.well-known/oauth-protected-resource"],
        ["GET", "/_emdash/oauth/authorize?client_id=x"],
        ["POST", "/_emdash/oauth/authorize"],
        ["GET", "/_emdash/oauth/authorize-guard"],
        ["POST", "/_emdash/api/oauth/device/authorize"],
        ["POST", "/_emdash/api/oauth/device/code"],
        ["POST", "/_emdash/api/oauth/device/token"],
        ["POST", "/_emdash/api/oauth/register"],
        ["POST", "/_emdash/api/oauth/token"],
        ["POST", "/_emdash/api/oauth/token/refresh"],
        ["POST", "/_emdash/api/oauth/token/revoke"],
        ["GET", "/_emdash/api/admin/oauth-clients"],
        ["DELETE", "/_emdash/api/admin/oauth-clients/1"],
        ["POST", "/_emdash/api/import/probe"],
        ["POST", "/_emdash/api/import/wordpress-plugin/analyze"],
        ["GET", "/_emdash/api/import/wordpress-plugin/callback?password=x"],
        ["POST", "/_emdash/api/import/wordpress-plugin/execute"],
        ["POST", "/_emdash/api/oauth/token/"]
    ])("refuses %s %s", async (method, path) => {
        const { response, next } = await run(path, method)
        expect(response.status).toBe(404)
        expect(next).not.toHaveBeenCalled()
    })

    it.each([
        "/",
        "/_emdash/admin",
        "/_emdash/api/auth/me",
        "/_emdash/api/admin/api-tokens",
        "/_emdash/api/content/pages",
        "/_emdash/api/import/wordpress/analyze",
        "/_emdash/api/oauth-other"
    ])("lets %s through", async (path) => {
        const { response, next } = await run(path)
        expect(response.status).toBe(200)
        expect(next).toHaveBeenCalledOnce()
    })
})
