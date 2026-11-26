// @vitest-environment node

import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type Db = typeof import("@/lib/db");
let db: Db;
let dir: string;
const originalCwd = process.cwd();

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "esign-locks-"));
  process.chdir(dir);
  vi.resetModules();
  db = await import("@/lib/db");
});

afterAll(() => {
  process.chdir(originalCwd);
  fs.rmSync(dir, { recursive: true, force: true });
});

const now = new Date().toISOString();
const field = (signer_index: number, x = 10) => ({ page_number: 1, x, y: 10, width: 20, height: 5, signer_index });

beforeEach(async () => {
  fs.rmSync(path.join(dir, "data"), { recursive: true, force: true });
  await db.createDocument({ id: "doc", title: "T", original_pdf_path: "doc.pdf", signed_pdf_path: null, status: "draft", signatory_count: 2, created_at: now, updated_at: now });
  await db.replaceSignFields("doc", [field(1), field(2)]);
});

async function addLink(signer_index: number, status: "pending" | "signed", expires_at: string | null = null) {
  await db.createSigningLink({ id: `link-${signer_index}`, document_id: "doc", password_hash: "x", signatory_name: "S", signatory_email: null, signer_index, status, signature_image_path: null, signed_at: null, created_at: now, expires_at });
}

describe("signature field locks", () => {
  it("lets unlocked signers' fields change and keeps locked ones intact", async () => {
    await addLink(1, "pending");
    const before = (await db.getSignFields("doc")).find(f => f.signer_index === 1)!;
    const result = await db.replaceSignFields("doc", [field(1), field(2, 50)]);
    expect(result.status).toBe("saved");
    const after = await db.getSignFields("doc");
    expect(after.find(f => f.signer_index === 1)).toMatchObject({ id: before.id, is_locked: true });
    expect(after.find(f => f.signer_index === 2)?.x).toBe(50);
  });

  it.each([
    ["moved", [field(1, 40), field(2)]],
    ["removed", [field(2)]],
    ["added", [field(1), field(1, 60), field(2)]],
  ])("rejects a locked signer's field being %s", async (_label, fields) => {
    await addLink(1, "signed");
    expect(await db.replaceSignFields("doc", fields)).toEqual({ status: "locked", signer_index: 1 });
    expect((await db.getSignFields("doc")).find(f => f.signer_index === 1)?.x).toBe(10);
  });

  it("unlocks a signer once their link is cancelled", async () => {
    await addLink(1, "pending", new Date(Date.now() - 1000).toISOString());
    expect((await db.replaceSignFields("doc", [field(1, 40), field(2)])).status).toBe("saved");
  });

  it("allows only one active or signed link per signer slot", async () => {
    const link = (id: string, signer_index: number) => ({ id, document_id: "doc", password_hash: "x", signatory_name: "S", signatory_email: null, signer_index, status: "pending" as const, signature_image_path: null, signed_at: null, created_at: now, expires_at: null });
    expect(await db.createSigningLinkForFreeSlot(link("a", 1))).toBe("created");
    expect(await db.createSigningLinkForFreeSlot(link("b", 1))).toBe("slot_taken");
    expect(await db.createSigningLinkForFreeSlot(link("c", 3))).toBe("invalid_signer");
    expect((await db.getSignFields("doc")).find(f => f.signer_index === 1)?.is_locked).toBe(true);
  });

  it("won't lower the signatory count below a linked slot", async () => {
    await addLink(2, "signed");
    expect(await db.updateSignatoryCount("doc", 1)).toEqual({ status: "below_linked", minimum: 2 });
    expect((await db.updateSignatoryCount("doc", 3)).status).toBe("updated");
  });

  it("refuses single-field deletes for locked signers", async () => {
    await addLink(1, "pending");
    const [f1, f2] = ["1", "2"].map(n => db.getSignFields("doc").then(fs => fs.find(f => f.signer_index === Number(n))!));
    expect(await db.deleteUnlockedSignField("doc", (await f1).id)).toBe("locked");
    expect(await db.deleteUnlockedSignField("other-doc", (await f2).id)).toBe("not_found");
    expect(await db.deleteUnlockedSignField("doc", (await f2).id)).toBe("deleted");
  });
});
