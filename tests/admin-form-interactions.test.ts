/**
 * tests/admin-form-interactions.test.ts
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
import { initFormAction, textField } from "../src/scripts/form_action"

const form = () => document.querySelector<HTMLFormElement>("form")!
const input = () => document.querySelector<HTMLInputElement>("input")!
const status = () => document.querySelector("#transaction-status")?.textContent

beforeEach(() => {
    document.body.innerHTML = `
        <form>
            <input name="email" value="user@example.com" />
            <button type="submit"></button>
        </form>
        <p id="transaction-status">idle</p>
    `
    vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => vi.restoreAllMocks())

describe("initFormAction", () => {
    it("disables the form during the request, then reports success and enables it", async () => {
        let finish = (_message: string): void => {}
        const run = vi.fn((_data: FormData) => new Promise<string>((resolve) => (finish = resolve)))
        initFormAction(form(), { run })
        form().requestSubmit()
        expect(status()).toBe("Processing request...")
        expect(input().disabled).toBe(true)
        expect(textField(run.mock.calls[0][0], "email")).toBe("user@example.com")
        finish("done")
        await vi.waitFor(() => expect(status()).toBe("done"))
        expect(input().disabled).toBe(false)
    })

    it("rejects an invalid field before the precheck", () => {
        const run = vi.fn(async () => "done")
        const precheck = vi.fn(() => true)
        initFormAction(form(), { run, precheck })
        input().value = "not-an-email"
        form().requestSubmit()
        expect(status()).toBe("Please correct the highlighted fields and try again.")
        expect(precheck).not.toHaveBeenCalled()
        expect(run).not.toHaveBeenCalled()
    })

    it.each([
        [false, "idle"],
        ["Error: missing", "Error: missing"]
    ])("stops when the precheck returns %j", (result, expected) => {
        const run = vi.fn(async () => "done")
        initFormAction(form(), { run, precheck: () => result })
        form().requestSubmit()
        expect(status()).toBe(expected)
        expect(input().disabled).toBe(false)
        expect(run).not.toHaveBeenCalled()
    })

    it("keeps a one-time form disabled after success but not after an error", async () => {
        const run = vi.fn().mockRejectedValueOnce(new Error("refused")).mockResolvedValueOnce("done")
        initFormAction(form(), { run, once: true })
        form().requestSubmit()
        await vi.waitFor(() => expect(status()).toBe("Error: refused"))
        expect(input().disabled).toBe(false)
        form().requestSubmit()
        await vi.waitFor(() => expect(status()).toBe("done"))
        expect(input().disabled).toBe(true)
    })
})
