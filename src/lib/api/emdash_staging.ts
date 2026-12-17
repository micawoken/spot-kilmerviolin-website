/**
 * lib/api/emdash_staging.ts
 *
 * Blocks EmDash on staging ahead of its own middleware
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

import { detectEnvironment } from "./environment"
import { middlewareErrorResponder } from "./http"

/**
 * Responds 404 to any EmDash request on staging
 *
 * EmDash registers its middleware outside the site's, so on staging's unconfigured CMS it would redirect to
 * its setup page before middleware/identity.ts could respond
 *
 * @param {Request} request - the incoming request, before Astro handles it
 * @returns {Response | null} the 404 response, or null if the request should proceed
 */
export function blockStagingEmdash(request: Request): Response | null {
    const segment = new URL(request.url).pathname.split("/").find((component) => component.length > 0)
    if (segment === undefined || decodeSegment(segment) !== "_emdash") {
        return null
    }
    if (detectEnvironment(request) !== "staging") {
        return null
    }
    return middlewareErrorResponder(request, 404, "This resource is not available on the staging preview.")
}

/**
 * Decodes a path segment until it stops changing, as Astro does before routing
 *
 * @param {string} segment - the raw path segment
 * @returns {string} the decoded segment, decoded as far as its escapes are valid
 */
function decodeSegment(segment: string): string {
    let decoded = segment
    let previous: string
    do {
        previous = decoded
        try {
            decoded = decodeURIComponent(previous)
        } catch {
            return previous
        }
    } while (decoded !== previous)
    return decoded
}
