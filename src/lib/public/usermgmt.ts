/**
 * lib/public/usermgmt.ts
 *
 * Provides functions to manage administrator accounts, including account creation, update, and delete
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

import { add_user, list_users, remove_user } from "../api/access_iam_mgmt"
import { conferFrom, requires, filterValidRoles } from "../api/authorize"
import { formatContribFromD1 } from "../api/common"
import { CONTRIBUTOR, recordTypeAssertComplete, getRecord } from "../api/d1"
import { _getPrimitiveCacheless } from "../api/database"
import { addContributor, deleteContributor, updateContributorPartial } from "../api/db_contributor"
import { isFallbackEmail } from "../api/fallback"
import { revokeApiTokensForContributor } from "../api/tokens"

/** Whether an identity email is present in the (lowercase) Cloudflare Access user list. */
function isEmailInAccess(email: string, accessList: string[]): boolean {
    return accessList.includes(email.toLowerCase())
}

function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error)
}

/**
 * Removes an Access entry added by a failed operation, then rethrows the operation's error
 *
 * @param {string} email the email that was added to Access
 * @param {unknown} cause the error that failed the operation
 * @throws the original error, or a combined error if the Access removal also fails
 */
async function undoAccessAdd(email: string, cause: unknown): Promise<never> {
    try {
        await remove_user(email)
    } catch (undo_error) {
        throw new Error(
            `${errorMessage(cause)}; removing ${email} from Access to undo the change also failed: ${errorMessage(undo_error)}`
        )
    }
    throw cause
}

/**
 * Builds a Contributor record for enrollment, applying the shared defaults
 */
function buildContributor(
    identity_email: string,
    name: string,
    major: string | null,
    class_year: number | null,
    roles: string[],
    active: boolean
): Contributor {
    return {
        name: name,
        identity_email: identity_email,
        public_email: identity_email,
        class_year: class_year,
        major: major,
        bio: "",
        image: null,
        roles: roles,
        active: active,
        admin: false,
        phases: null,
        tags: []
    }
}

/**
 * Looks up the raw (uncached) Contributor primitive by identity email, returning null when the user is
 * absent or the lookup fails
 */
async function getContributorPrimitiveByEmail(email: string): Promise<Record<string, string | number | null> | null> {
    try {
        return await _getPrimitiveCacheless(CONTRIBUTOR, "identity_email", email)
    } catch (error) {
        return null
    }
}

/**
 * Retrieves user information for an identity email from Cloudflare Access and the Contributor table
 *
 * @param identity_email the email of the user (which is used to authenticate with Access)
 * @returns a tuple, first with the ContributorRecord and second with whether the user is found in Access
 */
export async function getUserInfo(identity_email: string): Promise<[ContributorRecord | null, boolean]> {
    const access_info = await list_users()
    const in_access = isEmailInAccess(identity_email, access_info)
    try {
        const contrib_primitive = await _getPrimitiveCacheless(CONTRIBUTOR, "identity_email", identity_email)
        if (contrib_primitive === null) {
            return [null, in_access]
        }
        const contributor = formatContribFromD1(
            recordTypeAssertComplete(CONTRIBUTOR, contrib_primitive, false) as D1Contributor
        )
        return [contributor, true]
    } catch (error) {
        return [null, in_access]
    }
}

/**
 * Enrolls a user in Access and creates an authorization record (eliminating the need for self-enrollment)
 *
 * @param {ExecutionContext} ctx The Cloudflare Workers execution context
 * @param {Identity} acting_identity The Identity object of the user performing createUser
 * @param {boolean} confer Whether to confer the acting identity's conferrable roles to the new user
 * @param {string} identity_email The email of the user to be created (which is used to authenticate with Access)
 * @param {string} name The name of the user to be created
 * @param {string | null} major The major of the user to be created, or null to omit
 * @param {number | null} class_year The class year of the user to be created, or null to omit
 *
 */
