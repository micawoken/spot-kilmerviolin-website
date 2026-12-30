/**
 * scripts/header_search.ts
 *
 * Opens and closes the public header's search bar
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

/** Wires the header's search button; does nothing on a page without the header */
export function initSearchToggle(): void {
    const toggle = document.getElementById("search-toggle")
    const form = document.getElementById("header-search-form")
    const input = form?.querySelector("input")
    const header = toggle?.closest("header")
    if (!(toggle instanceof HTMLButtonElement) || !(form instanceof HTMLFormElement) || !input || !header) {
        return
    }

    const setOpen = (open: boolean): void => {
        toggle.setAttribute("aria-expanded", String(open))
        toggle.setAttribute("aria-label", open ? "Close search" : "Search")
        toggle.classList.toggle("is-open", open)
        // A class, not `hidden`: `display: none` can't be transitioned
        form.classList.toggle("is-open", open)
        // Also hides the nav links, so they can't be focused underneath the search bar
        header.classList.toggle("is-search-open", open)
        if (open) {
            input.focus()
        }
    }
    const isOpen = (): boolean => toggle.getAttribute("aria-expanded") === "true"

    toggle.addEventListener("click", () => setOpen(!isOpen()))
    header.addEventListener("keydown", (event) => {
        // Escape during IME composition cancels the composition, not the search
        if (event.key === "Escape" && !event.isComposing && isOpen()) {
            setOpen(false)
            toggle.focus()
        }
    })
}
