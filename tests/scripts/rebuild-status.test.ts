/**
 * tests/scripts/rebuild-status.test.ts
 *
 * Copyright (C) 2026 Michael Wong.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect } from "vitest"

import { REBUILD_OVERDUE_MS, rebuildState, rebuildStatusMessage } from "../../src/scripts/rebuild_status"

const BUILT = Date.parse("2026-12-01T00:00:00Z")

describe("rebuildState", () => {
    it("is live with no recorded trigger", () => {
        expect(rebuildState(null, BUILT, BUILT + 1000)).toBe("live")
    })

    it("is live once a build newer than the trigger is running", () => {
        expect(rebuildState(BUILT - 60_000, BUILT, BUILT + 1000)).toBe("live")
    })

    it("is pending while a newer trigger is within the expected build time", () => {
        const trigger = BUILT + 60_000
        expect(rebuildState(trigger, BUILT, trigger + REBUILD_OVERDUE_MS - 1)).toBe("pending")
    })

    it("is overdue when a newer trigger has not gone live in time", () => {
        const trigger = BUILT + 60_000
        expect(rebuildState(trigger, BUILT, trigger + REBUILD_OVERDUE_MS)).toBe("overdue")
    })

    it("treats an unreadable build or trigger time as live rather than alarming", () => {
        expect(rebuildState(NaN, BUILT, BUILT)).toBe("live")
        expect(rebuildState(BUILT + 60_000, NaN, BUILT + REBUILD_OVERDUE_MS * 2)).toBe("live")
    })
})

describe("rebuildStatusMessage", () => {
    it("points to Workers Builds when overdue", () => {
        expect(rebuildStatusMessage("overdue", BUILT + 60_000, BUILT)).toMatch(/probably failed.*Workers Builds/)
    })

    it("says the rebuild is not live yet when pending", () => {
        expect(rebuildStatusMessage("pending", BUILT + 60_000, BUILT)).toMatch(/not live yet/)
    })
})
