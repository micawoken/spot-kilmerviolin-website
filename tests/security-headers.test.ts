/**
 * Copyright (C) 2026 Michael Wong.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it, vi } from "vitest"
import type { MiddlewareHandler } from "astro"

const environmentState = vi.hoisted(() => ({ name: "production" }))

vi.mock("../src/lib/api/environment", async (importOriginal) => {
    const original = await importOriginal<typeof import("../src/lib/api/environment")>()
    return { ...original, detectEnvironment: () => environmentState.name }
})

import { PUBLIC_CSP, securityHeaders } from "../src/middleware/headers"
import { constructFileResponse, constructResponse } from "../src/lib/api/http"

type Context = Parameters<MiddlewareHandler>[0]

async function run(path: string, upstream = new Response("ok"), environment = "production"): Promise<Headers> {
    environmentState.name = environment
    const request = new Request(`https://kilmer.example${path}`)
    const response = (await securityHeaders({ request } as Context, async () => upstream)) as Response
    return response.headers
}

describe("securityHeaders", () => {
    it.each(["/admin", "/admin/user/self"])("keeps %s out of the browser cache", async (path) => {
        const upstream = new Response("ok", { headers: { "Cache-Control": "public, max-age=60" } })
        expect((await run(path, upstream)).get("Cache-Control")).toBe("private, no-store")
    })

    it("applies the admin policy over any policy the page set", async () => {
        const upstream = new Response("ok", { headers: { "Content-Security-Policy": "default-src *" } })
        const headers = await run("/admin", upstream)
        expect(headers.get("Content-Security-Policy")).toContain("script-src 'self';")
        expect(headers.get("Content-Security-Policy")).not.toContain("default-src *")
        expect(headers.get("Referrer-Policy")).toBe("same-origin")
    })

    it("does not treat a lookalike path as admin", async () => {
        const headers = await run("/administrator")
        expect(headers.get("Content-Security-Policy")).toBe(PUBLIC_CSP)
        expect(headers.get("Cache-Control")).toBeNull()
    })

    it("keeps the sandbox policy and caching of a served file", async () => {
        const request = new Request("https://kilmer.example/api/v1/files/1")
        const headers = await run("/api/v1/files/1", constructFileResponse(request, "x", "image/png", 60))
        const csp = headers.get("Content-Security-Policy")
        expect(csp).toMatch(/^sandbox; default-src 'none'/)
        expect(csp).toContain("frame-ancestors 'none'")
        expect(headers.get("Cache-Control")).toContain("max-age=60")
        expect(headers.get("X-Frame-Options")).toBe("DENY")
    })

    it("keeps API replies out of every cache", async () => {
        const request = new Request("https://kilmer.example/api/v1/works")
        const headers = await run("/api/v1/works", constructResponse(request, [], 200))
        expect(headers.get("Cache-Control")).toBe("private, no-store")
    })

    it("keeps a stricter referrer policy set by the route", async () => {
        const upstream = new Response("ok", { headers: { "Referrer-Policy": "no-referrer" } })
        expect((await run("/submit/contact", upstream)).get("Referrer-Policy")).toBe("no-referrer")
    })

    it("falls back to the public policies when the route sets none", async () => {
        const headers = await run("/api/v1/works")
        expect(headers.get("Content-Security-Policy")).toBe(PUBLIC_CSP)
        expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin")
    })

    it.each(["/admin", "/api/v1/works", "/_emdash/admin"])("isolates %s from other origins", async (path) => {
        const headers = await run(path)
        expect(headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin")
        expect(headers.get("Cross-Origin-Resource-Policy")).toBe("same-origin")
    })

    it("leaves EmDash's own content policy alone", async () => {
        const upstream = new Response("ok", { headers: { "Content-Security-Policy": "default-src 'self'" } })
        expect((await run("/_emdash/admin", upstream)).get("Content-Security-Policy")).toBe("default-src 'self'")
        expect((await run("/_emdash/admin")).get("Content-Security-Policy")).toBeNull()
    })

    it("adds nothing in local development", async () => {
        expect([...(await run("/admin", new Response(null), "development")).keys()]).toEqual([])
    })
})