export async function createUser(
    ctx: ExecutionContext,
    acting_identity: Identity,
    confer: boolean,
    identity_email: string,
    name: string,
    major: string | null,
    class_year: number | null
): Promise<void> {
    // verify the acting identity has permission to create users
    if (!acting_identity.admin && !requires("user_addition", acting_identity)) {
        throw new Error("Unauthorized: insufficient permissions to create user")
    }

    // an email already in Access without a record is finished here: the record is created and Access is
    // left as it was
    if ((await _getPrimitiveCacheless(CONTRIBUTOR, "identity_email", identity_email)) !== null) {
        throw new Error("User already exists in Contributor table; use finishUser()")
    }
    const in_access = isEmailInAccess(identity_email, await list_users())
    if (!in_access) {
        await add_user(identity_email)
    }
    // provide authorization
    let new_roles: string[]
    if (confer) {
        new_roles = conferFrom(acting_identity)
    } else {
        new_roles = []
    }
    const new_contributor = buildContributor(identity_email, name, major, class_year, new_roles, true)
    try {
        await addContributor(ctx, new_contributor)
    } catch (error) {
        if (in_access) {
            throw error
        }
        await undoAccessAdd(identity_email, error)
    }
}

/**
 * Whether a contributor record exists for an identity email
 *
 * @param {string} identity_email the identity email to look up
 * @throws if the lookup fails
 */
export async function hasContributorRecord(identity_email: string): Promise<boolean> {
    return (await _getPrimitiveCacheless(CONTRIBUTOR, "identity_email", identity_email)) !== null
}

/**
 * Deletes a contributor record and, if accesssync, removes its identity email from Access
 *
 * @param {ExecutionContext} ctx The Cloudflare Workers execution context
 * @param {number} id The id of the contributor to delete
 * @param {boolean} accesssync Whether to remove the identity email from Access
 * @throws if any step fails; a failure after the delete leaves the email in Access
 */
export async function deleteUserRecord(ctx: ExecutionContext, id: number, accesssync: boolean): Promise<void> {
    const email = accesssync ? await idToEmail(id) : null
    await deleteContributor(ctx, id)
    if (email === null || isFallbackEmail(email)) {
        return
    }
    try {
        await remove_user(email)
    } catch (error) {
        throw new Error(`Deleted contributor ${id}, but removing ${email} from Access failed: ${errorMessage(error)}`)
    }
}

/**
 * Completes enrollment of a registered user, if missing in Access or contributors
 * By default, if missing in contributors, the authorization record is permissionless and disabled
 *
 * @param {ExecutionContext} ctx The Cloudflare Workers execution context
 * @param {string} identity_email The email of the user to be finished (which is used to authenticate with Access)
 * @param {string} name The name of the user to be finished (required if the user is missing in the Contributor table)
 * @param {string | null} major The major of the user to be finished (optional; omitted values are stored as null)
 * @param {number | null} class_year The class year of the user to be finished (optional; omitted values are stored as null)
 */
export async function finishUser(
    ctx: ExecutionContext,
    identity_email: string,
    name?: string,
    major?: string | null,
    class_year?: number | null
): Promise<number | null | undefined> {
    // if a user is missing an access authentication or an authorization, this function can be used to fix a user's login flow
    const access_list = await list_users()
    const in_access = isEmailInAccess(identity_email, access_list)
    const d1_record = await getContributorPrimitiveByEmail(identity_email)

    if (d1_record === null && !in_access) {
        // user does not exist
        return undefined
    }
    if (d1_record !== null && in_access) {
        // user is fully enrolled
        return undefined
    }

    if (!in_access) {
        // user is missing Access enrollment, so add them
        await add_user(identity_email)
    }
    if (d1_record === null) {
        // user is missing Contributor enrollment, so add them
        // major and class_year are nullable columns; only the name is required to create the record
        if (name === undefined) {
            throw new Error("Missing required information to finish user enrollment in Contributor table")
        }
        const new_contributor = buildContributor(identity_email, name, major ?? null, class_year ?? null, [], false)
        return await addContributor(ctx, new_contributor)
    }
    return null
}

/**
 * Activates a contributor record, authorizing add permissions and limited edit permissions
 * This does not confer Access authentication, which is required for a contributor record to be used
 *
 * @param {ExecutionContext} ctx The Cloudflare Workers execution context
 * @param {number} id The id of the user to be activated
 */
