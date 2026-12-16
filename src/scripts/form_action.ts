/**
 * scripts/form_action.ts
 *
 * Submit handling shared by the admin forms that send one account request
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

import { errorMessage } from "./common"
import { attachFormValidation, validateFormFields } from "./form_validate"
import { disableInput, enableInput, getTransactionElem } from "./interface"

interface FormAction {
    /** Sends the request and returns the success message; a thrown error is shown to the user */
    run: (data: FormData) => Promise<string>
    /** Runs before the request: return a string to stop and show it, or false to stop silently */
    precheck?: (data: FormData) => string | boolean
    /** Set to false for forms without inline field validation */
    validate?: boolean
    /** Leaves the form disabled after a success */
    once?: boolean
}

/**
 * Reads a text field from submitted form data
 *
 * @param {FormData} data the submitted form data
 * @param {string} name the field name
 * @returns {string} the value, or an empty string when the field is absent
 */
export function textField(data: FormData, name: string): string {
    return String(data.get(name) ?? "")
}

/**
 * Wires a form whose submit sends one request and reports the outcome in the transaction status element
 *
 * @param {HTMLFormElement} form the form to wire
 * @param {FormAction} action the request and its checks
 */
export function initFormAction(
    form: HTMLFormElement,
    { run, precheck, validate = true, once = false }: FormAction
): void {
    const message = getTransactionElem()
    if (validate) attachFormValidation(form)

    form.addEventListener("submit", async (evt: Event) => {
        evt.preventDefault()
        if (validate && !validateFormFields(form)) {
            message.textContent = "Please correct the highlighted fields and try again."
            return
        }
        // disabled controls are omitted from FormData, so read it before disabling the form
        const data = new FormData(form)
        const proceed = precheck?.(data) ?? true
        if (proceed !== true) {
            if (proceed !== false) message.textContent = proceed
            return
        }
        message.textContent = "Processing request..."
        disableInput(form)
        try {
            message.textContent = await run(data)
            if (!once) enableInput(form)
        } catch (error) {
            message.textContent = `Error: ${errorMessage(error)}`
            console.error(error)
            enableInput(form)
        }
    })
}
