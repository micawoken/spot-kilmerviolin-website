/**
 * Copyright (C) 2026 Michael Wong.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/// <reference path="../src/lib/api/types.d.ts" />

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { MiddlewareHandler } from "astro"
import { identity } from "../src/middleware/identity"
import { classifyOutcome, securityLog } from "../src/middleware/security_log"
import { logControlFailure } from "../src/lib/api/security_log"

type Context = Parameters<MiddlewareHandler>[0]

const ORIGIN = "https://kilmer.nrnnet.xyz"

let records: Record<string, unknown>[]

beforeEach(() => {
    records = []
    const capture = (record: unknown) => void records.push(record as Record<string, unknown>)
    vi.spyOn(console, "log").mockImplementation(capture)
    vi.spyOn(console, "warn").mockImplementation(capture)
})

afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
})

function contextFor(path: string, init: RequestInit = {}, locals: Partial<App.Locals> = {}): Context {
    return { request: new Request(ORIGIN + path, init), locals, isPrerendered: false } as unknown as Context
}

describe("classifyOutcome", () => {
    it.each([
        ["GET", "/admin", 401, {}, "auth_failed"],
        ["GET", "/admin/user/elevate", 403, {}, "access_denied"],
        ["POST", "/submit/contact", 429, {}, "rate_limited"],
        ["GET", "/api/v1/composers", 500, {}, "server_error"],
        ["GET", "//admin", 400, {}, "request_rejected"],
        ["POST", "/submit/contact", 200, { securityReason: "honeypot" }, "request_rejected"],
        ["PUT", "/api/v1/identity/admin", 200, {}, "change"],
        ["POST", "/_emdash/api/content/pages", 201, {}, "change"],
        ["DELETE", "/api/v1/identity/admin", 409, {}, "request_rejected"],
        ["GET", "/api/v1/composers", 200, { buildTokenAuth: true }, "token_auth"],
        ["GET", "/api/v1/composers", 200, { tokenAuth: true }, "token_auth"],
        ["POST", "/api/v1/search", 200, {}, null],
        ["POST", "/submit/contact", 200, {}, null],
        ["GET", "/admin", 200, {}, null],
        ["GET", "/missing", 404, {}, null]
    ])("%s %s %i %o is %s", (method, path, status, locals, expected) => {
        expect(classifyOutcome(new Request(ORIGIN + path, { method }), status, locals as App.Locals)).toBe(expected)
    })
})

describe("securityLog", () => {
    it("records who, what, where and the outcome, and no personal content", async () => {
        const context = contextFor(
            "/api/v1/identity/admin?email=person@example.test",
            {
                method: "PUT",
                headers: { "CF-Ray": "abc123-ORD", "CF-Connecting-IP": "192.0.2.1", Cookie: "CF_Authorization=secret" },
                body: "person@example.test"
            },
            { identity: { id: 7, email: "admin@example.test" } as Identity }
        )
        await securityLog(context, async () => new Response(null, { status: 200 }))
        expect(records).toEqual([
            {
                type: "security",
                event: "change",
                status: 200,
                reason: undefined,
                method: "PUT",
                path: "/api/v1/identity/admin",
                caller: "access",
                actor: 7,
                ray: "abc123-ORD"
            }
        ])
    })

    it("records an unhandled exception and rethrows it", async () => {
        const failure = new Error("boom")
        await expect(
            securityLog(contextFor("/admin"), async () => {
                throw failure
            })
        ).rejects.toBe(failure)
        expect(records).toMatchObject([{ event: "server_error", reason: "unhandled_exception" }])
    })

    it("stays silent while a page is prerendered", async () => {
        const context = { ...contextFor("/404"), isPrerendered: true } as Context
        await securityLog(context, async () => new Response(null, { status: 500 }))
        expect(records).toEqual([])
    })

    it.each([
        ["no credential", {}, "auth_failed", "no_credential"],
        ["an invalid token", { Authorization: "Bearer not-a-jwt" }, "auth_failed", "invalid_jwt"],
        [
            "a cross-origin write",
            { Cookie: "CF_Authorization=x", Origin: "https://evil.example" },
            "access_denied",
            "cross_origin"
        ]
    ])("records the reason the identity middleware refused %s", async (_, headers, event, reason) => {
        vi.stubEnv("PROD", true)
        const context = contextFor("/api/v1/composers", { method: "POST", headers: headers as HeadersInit })
        await securityLog(context, async () => {
            return (await identity(context, async () => new Response("ok"))) as Response
        })
        expect(records.at(-1)).toMatchObject({ event, reason, caller: "none" })
    })
})

describe("logControlFailure", () => {
    it("leaves out everything on the error but its name, code and message", () => {
        const error = Object.assign(new Error("bad claim"), {
            code: "ERR_JWT_CLAIM_VALIDATION_FAILED",
            payload: { email: "person@example.test" }
        })
        logControlFailure("access_jwt", error)
        expect(records).toEqual([
            {
                type: "security",
                event: "control_failed",
                control: "access_jwt",
                error: "Error",
                code: "ERR_JWT_CLAIM_VALIDATION_FAILED",
                message: "bad claim"
            }
        ])
    })
})
