// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  completeDocumentSigning: vi.fn(),
  getDocumentById: vi.fn(),
  getFile: vi.fn(),
  getSignFields: vi.fn(),
  getSigningLinkById: vi.fn(),
  getSigningLinks: vi.fn(),
  getSigningSession: vi.fn(),
  recordSigningSubmission: vi.fn(),
  rollbackSigningSubmission: vi.fn(),
}));

const storage = vi.hoisted(() => ({
  deleteFile: vi.fn(),
  getFile: vi.fn(),
  storeFile: vi.fn(),
}));

const pdf = vi.hoisted(() => ({
  overlaySignatureOnPdf: vi.fn(),
}));

vi.mock("@/lib/db", () => db);
vi.mock("@/lib/storage", () => storage);
vi.mock("@/lib/pdf", () => pdf);

import { POST } from "@/app/api/sign/[linkId]/submit/route";

const PNG_HEADER = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function signaturePng() {
  return new File([PNG_HEADER, Buffer.from("signature-bytes")], "sig.png", { type: "image/png" });
}

beforeEach(() => {
  vi.clearAllMocks();
  storage.storeFile.mockResolvedValue(undefined);
  storage.getFile.mockResolvedValue(Buffer.from("pdf"));
  storage.deleteFile.mockResolvedValue(undefined);
  pdf.overlaySignatureOnPdf.mockResolvedValue(new Uint8Array());
  db.recordSigningSubmission.mockImplementation(async (_id, signatureImagePath) => ({
    status: "recorded",
    link: {
      id: "link-a",
      document_id: "doc-a",
      signer_index: 1,
      signatory_name: "Jordan Lee",
      signature_image_path: signatureImagePath,
      status: "signed",
      signed_at: new Date().toISOString(),
    },
  }));
  db.rollbackSigningSubmission.mockResolvedValue(true);
  db.completeDocumentSigning.mockResolvedValue("completed");
  db.getSigningSession.mockResolvedValue({ link_id: "link-a" });
});

function submitRequest(linkId: string, withSession = true) {
  const form = new FormData();
  form.append("signature", signaturePng());
  return new Request(`http://localhost/api/sign/${linkId}/submit`, {
    method: "POST",
    headers: withSession ? { cookie: "esign_sign_session=opaque-session-token" } : {},
    body: form,
  });
}

describe("POST signature submission - access", () => {
  it("rejects a submission without a password-verified session", async () => {
    db.getSigningSession.mockResolvedValue(undefined);
    const { NextRequest } = await import("next/server");
    const response = await POST(new NextRequest(submitRequest("link-a", false)), { params: Promise.resolve({ linkId: "link-a" }) });
    expect(response.status).toBe(401);
    expect(db.recordSigningSubmission).not.toHaveBeenCalled();
    expect(storage.storeFile).not.toHaveBeenCalled();
  });
});

describe("POST signature submission - completion threshold", () => {
  it("completes a single-signer document even when signatory_count is 0", async () => {
    // The regression: documents created without an explicitly saved
    // signatory count have signatory_count === 0, while the UI shows "1/1
    // signed". Before the fix the completion check required index 1 to be
    // present in a 1..N loop guarded by `signatoryCount < 1 => null`, so the
    // document stayed "in progress" forever.
    db.getSigningLinkById.mockResolvedValue({
      id: "link-a",
      document_id: "doc-a",
      signer_index: 1,
      signatory_name: "Jordan Lee",
      status: "pending",
      signed_at: null,
      expires_at: null,
    });
    db.getDocumentById.mockResolvedValue({
      id: "doc-a",
      title: "Agreement",
      original_pdf_path: "doc-a.pdf",
      signed_pdf_path: null,
      status: "active",
      signatory_count: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    db.getSigningLinks.mockResolvedValue([
      {
        id: "link-a",
        document_id: "doc-a",
        signer_index: 1,
        signatory_name: "Jordan Lee",
        status: "signed",
        signature_image_path: "stored.png",
        signed_at: new Date().toISOString(),
      },
    ]);
    db.getSignFields.mockResolvedValue([
      { id: "field-a", signer_index: 1, page_number: 1, x: 10, y: 20, width: 30, height: 10 },
    ]);

    const { NextRequest } = await import("next/server");
    const request = new NextRequest(submitRequest("link-a"));

    const response = await POST(request, { params: Promise.resolve({ linkId: "link-a" }) });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ success: true, allSigned: true });
    expect(db.completeDocumentSigning).toHaveBeenCalledTimes(1);
  });

  it("does not complete a multi-signer document until every signer has signed", async () => {
    db.getSigningLinkById.mockResolvedValue({
      id: "link-1",
      document_id: "doc-b",
      signer_index: 1,
      signatory_name: "Jordan Lee",
      status: "pending",
      signed_at: null,
      expires_at: null,
    });
    db.getDocumentById.mockResolvedValue({
      id: "doc-b",
      title: "Agreement",
      original_pdf_path: "doc-b.pdf",
      signed_pdf_path: null,
      status: "active",
      signatory_count: 2,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    // Only signer 1 has signed so far.
    db.getSigningLinks.mockResolvedValue([
      {
        id: "link-1",
        document_id: "doc-b",
        signer_index: 1,
        signatory_name: "Jordan Lee",
        status: "signed",
        signature_image_path: "stored.png",
        signed_at: new Date().toISOString(),
      },
    ]);
    db.getSignFields.mockResolvedValue([]);

    const { NextRequest } = await import("next/server");
    const request = new NextRequest(submitRequest("link-1"));

    const response = await POST(request, { params: Promise.resolve({ linkId: "link-1" }) });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ success: true, allSigned: false });
    expect(db.completeDocumentSigning).not.toHaveBeenCalled();
  });
});
