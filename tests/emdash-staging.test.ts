/**
 * emdash-staging.test.ts
 *
 * Tests for the staging EmDash block (src/lib/api/emdash_staging.ts)
 *
 * Copyright (C) 2026 Michael Wong.
 *
 * This file is part of the spot-kilmerviolin-website program, available at
 * https://github.com/micawoken/spot-kilmerviolin-website.
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or (at your
 * option) any later version.
 *
 * This license is also subject to additional terms as specified in the README.md.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { blockStagingEmdash } from "../src/lib/api/emdash_staging.ts"

const STAGING = "https://staging-spot-kilmerviolin.nrnnet.workers.dev"
const PRODUCTION = "https://kilmer.nrnnet.xyz"

describe("blockStagingEmdash", () => {
    beforeEach(() => {
        vi.stubEnv("PROD", true)
    })
    afterEach(() => {
        vi.unstubAllEnvs()
    })

    it.each([
        "/_emdash",
        "/_emdash/admin",
        "/_emdash/admin/setup",
        "/_emdash/api/setup",
        "//_emdash/admin",
        "/%5Femdash/admin",
        "/_%65mdash/admin",
        "/%255Femdash/admin",
        "/%25255Femdash/api/setup",
        "/_%2565mdash"
    ])("responds 404 to %s on staging", (path) => {
        expect(blockStagingEmdash(new Request(STAGING + path))?.status).toBe(404)
    })

    it("responds 404 to a POST on staging", () => {
        const request = new Request(`${STAGING}/_emdash/api/setup`, { method: "POST" })
        expect(blockStagingEmdash(request)?.status).toBe(404)
    })

    it.each(["/", "/search/", "/admin", "/_emdash-other", "/%E0%A4%A"])("lets %s through on staging", (path) => {
        expect(blockStagingEmdash(new Request(STAGING + path))).toBeNull()
    })

    it("lets EmDash through on production", () => {
        expect(blockStagingEmdash(new Request(`${PRODUCTION}/_emdash/admin`))).toBeNull()
    })

    it("lets EmDash through in local development", () => {
        vi.stubEnv("PROD", false)
        expect(blockStagingEmdash(new Request("http://localhost:4321/_emdash/admin"))).toBeNull()
    })
})
