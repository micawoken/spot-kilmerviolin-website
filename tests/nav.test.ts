/**
 * Copyright (C) 2026 Michael Wong.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, expect, it } from "vitest"
import { isCurrentPage } from "../src/lib/content/nav"

describe("isCurrentPage", () => {
    it.each([
        ["/about", "/about", true],
        ["/about", "/about/", true],
        ["/about/#team", "/about", true],
        ["/", "/", true],
        ["/", "/about", false],
        ["/database", "/database/composer", false],
        ["/about", "/about-us", false],
        ["https://example.test/about", "/about", false],
        ["//example.test", "/", false],
        ["#top", "/", false]
    ])("link %s on page %s: %s", (href, pathname, expected) => {
        expect(isCurrentPage(href, pathname)).toBe(expected)
    })
})
