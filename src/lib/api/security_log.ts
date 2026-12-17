/**
 * lib/api/security_log.ts
 *
 * Structured security event records, written to Workers Logs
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

export type SecurityEvent =
    | "auth_failed"
    | "access_denied"
    | "rate_limited"
    | "request_rejected"
    | "server_error"
    | "change"
    | "token_auth"
    | "account_change"
    | "control_failed"

/** Why a request was refused, where the status code alone does not say */
export type SecurityReason =
    | "no_credential"
    | "invalid_jwt"
    | "invalid_api_token"
    | "invalid_build_token"
    | "ambiguous_token"
    | "missing_app_token"
    | "service_route"
    | "build_token_route"
    | "cross_origin"
    | "fallback_email"
    | "unknown_user"
    | "invalid_identity_state"
    | "page_permission"
    | "turnstile_failed"
    | "honeypot"
    | "spam_discarded"
    | "queue_full"
    | "unhandled_exception"

const ROUTINE_EVENTS: ReadonlySet<SecurityEvent> = new Set(["change", "token_auth", "account_change"])

/**
 * Writes one security event record
 *
 * Never pass personal content: no emails, names, IP addresses, query strings, tokens or message text.
 * Identify people by contributor id
 *
 * @param {SecurityEvent} event - the event name
 * @param {Record<string, unknown>} fields - the event's other fields
 */
export function logSecurityEvent(event: SecurityEvent, fields: Record<string, unknown>): void {
    const record = { type: "security", event, ...fields }
    // Workers Logs indexes the fields of a logged object
    if (ROUTINE_EVENTS.has(event)) {
        console.log(record)
    } else {
        console.warn(record)
    }
}

/**
 * Records that a security control could not complete its check
 *
 * Copies only the name, code and message, because the error object can carry token claims
 *
 * @param {string} control - the control that failed
 * @param {unknown} error - the caught error
 */
export function logControlFailure(control: string, error: unknown): void {
    const failure: Error & { code?: unknown } = error instanceof Error ? error : new Error("non-error value thrown")
    const { name, message, code } = failure
    logSecurityEvent("control_failed", { control, error: name, code, message })
}
