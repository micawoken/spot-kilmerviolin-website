/**
 * scripts/rebuild_status.ts
 *
 * Infers whether the last triggered rebuild has gone live, from its trigger time and the live build's timestamp
 *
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

/**
 * Milliseconds after a trigger beyond which a build that has not gone live is reported as overdue
 */
export const REBUILD_OVERDUE_MS = 20 * 60 * 1000

/**
 * - live: no rebuild is waiting; the live build is the newest
 * - pending: a rebuild was triggered after the live build and is still within the expected build time
 * - overdue: a rebuild was triggered after the live build and has not gone live in REBUILD_OVERDUE_MS
 */
export type RebuildState = "live" | "pending" | "overdue"

/**
 * Classifies the last rebuild. The live build's timestamp is when its version was uploaded, so a successful
 * rebuild always carries a timestamp later than its trigger
 *
 * @param trigger_ms epoch milliseconds of the last rebuild trigger, or null if none is recorded
 * @param built_ms epoch milliseconds of the live build
 * @param now_ms the current time in epoch milliseconds
 * @returns the rebuild state
 */
export function rebuildState(trigger_ms: number | null, built_ms: number, now_ms: number): RebuildState {
    if (trigger_ms === null || isNaN(trigger_ms) || isNaN(built_ms) || built_ms >= trigger_ms) {
        return "live"
    }
    return now_ms - trigger_ms >= REBUILD_OVERDUE_MS ? "overdue" : "pending"
}

/**
 * User-facing description of a rebuild state
 *
 * @param state the rebuild state
 * @param trigger_ms epoch milliseconds of the last rebuild trigger, or null
 * @param built_ms epoch milliseconds of the live build
 * @returns the message to show
 */
export function rebuildStatusMessage(state: RebuildState, trigger_ms: number | null, built_ms: number): string {
    const format = (ms: number) => new Date(ms).toLocaleString()
    switch (state) {
        case "live":
            return isNaN(built_ms) ? "" : `The live site was built at ${format(built_ms)}.`
        case "pending":
            return `A rebuild was triggered at ${format(trigger_ms!)} and is not live yet. Builds usually take a few minutes.`
        case "overdue":
            return (
                `The rebuild triggered at ${format(trigger_ms!)} has not gone live after ` +
                `${REBUILD_OVERDUE_MS / 60000} minutes, so it has probably failed. ` +
                "Check Workers Builds in the Cloudflare dashboard, or ask an administrator."
            )
    }
}
