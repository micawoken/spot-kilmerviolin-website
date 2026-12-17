/**
 * tests/admin-entity-interactions.test.ts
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
import { initEntityDelete, initEntityEdit, initEntityInfo } from "../src/scripts/entity_pages"

const status = () => document.querySelector("#transaction-status")?.textContent

function submitId(id: string): void {
    document.querySelector<HTMLInputElement>("#form-id-entry-id")!.value = id
    document.querySelector<HTMLFormElement>("#generic-form-id-entry")!.requestSubmit()
}

beforeEach(() => {
    document.body.innerHTML = `
        <div id="generic-form-id-entry-container">
            <form id="generic-form-id-entry">
                <input id="form-id-entry-id" name="id" />
                <input id="form-id-entry-search-input" />
                <button type="button" id="form-id-entry-search-button"></button>
                <div id="form-id-entry-search-results"></div>
            </form>
        </div>
        <form id="generic-form-composers" class="hidden">
            <input id="form-composers-id" name="id" type="hidden" />
            <input id="form-composers-name" name="name" />
        </form>
        <p id="transaction-status"></p>
    `
    vi.stubGlobal("confirm", vi.fn().mockReturnValue(true))
    vi.stubGlobal(
        "fetch",
        vi.fn().mockImplementation(async () => Response.json({ comment: "expected test failure" }, { status: 500 }))
    )
    vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
})

describe("initEntityDelete", () => {
    it("sends nothing when the confirmation is declined", () => {
        vi.mocked(confirm).mockReturnValue(false)
        initEntityDelete("contributor_partial")
        submitId("4")
        expect(confirm).toHaveBeenCalledWith("Are you sure you want to permanently delete this contributor?")
        expect(fetch).not.toHaveBeenCalled()
    })

    it("deletes the entered ID once confirmed", async () => {
        initEntityDelete("composer")
        submitId("4")
        await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce())
        const [url, init] = vi.mocked(fetch).mock.calls[0]
        expect(String(url)).toContain("composers/4")
        expect(init?.method).toBe("DELETE")
    })
})

describe("initEntityInfo", () => {
    it("reads the entered ID without asking for confirmation", async () => {
        initEntityInfo("composer")
        submitId("4")
        await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce())
        expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain("composers/4")
        expect(confirm).not.toHaveBeenCalled()
    })
})

describe("initEntityEdit", () => {
    const record = { id: 4, name: "Test Composer" }
    const editForm = () => document.querySelector<HTMLFormElement>("#generic-form-composers")!
    const lookup = () => document.querySelector("#generic-form-id-entry-container")!

    beforeEach(() => {
        vi.mocked(fetch).mockImplementation(async () => Response.json({ success: true, payload: record, comment: "" }))
    })

    it("prefills and reveals the edit form, then hides the lookup", async () => {
        const onPrefilled = vi.fn()
        initEntityEdit("composer", { onPrefilled })
        submitId("4")
        await vi.waitFor(() => expect(lookup().classList.contains("hidden")).toBe(true))
        expect(editForm().classList.contains("hidden")).toBe(false)
        expect(document.querySelector<HTMLInputElement>("#form-composers-name")!.value).toBe("Test Composer")
        expect(onPrefilled).toHaveBeenCalledWith(expect.objectContaining(record), editForm())
    })

    it("shows the refusal and leaves the form empty when the record may not be edited", async () => {
        initEntityEdit("composer", {
            assertEditable: () => {
                throw new Error("not yours")
            }
        })
        submitId("4")
        await vi.waitFor(() => expect(status()).toBe("Error: not yours"))
        expect(editForm().classList.contains("hidden")).toBe(true)
        expect(document.querySelector<HTMLInputElement>("#form-composers-name")!.value).toBe("")
        expect(lookup().classList.contains("hidden")).toBe(false)
    })
})
