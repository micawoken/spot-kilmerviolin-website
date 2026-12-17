/**
 * scripts/entity_pages.ts
 *
 * Wiring shared by the admin delete, edit and info pages of each entity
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

import type { interface_data } from "./types"
import { APIOpCode } from "./connector"
import { emitError, genHandler, getForm, getTransactionElem, prefillForm, retrieveObjectFromIDEntry } from "./interface"
import { attachKeywordSearchInline } from "./keyword_search"

const ENTITIES = {
    composer: { label: "composer", database: "composers" },
    contributor_partial: { label: "contributor", database: "contributors" },
    composition: { label: "composition", database: "compositions" }
} as const satisfies Partial<Record<keyof typeof interface_data, { label: string; database: SearchDatabase }>>

type EntityNoun = keyof typeof ENTITIES

/**
 * Wires the ID entry form's keyword lookup, scoped to one entity
 *
 * @param {EntityNoun} noun the entity to search
 * @param {() => void} onFilled runs after a selected hit fills the ID field
 */
function attachIdLookup(noun: EntityNoun, onFilled?: () => void): void {
    attachKeywordSearchInline(
        "form-id-entry-search-input",
        "form-id-entry-search-button",
        "form-id-entry-search-results",
        () => ENTITIES[noun].database,
        (result) => {
            const id_input = document.getElementById("form-id-entry-id")
            if (id_input instanceof HTMLInputElement) id_input.value = String(result.id)
            onFilled?.()
        }
    )
}

/**
 * Wires an entity delete page: a lookup hit only fills the ID, and submitting asks for confirmation
 *
 * @param {EntityNoun} noun the entity to delete
 */
export function initEntityDelete(noun: EntityNoun): void {
    const form = getForm(noun, APIOpCode.DELETE)
    attachIdLookup(noun)
    const handler = genHandler(form, getTransactionElem(), APIOpCode.DELETE, noun)
    form.addEventListener("submit", (evt: Event) => {
        evt.preventDefault()
        if (!confirm(`Are you sure you want to permanently delete this ${ENTITIES[noun].label}?`)) {
            return
        }
        handler(evt)
    })
}

/**
 * Wires an entity info page: a submitted ID or a lookup hit loads the record on the page
 *
 * @param {EntityNoun} noun the entity to view
 */
export function initEntityInfo(noun: EntityNoun): void {
    const form = getForm(noun, APIOpCode.READ)
    form.addEventListener("submit", genHandler(form, getTransactionElem(), APIOpCode.READ, noun))
    attachIdLookup(noun, () => form.requestSubmit())
}

/** Per-entity steps around the edit form's prefill */
interface EntityEditHooks {
    /** Runs before the prefill; throw to refuse the record */
    assertEditable?: (record: Record<string, any>, edit_form: HTMLFormElement) => void
    /** Runs after the prefill, while the edit form is still hidden */
    onPrefilled?: (record: Record<string, any>, edit_form: HTMLFormElement) => void
}

/**
 * Wires an entity edit page: a submitted ID or a lookup hit prefills the edit form, which submits a PATCH
 *
 * @param {EntityNoun} noun the entity to edit
 * @param {EntityEditHooks} hooks entity-specific steps around the prefill
 * @returns {HTMLFormElement} the edit form
 */
export function initEntityEdit(noun: EntityNoun, hooks: EntityEditHooks = {}): HTMLFormElement {
    const edit_form = getForm(noun, APIOpCode.UPDATE_PARTIAL)
    edit_form.addEventListener("submit", genHandler(edit_form, getTransactionElem(), APIOpCode.UPDATE_PARTIAL, noun))
    const id_entry_form = getForm(noun, APIOpCode.READ)
    id_entry_form.addEventListener("submit", async (evt: Event) => {
        evt.preventDefault()
        try {
            const record = await retrieveObjectFromIDEntry(id_entry_form, noun)
            if (!record) {
                throw new Error("No record retrieved for the entered ID, cannot prefill edit form")
            }
            hooks.assertEditable?.(record, edit_form)
            prefillForm(noun, record)
            hooks.onPrefilled?.(record, edit_form)
            edit_form.classList.remove("hidden")
            // hiding the id-entry container also hides its embedded keyword-search helper
            document.getElementById("generic-form-id-entry-container")?.classList.add("hidden")
        } catch (error) {
            console.error(error)
            emitError(error instanceof Error ? error : new Error(String(error)), "transaction-status")
        }
    })
    attachIdLookup(noun, () => id_entry_form.requestSubmit())
    return edit_form
}
