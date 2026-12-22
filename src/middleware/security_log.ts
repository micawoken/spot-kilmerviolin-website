/**
 * middleware/security_log.ts
 *
 * Records the security-relevant outcome of each request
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
import { logSecurityEvent, type SecurityEvent } from "../lib/api/security_log"

const PROTECTED_ROOTS: ReadonlySet<string> = new Set(["api", "admin", "_emdash"])
const SAFE_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"])
const MAX_LOGGED_PATH_LENGTH = 200

/**
 * Classifies a finished request
 *
 * @param {Request} request - the request
 * @param {number} status - the response status
 * @param {App.Locals} locals - the request locals, filled in by the inner middleware
 * @returns {SecurityEvent | null} the event to record, or null when the request is not security-relevant
 */
export function classifyOutcome(request: Request, status: number, locals: App.Locals): SecurityEvent | null {
    switch (status) {
        case 401:
            return "auth_failed"
        case 403:
            return "access_denied"
        case 429:
            return "rate_limited"
    }
    if (status >= 500) {
        return "server_error"
    }
    // a reason on a success status marks a submission that was silently dropped
    if (status === 400 || locals.securityReason !== undefined) {
        return "request_rejected"
    }
    const { pathname } = new URL(request.url)
    // search is a read that takes its query in a POST body
    const writes = !SAFE_METHODS.has(request.method) && pathname !== "/api/v1/search"
    if (writes && PROTECTED_ROOTS.has(pathname.split("/")[1])) {
        return status < 400 ? "change" : "request_rejected"
    }
    return callerType(locals) === "access" || callerType(locals) === "none" ? null : "token_auth"
}

function callerType(locals: App.Locals): string {
    if (locals.tokenAuth) return "api_token"
    if (locals.buildTokenAuth) return "build_token"
    if (locals.emdashServiceAuth) return "service"
    return locals.identity ? "access" : "none"
}

export const securityLog: MiddlewareHandler = async (context, next) => {
    // build-time rendering has no caller
    if (context.isPrerendered) {
        return next()
    }
    const { request, locals } = context
    const record = (event: SecurityEvent, status: number) =>
        logSecurityEvent(event, {
            status,
            reason: locals.securityReason,
            method: request.method,
            path: new URL(request.url).pathname.slice(0, MAX_LOGGED_PATH_LENGTH),
            // Workers Logs masks the value of any key named "auth"
            caller: callerType(locals),
            actor: locals.identity?.id,
            ray: request.headers.get("CF-Ray")
        })
    let response: Response
    try {
        response = await next()
    } catch (error) {
        locals.securityReason = "unhandled_exception"
        record("server_error", 500)
        throw error
    }
    const event = classifyOutcome(request, response.status, locals)
    if (event !== null) {
        record(event, response.status)
    }
    return response
}
