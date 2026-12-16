/**
 * lib/build/memo.ts
 *
 * Build-time memoization for CMS and database reads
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
 * Wraps a read so it runs at most once per build process
 *
 * Every call returns the same Promise, so a derived result (e.g. a mapped array) keeps one reference
 * identity across callers. A rejection is cached too: the build fails on it rather than retrying.
 *
 * @param read the read to perform on first call
 * @returns a function returning the shared Promise
 */
export function memoOnce<T>(read: () => Promise<T>): () => Promise<T> {
    let cached: Promise<T> | null = null
    return () => (cached ??= read())
}
