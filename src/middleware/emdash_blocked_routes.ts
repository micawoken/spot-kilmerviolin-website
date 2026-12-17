/**
 * middleware/emdash_blocked_routes.ts
 *
 * Responds 404 to EmDash features this site does not use, which EmDash cannot disable by configuration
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

import type { MiddlewareHandler } from "astro"

/** Each entry blocks its own path and everything below it */
const BLOCKED_ROUTES = [
    // OAuth server: discovery, consent, client registration, device flow and tokens
    "/.well-known/oauth-authorization-server",
    "/.well-known/oauth-protected-resource",
    "/_emdash/oauth",
    "/_emdash/api/oauth",
    "/_emdash/api/admin/oauth-clients",
    // WordPress import by site URL; its callback takes a password in the query string
    "/_emdash/api/import/probe",
    "/_emdash/api/import/wordpress-plugin"
]

/**
 * Whether a path belongs to a blocked EmDash feature
 *
 * @param {string} pathname - the request path, already checked by pathNormalization
 * @returns {boolean} true when the path must be refused
 */
export function isBlockedEmdashRoute(pathname: string): boolean {
    return BLOCKED_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))
}

export const emdashBlockedRoutes: MiddlewareHandler = async (context, next) => {
    if (!isBlockedEmdashRoute(new URL(context.request.url).pathname)) {
        return next()
    }
    // the shape EmDash's admin client reads errors from
    return Response.json(
        { error: { code: "NOT_FOUND", message: "This feature is disabled on this site" } },
        { status: 404, headers: { "Cache-Control": "private, no-store" } }
    )
}
