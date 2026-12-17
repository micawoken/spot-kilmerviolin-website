/**
 * lib/api/outbound.ts
 *
 * Shared fetch settings for calls to fixed third-party services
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

export const OUTBOUND_TIMEOUT_MS = 10_000

/**
 * Calls a third-party service with a time limit and without following redirects
 *
 * A redirect comes back as a 3xx response, so callers must check `response.ok`
 *
 * @param {string} url - the service URL
 * @param {RequestInit} init - the fetch options
 * @returns {Promise<Response>} the service's response
 * @throws {DOMException} a TimeoutError when the service does not answer in time
 */
export function fetchOutbound(url: string, init: RequestInit): Promise<Response> {
    // workerd does not implement redirect: "error"
    return fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS) })
}
