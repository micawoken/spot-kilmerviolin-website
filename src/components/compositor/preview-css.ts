/**
 * components/compositor/preview-css.ts
 *
 * The stylesheet both compositor editors inject into their previews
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

import { stripCssComments } from "../../lib/compositor/css"
import { columnsStackBreakpointCss, tokensToCss, type TokenCatalog } from "../../lib/compositor/tokens"
import rawCompositorCss from "../../lib/compositor/compositor.css?raw"
// Imported separately: an `@import` inside compositor.css would not survive `?raw`
import rawSearchFormCss from "../../styles/search-form.css?raw"

const compositorCss = stripCssComments(rawCompositorCss)
const searchFormCss = stripCssComments(rawSearchFormCss)

// Stands in for public-chrome.css's page inset, which the canvas lacks
const containedSectionCss = `.cmp-section--contained:not(.cmp-section *, .cmp-columns *, .cmp-row *, .cmp-media-text *) {
    margin-inline: var(--dtk-chrome-horizontal-space-content-inset, var(--dtk-space-md, 1.5rem));
}`

/** The theme's tokens plus the stylesheets real design pages use, as one injectable string. */
export function editorPreviewCss(catalog: TokenCatalog): string {
    return `${tokensToCss(catalog)}\n${compositorCss}\n${containedSectionCss}\n${searchFormCss}\n${columnsStackBreakpointCss(catalog)}`
}
