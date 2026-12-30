/**
 * @vitest-environment happy-dom
 * Copyright (C) 2026 Michael Wong.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { beforeEach, describe, expect, it } from "vitest"
import { initSearchToggle } from "../src/scripts/header_search"

const toggle = () => document.querySelector<HTMLButtonElement>("#search-toggle")!
const form = () => document.querySelector<HTMLFormElement>("#header-search-form")!
const input = () => document.querySelector<HTMLInputElement>("input")!

function press(target: HTMLElement, key: string, init: KeyboardEventInit = {}): void {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...init }))
}

beforeEach(() => {
    document.body.innerHTML = `
        <header>
            <form id="header-search-form"><input type="search" name="q"></form>
            <button type="button" id="search-toggle" aria-expanded="false" aria-label="Search"></button>
        </header>
    `
    initSearchToggle()
})

function expectOpen(open: boolean): void {
    expect(toggle().getAttribute("aria-expanded")).toBe(String(open))
    expect(toggle().getAttribute("aria-label")).toBe(open ? "Close search" : "Search")
    expect(form().classList.contains("is-open")).toBe(open)
    expect(document.querySelector("header")!.classList.contains("is-search-open")).toBe(open)
}

describe("header search", () => {
    it("opens with focus in the input, and closes on a second click", () => {
        toggle().click()
        expectOpen(true)
        expect(document.activeElement).toBe(input())
        toggle().click()
        expectOpen(false)
    })

    it.each(["input", "button"])("closes on Escape from the %s and returns focus to the button", (selector) => {
        toggle().click()
        press(document.querySelector<HTMLElement>(selector)!, "Escape")
        expectOpen(false)
        expect(document.activeElement).toBe(toggle())
    })

    it("stays open on other keys and while an input method is composing", () => {
        toggle().click()
        press(input(), "a")
        press(input(), "Escape", { isComposing: true })
        expectOpen(true)
    })

    it("ignores Escape while closed", () => {
        press(toggle(), "Escape")
        expectOpen(false)
        expect(document.activeElement).not.toBe(toggle())
    })
})