export async function activateUser(ctx: ExecutionContext, id: number): Promise<void> {
    // allowProtected: "active" is a protected column (it is authorization state, not a profile field), and
    // this function is the deliberate, permission-checked path for writing it - PUT /api/v1/identity/activation
    // gates on user_activation. Same contract as elevateUser/demoteUser below.
    await updateContributorPartial(ctx, id, { active: true }, true)
}

/**
 * Deactivates a contributor record and revokes its API tokens, removing add and edit permissions except
 * edits to the user's own public profile
 * This does not affect Access authentication. An administrator's authority is suspended until reactivation
 *
 * @param {ExecutionContext} ctx The Cloudflare Workers execution context
 * @param {number} id The id of the user to be deactivated
 * @throws LastAdminError if the user is the last active administrator
 */
export async function deactivateUser(ctx: ExecutionContext, id: number): Promise<void> {
    // allowProtected: see activateUser. Callers are the admin-only DELETE /api/v1/identity/activation, the
    // self-service DELETE /api/v1/identity/self, and removeUser's autodeactivation - each authorized upstream.
    await updateContributorPartial(ctx, id, { active: false }, true)
    await revokeApiTokensForContributor(id, Date.now())
}

/**
 * Designates a user as an administrator
 * This does not confer Access authentication
 *
 * @param {ExecutionContext} ctx The Cloudflare Workers execution environment
 * @param {number} id The id of the user to be elevated
 */
export async function elevateUser(ctx: ExecutionContext, id: number): Promise<void> {
    await updateContributorPartial(ctx, id, { admin: true }, true)
}

/**
 * Removes a user from administrator status
 * This does not affect Access authentication
 *
 * @param {ExecutionContext} ctx The Cloudflare Workers execution environment
 * @param {number} id The id of the user to be demoted
 */
export async function demoteUser(ctx: ExecutionContext, id: number): Promise<void> {
    await updateContributorPartial(ctx, id, { admin: false }, true)
}

/**
 * Pulls the contributor record by ID and performs a type assertion
 *
 * @param {number} id the id of the contributor to be fetched
 * @returns the contributor record, formatted as a ContributorRecord
 */
export async function getUserRecord(id: number): Promise<ContributorRecord> {
    try {
        const record_primitive = await getRecord(CONTRIBUTOR, id)
        if (record_primitive.results.length === 0) {
            throw new Error("User not found")
        }
        return formatContribFromD1(
            recordTypeAssertComplete(
                CONTRIBUTOR,
                record_primitive.results[0] as Record<string, string | number | null>,
                false
            ) as D1Contributor
        )
    } catch (error) {
        throw new Error("User not found")
    }
}

/**
 * Assigns a role to a user, conferring permissions according to the role profile
 *
 * @param {ExecutionContext} ctx The Cloudflare Workers execution context
 * @param {number} id The id of the user to be assigned a role
 * @param {string} role The role to be assigned to the user
 */
export async function assignRole(ctx: ExecutionContext, id: number, role: string): Promise<void> {
    const record = await getUserRecord(id)
    const current_roles = record.roles
    if (current_roles.includes(role)) {
        // role is already assigned
        return
    }
    current_roles.push(role)
    // server-side guard: persist only defined roles. Every write to the roles column is filtered so an
    // unknown role string can never reach storage, which keeps the identity permission aggregation bounded
    // to the defined role set (see filterValidRoles / permissionsFromRoles).
    await updateContributorPartial(ctx, id, { roles: filterValidRoles(current_roles) }, true)
}

/**
 * Removes a role from a user, removing permissions according to the role profile
 *
 * @param {ExecutionContext} ctx The Cloudflare Workers execution context
 * @param {number} id The id of the user to be unassigned a role
 * @param {string} role The role to be removed from the user
 */
export async function removeRole(ctx: ExecutionContext, id: number, role: string): Promise<void> {
    const record = await getUserRecord(id)
    if (!record.roles.includes(role)) {
        // role is not assigned
        return
    }
    const new_roles = record.roles.filter((r) => r !== role)
    await updateContributorPartial(ctx, id, { roles: new_roles }, true)
}

