/**
 * middleware/path_normalization.ts
 *
 * Rejects request paths that percent-encode unreserved characters, so every later middleware matches the
 * same path Astro routes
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
import { middlewareErrorResponder } from "../lib/api/http"

/**
 * An escaped unreserved character, backslash, tab, CR or LF, or a doubly encoded escape
 *
 * Astro decodes the pathname until it stops changing, but raw-path comparisons see the escapes
 */
const AMBIGUOUS_ESCAPE = /%(?:4[1-9A-F]|5[0-9ACF]|6[1-9A-F]|7[0-9AE]|3[0-9]|2[DE]|0[9AD]|25[0-9A-F]{2})/i

export const pathNormalization: MiddlewareHandler = async (context, next) => {
    const { pathname } = new URL(context.request.url)
    // Astro collapses duplicate slashes before routing
    if (pathname.includes("//") || AMBIGUOUS_ESCAPE.test(pathname)) {
        return middlewareErrorResponder(context.request, 400)
    }
    return next()
}
