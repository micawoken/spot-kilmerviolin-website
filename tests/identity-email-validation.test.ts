/**
 * tests/identity-email-validation.test.ts
 *
 * Copyright (C) 2026 Michael Wong.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { afterEach, beforeEach, describe, it, expect, vi } from "vitest"
import { createExecutionContext } from "cloudflare:test"

vi.mock("../src/lib/api/access_iam_mgmt", () => ({
    add_user: vi.fn(async () => undefined),
    remove_user: vi.fn(async () => undefined),
    list_users: vi.fn(async () => [])
}))

import { PATCH as identityPATCH } from "../src/pages/api/v1/identity.ts"
import { PATCH as emailPATCH } from "../src/pages/api/v1/identity/email.ts"
import { PATCH as selfPATCH } from "../src/pages/api/v1/identity/self.ts"

function adminRequest(path: string, method: string, body: unknown) {
    return {
        request: new Request(`https://localhost${path}`, {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        }),
        locals: {
            cfContext: createExecutionContext(),
            identity: { id: -1, admin: true, active: true, permissions: {}, roles: [] }
        }
    } as any
}

describe("identity email changes reject malformed addresses", () => {
    it.each(["not-an-email", "a@b", "two words@example.com"])("PATCH /identity rejects %s", async (bad) => {
        const response = await identityPATCH(
            adminRequest("/api/v1/identity", "PATCH", [{ identity_email: { "old@example.com": bad } }])
        )
        expect(response.status).toBe(400)
    })

    it.each(["not-an-email", "a@b"])("PATCH /identity/email rejects %s", async (bad) => {
        const response = await emailPATCH(adminRequest("/api/v1/identity/email", "PATCH", [{ "old@example.com": bad }]))
        expect(response.status).toBe(400)
    })
})

describe("changing your own sign-in email requires an administrator", () => {
    // authorization is enforced only on a deployed host
    beforeEach(() => void vi.stubEnv("PROD", true))
    afterEach(() => void vi.unstubAllEnvs())

    function selfChange(identity: object, new_email: string) {
        const context = adminRequest("/api/v1/identity/self", "PATCH", [new_email])
        context.request = new Request("https://kilmer.nrnnet.xyz/api/v1/identity/self", context.request)
        context.locals.identity = { ...context.locals.identity, id: 1, allowed: true, enrollable: false, ...identity }
        return selfPATCH(context)
    }

    it("refuses an active non-admin", async () => {
        expect((await selfChange({ admin: false }, "new@example.com")).status).toBe(403)
    })

    it("refuses an inactive non-admin", async () => {
        expect((await selfChange({ admin: false, active: false }, "new@example.com")).status).toBe(401)
    })

    it("lets an admin through to validation", async () => {
        expect((await selfChange({ admin: true }, "not-an-email")).status).toBe(400)
    })
})