/**
 * Runs a record write that changes an identity email, keeping Access in step: adds the new email (if
 * enroll), runs the write, then removes the old email. A failed write undoes the Access addition
 *
 * @param {string} old_email The contributor's current identity email
 * @param {string} new_email The identity email the write stores
 * @param {boolean} enroll Whether to add the new email to Access
 * @param {() => Promise<unknown>} write The record write
 * @throws if any step fails; a failure after the write leaves the old email in Access
 */
async function moveLoginEmail(
    old_email: string,
    new_email: string,
    enroll: boolean,
    write: () => Promise<unknown>
): Promise<void> {
    const normalized_new = new_email.trim().toLowerCase()
    // an entry that predates this change may belong to someone else; never undo it
    const added = enroll && !isEmailInAccess(normalized_new, await list_users())
    if (added) {
        await add_user(normalized_new)
    }
    try {
        await write()
    } catch (error) {
        if (added) {
            await undoAccessAdd(normalized_new, error)
        }
        throw error
    }
    // a case-only change is the same Access entry
    if (old_email.trim().toLowerCase() === normalized_new) {
        return
    }
    try {
        await remove_user(old_email)
    } catch (error) {
        throw new Error(
            `Changed the identity email to ${normalized_new}, but removing ${old_email} from Access failed: ${errorMessage(error)}`
        )
    }
}

/**
 * Changes a contributor's identity email in Access and D1, enrolling the new email in Access
 *
 * @param {ExecutionContext} ctx The Cloudflare Workers execution context
 * @param {number} id The id of the contributor whose email is to be changed
 * @param {string} old_email The contributor's current identity email
 * @param {string} new_email The new identity email
 * @throws if any step fails; a failure after the record update leaves the old email in Access
 */
export async function _changeLoginEmail(
    ctx: ExecutionContext,
    id: number,
    old_email: string,
    new_email: string
): Promise<void> {
    // normalize to lowercase so the stored identity_email matches the lowercased JWT email used for
    // identity lookups (Cloudflare Access is case-insensitive)
    const normalized_new = new_email.trim().toLowerCase()
    await moveLoginEmail(old_email, normalized_new, true, () =>
        updateContributorPartial(ctx, id, { identity_email: normalized_new }, true)
    )
}

/**
 * Runs a contributor record write that may change its identity email, moving the Access entry with it.
 * A contributor not in Access stays out, and a fallback email is never enrolled
 *
 * @param {number} id The id of the contributor being written
 * @param {string | undefined} new_email The identity email the write stores, or undefined if unchanged
 * @param {() => Promise<unknown>} write The record write
 * @throws if any step fails; a failure after the write leaves the old email in Access
 */
export async function writeWithLoginEmail(
    id: number,
    new_email: string | undefined,
    write: () => Promise<unknown>
): Promise<void> {
    const old_email = new_email === undefined ? null : await idToEmail(id)
    if (new_email === undefined || old_email === null || old_email.toLowerCase() === new_email.trim().toLowerCase()) {
        await write()
        return
    }
    const enroll = !isFallbackEmail(new_email) && isEmailInAccess(old_email, await list_users())
    await moveLoginEmail(old_email, new_email, enroll, write)
}

/**
 * Changes a user's identity email used to log into Access (and also updates the contributor record)
 *
 * @param {ExecutionContext} ctx The Cloudflare Workers execution context
 * @param {number} id The id of the user whose email is to be changed
 * @param {string} new_email The new email address for the user
 */
export async function changeLoginEmail(ctx: ExecutionContext, id: number, new_email: string): Promise<void> {
    const record = await getUserRecord(id)
    const old_email = record.identity_email
    // update contributor data
    await _changeLoginEmail(ctx, id, old_email, new_email)
}

/**
 * Replaces a user's entire set of roles with the provided list (set semantics, as opposed to the
 * incremental add/remove of assignRole/removeRole). Invalid roles are filtered out server-side, so any
 * role not defined in authorize.ts is silently dropped rather than persisted.
 *
 * @param {ExecutionContext} ctx The Cloudflare Workers execution context
 * @param {number} id The id of the user whose roles are to be set
 * @param {string[]} roles The complete list of roles the user should have
 */
