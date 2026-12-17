/**
 * tests/file-replace-owner.test.ts
 *
 * Copyright (C) 2026 Michael Wong.
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { describe, it, expect } from "vitest"
import { withCtx } from "./helpers/context"
import { addFile, deleteFile, getFileMeta, replaceFile } from "../src/lib/api/files.ts"


describe("replacing a file", () => {
    it("keeps the original uploader", async () => {
        const key = "replace-owner-test.pdf"
        const bytes = new TextEncoder().encode("%PDF-1.4 original")
        await withCtx((ctx) => addFile(ctx, key, bytes, "application/pdf", "7", "original"))

        const replaced = await withCtx((ctx) =>
            replaceFile(ctx, key, new TextEncoder().encode("%PDF-1.4 replaced"), "application/pdf", "replaced")
        )

        expect(replaced.uploader).toBe("7")
        expect((await withCtx((ctx) => getFileMeta(ctx, key)))?.uploader).toBe("7")
        await withCtx((ctx) => deleteFile(ctx, key))
    })
})
