/**
 * lib/search/results.ts
 *
 * Index loading and result paging shared by the basic and advanced search pages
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

import type { FacetEntry } from "./facets"
import { withPage, withShowAll, type PageWindow } from "./pagination"

let pagefind: PagefindApi | null = null

/** Loads and initializes Pagefind once per page view. */
export async function loadPagefind(): Promise<PagefindApi> {
    if (!pagefind) {
        // The path is built at runtime (not a string literal) so neither Vite nor TypeScript tries to
        // resolve this module now; generated post build
        const pagefindPath = "/pagefind/pagefind.js"
        const mod = (await import(/* @vite-ignore */ pagefindPath)) as PagefindApi
        await mod.init()
        pagefind = mod
    }
    return pagefind
}

let facetsCache: FacetEntry[] | null = null

/** Loads the database facet index once per page view; a failed response counts as an empty index. */
export async function loadFacets(): Promise<FacetEntry[]> {
    if (!facetsCache) {
        const response = await fetch("/search/advanced/db-search-index.json")
        facetsCache = response.ok ? ((await response.json()) as FacetEntry[]) : []
    }
    return facetsCache
}

/** Describes which results are on screen, e.g. "21–40 of 57 results". */
export function pageStatusText(pageWindow: PageWindow): string {
    const noun = pageWindow.totalCount === 1 ? "result" : "results"
    if (pageWindow.showingAll) return `${pageWindow.totalCount} ${noun}`
    return `${pageWindow.start + 1}–${pageWindow.end} of ${pageWindow.totalCount} ${noun}`
}

function pagingButton(text: string, onClick: () => void, disabled = false): HTMLButtonElement {
    const button = document.createElement("button")
    button.type = "button"
    button.textContent = text
    button.disabled = disabled
    button.addEventListener("click", onClick)
    return button
}

/**
 * Renders the paging controls for a completed search
 *
 * @param {HTMLElement} container - the wrapper to fill; left empty when there is nothing to page
 * @param {PageWindow} pageWindow - the window being shown
 * @param {URLSearchParams} params - the params the search ran with
 * @param {(params: URLSearchParams) => void} goTo - runs the search again with the chosen page's params
 */
export function renderPagination(
    container: HTMLElement,
    pageWindow: PageWindow,
    params: URLSearchParams,
    goTo: (params: URLSearchParams) => void
): void {
    const { page, totalPages, showingAll, totalCount } = pageWindow
    container.replaceChildren()
    if (totalPages <= 1 && showingAll) return
    const nav = document.createElement("div")
    nav.className = "search-pagination"
    if (!showingAll) {
        const label = document.createElement("span")
        label.textContent = `Page ${page} of ${totalPages}`
        nav.appendChild(pagingButton("← Previous", () => goTo(withPage(params, page - 1)), page <= 1))
        nav.appendChild(label)
        nav.appendChild(pagingButton("Next →", () => goTo(withPage(params, page + 1)), page >= totalPages))
    }
    nav.appendChild(
        pagingButton(showingAll ? "Show paginated" : `Show all ${totalCount}`, () =>
            goTo(showingAll ? withPage(params, 1) : withShowAll(params))
        )
    )
    container.appendChild(nav)
}