export async function setRoles(ctx: ExecutionContext, id: number, roles: string[]): Promise<void> {
    // setRoles takes an arbitrary external list, so this is the primary point that keeps unknown roles out
    // of storage (see assignRole for the rationale and filterValidRoles / permissionsFromRoles)
    await updateContributorPartial(ctx, id, { roles: filterValidRoles(roles) }, true)
}

/**
 * Reports whether a Contributor property may be written through changeProperty (not primary key, not hidden, not protected)
 *
 * @param {string} property the candidate Contributor property name
 * @returns {boolean} true if the property is a writable, non-auth column
 */
function isChangeableProperty(property: string): boolean {
    // "active" needed listing separately until it joined CONTRIBUTOR.protected; the schema now carries it
    const reserved = new Set<string>([
        CONTRIBUTOR.primary_key,
        ...CONTRIBUTOR.repr_exclude,
        ...(CONTRIBUTOR.protected ?? [])
    ])
    return CONTRIBUTOR.columns.includes(property) && !reserved.has(property)
}

/**
 * Changes a non-authentication, non-authorization property of a user, such as bio or public email
 *
 * @param {ExecutionContext} ctx The Cloudflare Workers execution context
 * @param  {number} id The id of the user whose property is to be changed
 * @param {keyof Omit<Contributor, "id" | "identity_email" | "roles" | "active" | "admin">} property The property to be changed; must be a non-authentication, non-authorization property of the Contributor table
 * @param {string | number | null} value The new value for the property
 * @throws {Error} if property is not a writable (non-authentication, non-authorization) Contributor column
 */
async function changeProperty(
    ctx: ExecutionContext,
    id: number,
    property: keyof Omit<Contributor, "id" | "identity_email" | "roles" | "active" | "admin">,
    value: string | number | null
): Promise<void> {
    // updates a non-authentication, non-authorization property of a user
    // guard at runtime: the TS type forbids auth/authz keys, but a caller passing an unvalidated string
    // would otherwise be able to write columns such as roles or admin through this path
    if (!isChangeableProperty(property)) {
        throw new Error(`Property "${property}" cannot be changed through changeProperty`)
    }
    const update_data: Partial<Contributor> = {}
    update_data[property] = value as any
    await updateContributorPartial(ctx, id, update_data)
}

/**
 * Given an identity email, returns the corresponding contributor ID, or null if not found
 *
 * @param {string} email the identity email of the user whose ID is to be fetched
 * @returns the contributor ID corresponding to the identity email, or null if not found
 */
export async function emailToId(email: string): Promise<number | null> {
    const contrib_data = await getContributorPrimitiveByEmail(email)
    if (contrib_data === null) {
        return null
    }
    return contrib_data.contributor_id as number
}

/**
 * Given a contributor ID, returns the corresponding identity email, or null if not found
 *
 * @param {number} id the contributor ID of the user whose identity email is to be fetched
 * @returns the identity email corresponding to the contributor ID, or null if not found
 * @throws if the lookup fails, so a caller syncing Access never mistakes an outage for a missing record
 */
async function idToEmail(id: number): Promise<string | null> {
    const contrib_data = await getRecord(CONTRIBUTOR, id)
    if (contrib_data.results.length === 0) {
        return null
    }
    return (contrib_data.results[0] as Record<string, string | number | null>).identity_email as string
}

/**
 * Removes a user from Access, deactivates their contributor record and revokes its API tokens
 *
 * @param {ExecutionContext} ctx The Cloudflare Workers execution environment
 * @param {string} identity_email The email of the user to be removed (which is used to authenticate with Access)
 */
export async function removeUser(ctx: ExecutionContext, identity_email: string): Promise<void> {
    await remove_user(identity_email)
    // uncached and unguarded: a failed lookup must not skip deactivation and token revocation
    const record = await _getPrimitiveCacheless(CONTRIBUTOR, "identity_email", identity_email)
    if (record === null) {
        return
    }
    await deactivateUser(ctx, record.contributor_id as number)
}
