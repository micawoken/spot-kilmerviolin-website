/**
 * tests/search-results-interactions.test.ts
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

import { beforeEach, describe, expect, it, vi } from "vitest"
import { computePageWindow } from "../src/lib/search/pagination"
import { pageStatusText, renderPagination } from "../src/lib/search/results"

let container: HTMLElement
const goTo = vi.fn<(params: URLSearchParams) => void>()
const buttons = () => [...container.querySelectorAll("button")]

function render(totalCount: number, query: string): void {
    const params = new URLSearchParams(query)
    renderPagination(container, computePageWindow(totalCount, params), params, goTo)
}

beforeEach(() => {
    container = document.createElement("div")
    goTo.mockReset()
})

describe("pageStatusText", () => {
    it.each([
        [1, "", "1 result"],
        [5, "", "5 results"],
        [57, "page=2", "21–40 of 57 results"],
        [57, "perPage=all", "57 results"]
    ])("describes %i results with params %j", (count, query, expected) => {
        expect(pageStatusText(computePageWindow(count, new URLSearchParams(query)))).toBe(expected)
    })
})

describe("renderPagination", () => {
    it("pages both ways and keeps the other params", () => {
        render(57, "q=suite&page=2")
        expect(container.textContent).toBe("← PreviousPage 2 of 3Next →Show all 57")
        for (const button of buttons()) button.click()
        expect(goTo.mock.calls.map(([params]) => params.toString())).toEqual([
            "q=suite",
            "q=suite&page=3",
            "q=suite&perPage=all"
        ])
    })

    it("disables Previous on the first page and Next on the last", () => {
        render(57, "")
        expect(buttons().map((button) => button.disabled)).toEqual([true, false, false])
        render(57, "page=3")
        expect(buttons().map((button) => button.disabled)).toEqual([false, true, false])
    })

    it("offers a way back to pages after showing all", () => {
        render(57, "q=suite&perPage=all")
        expect(container.textContent).toBe("Show paginated")
        buttons()[0].click()
        expect(goTo.mock.calls[0][0].toString()).toBe("q=suite")
    })

    it.each(["", "perPage=all"])("renders nothing when every result fits on one page (params %j)", (query) => {
        for (const count of [0, 5, 20]) {
            render(count, query)
            expect(container.childElementCount).toBe(0)
        }
    })
})
