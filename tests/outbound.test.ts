/**
 * tests/outbound.test.ts
 *
 * Copyright (C) 2026 Michael Wong.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { env } from "cloudflare:test"
import * as jose from "jose"
import { afterEach, describe, expect, it, vi } from "vitest"
import { isServiceTokenJWT } from "../src/lib/api/authenticate.ts"
import { list_users } from "../src/lib/api/access_iam_mgmt.ts"
import { fetchOutbound } from "../src/lib/api/outbound.ts"

// src/env.d.ts declares only the verification half of jose
const { exportJWK, generateKeyPair, SignJWT } = jose as any

afterEach(() => void vi.restoreAllMocks())

const redirected = () => new Response(null, { status: 302, headers: { Location: "https://evil.example/" } })

describe("fetchOutbound", () => {
    it("sets a time limit and does not follow redirects", async () => {
        const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("ok"))
        await fetchOutbound("https://service.example/", { method: "POST" })
        const [url, init] = fetch.mock.calls[0]
        // workerd rejects unsupported options when the Request is built
        const request = new Request(url as string, init)
        expect(request.method).toBe("POST")
        expect(request.redirect).toBe("manual")
        expect(init?.signal).toBeInstanceOf(AbortSignal)
    })

    it("makes an Access policy read fail on a redirect", async () => {
        vi.spyOn(globalThis, "fetch").mockImplementation(async () => redirected())
        await expect(list_users()).rejects.toThrow("302")
    })
})

describe("Access JWT algorithms", () => {
    it("accepts RS256 and refuses another algorithm from the same key set", async () => {
        const team_domain = "https://team.example"
        const original = env.TEAM_DOMAIN
        ;(env as any).TEAM_DOMAIN = team_domain
        try {
            const rs256 = await generateKeyPair("RS256", { extractable: true })
            const es256 = await generateKeyPair("ES256", { extractable: true })
            const keys = [
                { ...(await exportJWK(rs256.publicKey)), kid: "rs" },
                { ...(await exportJWK(es256.publicKey)), kid: "es" }
            ]
            vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ keys }))
            const sign = (alg: string, kid: string, key: CryptoKey) =>
                new SignJWT({ common_name: "service" })
                    .setProtectedHeader({ alg, kid })
                    .setIssuer(team_domain)
                    .setAudience("aud")
                    .setExpirationTime("5m")
                    .sign(key)
            expect(await isServiceTokenJWT(await sign("RS256", "rs", rs256.privateKey), "aud")).toBe(true)
            expect(await isServiceTokenJWT(await sign("ES256", "es", es256.privateKey), "aud")).toBe(false)
        } finally {
            ;(env as any).TEAM_DOMAIN = original
        }
    })
})
