/**
 * wrangler-previews.test.ts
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

import { readFileSync } from "node:fs"
import ts from "typescript"
import { describe, expect, it } from "vitest"

interface Bindings {
    vars?: Record<string, unknown>
    durable_objects?: { bindings: { name: string }[] }
    d1_databases?: { binding: string; database_id: string }[]
    kv_namespaces?: { binding: string; id: string }[]
    r2_buckets?: { binding: string; bucket_name: string }[]
    images?: { binding: string }
    version_metadata?: { binding: string }
    ratelimits?: { name: string; namespace_id: string }[]
}

const text = readFileSync(new URL("../../wrangler.jsonc", import.meta.url), "utf8")
const parsed = ts.parseConfigFileTextToJson("wrangler.jsonc", text)
if (parsed.error) throw new Error(`wrangler.jsonc does not parse: ${String(parsed.error.messageText)}`)
const production = parsed.config as Bindings & { previews?: Bindings }
const previews = production.previews ?? {}

/** Binding names a config declares, per binding type. */
function names(config: Bindings) {
    const sorted = (list: string[] | undefined) => [...(list ?? [])].sort()
    return {
        vars: sorted(Object.keys(config.vars ?? {})),
        durable_objects: sorted(config.durable_objects?.bindings.map((b) => b.name)),
        d1_databases: sorted(config.d1_databases?.map((b) => b.binding)),
        kv_namespaces: sorted(config.kv_namespaces?.map((b) => b.binding)),
        r2_buckets: sorted(config.r2_buckets?.map((b) => b.binding)),
        images: config.images?.binding,
        version_metadata: config.version_metadata?.binding,
        ratelimits: sorted(config.ratelimits?.map((b) => b.name))
    }
}

/** Values shared by both lists. */
function overlap(a: string[] | undefined, b: string[] | undefined) {
    return (a ?? []).filter((value) => (b ?? []).includes(value))
}

describe("wrangler.jsonc previews block", () => {
    it("declares every production var and binding, since Previews inherit none", () => {
        expect(names(previews)).toEqual(names(production))
    })

    it("binds staging resources, never production's", () => {
        expect(
            overlap(
                previews.d1_databases?.map((b) => b.database_id),
                production.d1_databases?.map((b) => b.database_id)
            )
        ).toEqual([])
        expect(
            overlap(
                previews.kv_namespaces?.map((b) => b.id),
                production.kv_namespaces?.map((b) => b.id)
            )
        ).toEqual([])
        expect(
            overlap(
                previews.r2_buckets?.map((b) => b.bucket_name),
                production.r2_buckets?.map((b) => b.bucket_name)
            )
        ).toEqual([])
        expect(
            overlap(
                previews.ratelimits?.map((b) => b.namespace_id),
                production.ratelimits?.map((b) => b.namespace_id)
            )
        ).toEqual([])
    })
})
