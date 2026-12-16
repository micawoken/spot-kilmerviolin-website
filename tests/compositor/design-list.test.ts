/**
 * tests/compositor/design-list.test.ts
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

import { afterEach, describe, expect, it, vi } from "vitest"

import { getJson } from "../../src/lib/compositor/design-list"
import { json } from "../helpers/build"

afterEach(() => {
    vi.unstubAllGlobals()
})

describe("getJson", () => {
    it("requests JSON and returns the parsed body", async () => {
        const fetchSpy = vi.fn().mockResolvedValue(json(200, { data: { items: [] } }))
        vi.stubGlobal("fetch", fetchSpy)

        await expect(getJson("/items", "Could not list items")).resolves.toEqual({ data: { items: [] } })
        expect(fetchSpy).toHaveBeenCalledExactlyOnceWith("/items", { headers: { Accept: "application/json" } })
    })

    it("prefixes the server's error message with the label", async () => {
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(json(403, { error: { message: "Not allowed" } })))

        await expect(getJson("/items", "Could not list items")).rejects.toThrow(/^Could not list items: Not allowed$/)
    })

    it("falls back to the status line for a non-JSON error body", async () => {
        const response = new Response("<html>", { status: 502, statusText: "Bad Gateway" })
        vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response))

        await expect(getJson("/items", "Could not list items")).rejects.toThrow(
            /^Could not list items: 502 Bad Gateway$/
        )
    })
})
