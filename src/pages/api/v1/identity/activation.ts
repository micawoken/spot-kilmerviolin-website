/**
 * pages/api/v1/identity/activation.ts
 *
 * Provides an endpoint specific to activation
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

import type { APIContext, APIRoute } from "astro"
import { parseAPIRequest } from "../../../../lib/api/common"
import { constructResponse, constructResponseErrorHook } from "../../../../lib/api/http"
import { authEnabled } from "../../../../lib/api/environment"
import { auth_check } from "../../../../lib/public/authservice"
import { activateUser, deactivateUser, emailToId, getUserRecord } from "../../../../lib/public/usermgmt"
import { LastAdminError } from "../../../../lib/api/db_contributor"

/**
 * Shared validation and execution for both verbs
 *
 * @param context - the Astro API context
 * @param request - the Request object
 * @param activate - true to activate the listed users, false to deactivate them
 * @returns a Response object
 */
async function _processActivation(context: APIContext, request: Request, activate: boolean): Promise<Response> {
    const api_request = await parseAPIRequest(request)
    if (api_request instanceof Error) {
        return constructResponse(request, null, 400, `Bad request: ${api_request.message}`)
    }
    // verify that the request body is an array with a single item
    if (!Array.isArray(api_request.payload) || api_request.payload.length !== 1) {
        return constructResponse(request, null, 400, "Bad request: payload must be an array with a single item")
    }
    // verify the type of the request body and fields
    if (typeof api_request.payload[0] !== "object" || api_request.payload[0] === null) {
        return constructResponse(request, null, 400, "Bad request: payload must be a JSON object")
    }
    const emails = (api_request.payload[0] as { emails: unknown }).emails
    if (!Array.isArray(emails) || !emails.every((email: any) => typeof email === "string")) {
        return constructResponse(request, null, 400, "Bad request: emails field must be a list of strings (emails)")
    }
    if (emails.length > 5) {
        return constructResponse(request, null, 400, "Bad request: transaction exceeds max 5 users per request")
    }
    const errors: string[] = []
    const may_activate_admins = !authEnabled(request) || context.locals.identity?.admin === true
    // the toggles run sequential DB transactions; wrap them so a thrown error is reported as a clean
    // error response
    try {
        for (const email of emails) {
            const id = await emailToId(email)
            if (id === null) {
                errors.push(`no contributor record found for ${email}`)
                continue
            }
            // activating an administrator restores their authority, so user_activation alone is not enough
            if (activate && !may_activate_admins && (await getUserRecord(id)).admin) {
                const response = constructResponse(
                    request,
                    null,
                    403,
                    "Only an administrator may activate another administrator; previous transactions may have succeeded"
                )
                response.headers.append("X-MWMSC-Response-Errors", JSON.stringify(errors))
                return response
            }
            if (activate) {
                await activateUser(context.locals.cfContext, id)
            } else {
                await deactivateUser(context.locals.cfContext, id)
            }
        }
    } catch (error) {
        const response =
            error instanceof LastAdminError
                ? constructResponse(request, null, 409, error.message)
                : constructResponseErrorHook(
                      request,
                      error,
                      500,
                      "Failed to update activation state; previous transactions may have succeeded"
                  )
        response.headers.append("X-MWMSC-Response-Errors", JSON.stringify(errors))
        return response
    }
    const response = constructResponse(request, null, 200)
    response.headers.append("X-MWMSC-Response-Errors", JSON.stringify(errors))
    return response
}

/**
 * PUT /api/v1/identity/activation
 * Activates the contributor records mapped to the provided identity emails (sets active = true)
 *
 * Permissions required: one of (*admin*, user_activation); *admin* if a listed user is an administrator
 *
 * Meta: none
 * Body: required, JSON array containing one object of the shape { emails: string[] } (up to 5 emails)
 *
 * @param context - the Astro API context
 * @returns a Response object
 */
export const PUT: APIRoute = async (context): Promise<Response> => {
    const { request, locals } = context
    const auth_response = auth_check(request, locals.identity, ["user_activation"])
    if (auth_response !== null) {
        return auth_response
    }
    return _processActivation(context, request, true)
}

/**
 * DELETE /api/v1/identity/activation
 * Deactivates the contributor records mapped to the provided identity emails (sets active = false) and
 * revokes their API tokens
 *
 * Permissions required: *admin* (deactivation revokes an active user's access; not delegated)
 *
 * Meta: none
 * Body: required, JSON array containing one object of the shape { emails: string[] } (up to 5 emails)
 *
 * @param context - the Astro API context
 * @returns a Response object
 */
export const DELETE: APIRoute = async (context): Promise<Response> => {
    const { request, locals } = context
    const auth_response = auth_check(request, locals.identity, [], true)
    if (auth_response !== null) {
        return auth_response
    }
    return _processActivation(context, request, false)
}
