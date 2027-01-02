/**
 * lib/api/db_contributor.ts
 *
 * Applies contributors wrapper to the database.ts wrappers, providing a high-level interface
 *
 * Copyright (C) 2026 Michael Wong.
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or any later version.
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

import { CONTRIBUTOR, exec_string } from "./d1.ts"
import {
    _addPrimitive,
    _addPrimitiveBatch,
    _getPrimitive,
    _updatePrimitive,
    _updatePrimitivePartial,
    _deletePrimitive,
    _listPrimitive,
    _getWrapper,
    _listWrapper,
    findNameConflicts,
    type DatabaseListOptions
} from "./database.ts"
import { logSecurityEvent } from "./security_log.ts"

/**
 * Records a write to the fields that decide who can sign in and what they can do
 *
 * @param action what happened to the account
 * @param target the contributor id
 * @param record the fields written, if any
 */
function logAccountChange(action: "create" | "update" | "delete", target: number, record: Partial<Contributor> = {}) {
    const { active, admin, roles } = record
    const sets_login_email = "identity_email" in record
    if (action === "update" && !sets_login_email && !["active", "admin", "roles"].some((key) => key in record)) {
        return
    }
    logSecurityEvent("account_change", { action, target, active, admin, roles, sets_login_email })
}

/** Thrown when a write would leave the site with no active administrator */
export class LastAdminError extends Error {}

/**
 * Refuses a write that would remove the last active administrator, by demotion, deactivation or deletion
 *
 * Reads D1 directly (no cache). Check-then-write, so two concurrent removals of the last two admins can
 * still both pass.
 *
 * @param id the contributor being demoted, deactivated or deleted
 * @throws LastAdminError if id is an active administrator and no other active administrator exists
 */
async function assertOtherAdminExists(id: number): Promise<void> {
    const result = await exec_string(
        `SELECT COUNT(*) AS admins, MAX(contributor_id = ?) AS target_is_admin FROM ${CONTRIBUTOR.name} WHERE admin = 1 AND active = 1`,
        [id]
    )
    const row = result.results[0] as { admins: number; target_is_admin: number | null }
    if (row.target_is_admin === 1 && row.admins <= 1) {
        throw new LastAdminError("Refused: this would leave no active administrator")
    }
}

/**
 * Get a contributor record based on a unique param
 *
 * @param ctx the Cloudflare Worker ExecutionContext
 * @param param the unique column being queried on (from D1Schema.index, i.e. the D1 types, not API types)
 * @param value the value of the unique column being queried
 * @returns the contributor record matching the query, or null if not found
 * @throws an error if the param is not a unique column
 */
export async function getContributor(
    ctx: ExecutionContext,
    param: string,
    value: string
): Promise<ContributorRecord | null> {
    // given the unique param and its value, return the contributor record
    // caching is implemented at the primitive level
    return _getWrapper(
        CONTRIBUTOR,
        await _getPrimitive(ctx, CONTRIBUTOR, param, value)
    ) as Promise<ContributorRecord | null>
}

/**
 * Add a contributor record to the database
 *
 * @param ctx the Cloudflare Worker ExecutionContext
 * @param record the contributor record to add
 * @returns the id of the new record
 */
export async function addContributor(ctx: ExecutionContext, record: Contributor): Promise<number> {
    // adds a contributor record to the database, returning the new record's id
    const id = await _addPrimitive(ctx, CONTRIBUTOR, record)
    logAccountChange("create", id, record)
    return id
}

/**
 * Add several contributor records to the database in a single atomic transaction.
 *
 * @param ctx the Cloudflare Worker ExecutionContext
 * @param records the contributor records to add
 * @returns the ids of the new records, in input order
 * @throws an error if the batch fails (nothing is written)
 */
export async function addContributorsBatch(ctx: ExecutionContext, records: Contributor[]): Promise<number[]> {
    const ids = await _addPrimitiveBatch(ctx, CONTRIBUTOR, records)
    ids.forEach((id, index) => logAccountChange("create", id, records[index]))
    return ids
}

/**
 * Update a contributor record in the database
 *
 * @param ctx the Cloudflare Worker ExecutionContext
 * @param id the id of the record to update
 * @param record the updated contributor record; all fields must be provided
 * @returns null if successful
 * @throws an error if the record is invalid or if the id does not exist
 * @throws LastAdminError if the update would demote or deactivate the last active administrator
 */
export async function updateContributor(ctx: ExecutionContext, id: number, record: Contributor): Promise<null> {
    if (!record.admin || !record.active) {
        await assertOtherAdminExists(id)
    }
    await _updatePrimitive(ctx, CONTRIBUTOR, id, record)
    logAccountChange("update", id, record)
    return null
}

/**
 * Perform a partial update on a contributor record in the database
 *
 * @param ctx the Cloudflare Worker ExecutionContext
 * @param id the id of the record to update
 * @param record the updated contributor record; only provided fields will be updated
 * @param allowProtected whether the caller has authorized writing protected columns (roles/admin/
 *   identity_email); the caller must perform its own elevation/permission check before passing true
 * @returns null if successful
 * @throws an error if the record is invalid, if the id does not exist, or if it writes a protected column without authorization
 * @throws LastAdminError if the update would demote or deactivate the last active administrator
 */
export async function updateContributorPartial(
    ctx: ExecutionContext,
    id: number,
    record: Partial<Contributor>,
    allowProtected: boolean = false
): Promise<null> {
    if (("admin" in record && !record.admin) || ("active" in record && !record.active)) {
        await assertOtherAdminExists(id)
    }
    await _updatePrimitivePartial(ctx, CONTRIBUTOR, id, record, allowProtected)
    logAccountChange("update", id, record)
    return null
}

/**
 * Delete a contributor record from the database
 *
 * @param ctx the Cloudflare Worker ExecutionContext
 * @param id the id of the record to delete
 * @returns null if successful
 * @throws an error if the id does not exist
 * @throws LastAdminError if the record is the last active administrator
 */
export async function deleteContributor(ctx: ExecutionContext, id: number): Promise<null> {
    await assertOtherAdminExists(id)
    await _deletePrimitive(ctx, CONTRIBUTOR, id)
    logAccountChange("delete", id)
    return null
}

/**
 * List all contributor records in the database
 *
 * @param ctx the Cloudflare Worker ExecutionContext
 * @param options whether to read directly from D1 instead of cached table snapshots
 * @returns an array of all contributor records, or null if no records are found
 * @throws an error if the database query fails
 */
export async function listContributors(
    ctx: ExecutionContext,
    options: DatabaseListOptions = {}
): Promise<ContributorRecord[] | null> {
    return _listWrapper(CONTRIBUTOR, await _listPrimitive(ctx, CONTRIBUTOR, options)) as Promise<
        ContributorRecord[] | null
    >
}

/**
 * Conflict-detection hook for contributor bulk creates: flags candidate names that already exist or repeat
 * within the request (mirrors db_composer.ts's findComposerNameConflicts for the contributors.name UNIQUE column).
 *
 * @param ctx the Cloudflare Worker ExecutionContext
 * @param candidates the contributor records about to be written (their names)
 * @returns per-candidate name-conflict findings
 */
export async function findContributorNameConflicts(
    ctx: ExecutionContext,
    candidates: Array<{ name: string }>
): Promise<Array<{ index: number; reason: "within-request" | "exists"; message: string }>> {
    return findNameConflicts(await listContributors(ctx), candidates, "contributor")
}
