// @vitest-environment node

import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  createSigningSession: vi.fn(),
  getDocumentById: vi.fn(),
  getSignFields: vi.fn(),
  getSigningLinkById: vi.fn(),
  getSigningSession: vi.fn(),
  removeDocumentsCreatedBefore: vi.fn(),
}));

vi.mock("@/lib/db", () => db);
const bcrypt = vi.hoisted(() => ({ compare: vi.fn(async () => true) }));
vi.mock("bcryptjs", () => ({ default: bcrypt }));

import { GET, POST } from "@/app/api/sign/[linkId]/verify/route";

const link = {
  id: "link-a",
  document_id: "doc-a",
  signer_index: 2,
  signatory_name: "Jordan Lee",
  password_hash: "stored-password-hash",
  status: "pending",
  signed_at: null,
  expires_at: new Date(Date.now() + 60_000).toISOString(),
};

const document = {
  id: "doc-a",
  title: "Employment agreement",
  status: "active",
  original_pdf_path: "doc-a.pdf",
  signed_pdf_path: null,
  created_at: new Date().toISOString(),
};

beforeEach(() => {
  vi.clearAllMocks();
  db.getSigningLinkById.mockResolvedValue(link);
  db.getDocumentById.mockResolvedValue(document);
  db.getSignFields.mockResolvedValue([
    { id: "field-a", signer_index: 2, page_number: 1, x: 10, y: 20, width: 30, height: 10 },
    { id: "field-b", signer_index: 1, page_number: 1, x: 10, y: 40, width: 30, height: 10 },
  ]);
  db.createSigningSession.mockResolvedValue(undefined);
  db.getSigningSession.mockResolvedValue(undefined);
  db.removeDocumentsCreatedBefore.mockResolvedValue({ documentIds: [], fileKeys: [] });
});

describe("POST signing verification", () => {
  it("preserves legacy fields and adds an opaque two-hour session", async () => {
    const request = new NextRequest("http://localhost/api/sign/link-a/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: "legacy-password" }),
    });

    const response = await POST(request, { params: Promise.resolve({ linkId: "link-a" }) });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      verified: true,
      signatory_name: "Jordan Lee",
      signer_index: 2,
      status: "pending",
      document: {
        id: "doc-a",
        title: "Employment agreement",
        status: "active",
        signed_pdf_path: null,
        pdf_url: "/api/sign/link-a/document",
      },
    });
    expect(body.fields).toHaveLength(1);

    const stored = db.createSigningSession.mock.calls[0][0];
    expect(stored.link_id).toBe("link-a");
    expect(stored.token_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(new Date(stored.expires_at).getTime() - new Date(stored.created_at).getTime()).toBe(2 * 60 * 60 * 1000);

    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("esign_sign_session=");
    expect(cookie.toLowerCase()).toContain("httponly");
    expect(cookie.toLowerCase()).toContain("samesite=lax");
    expect(cookie).not.toContain("legacy-password");
  });
});

describe("POST signing verification - throttling", () => {
  it("blocks a caller after repeated wrong passwords", async () => {
    bcrypt.compare.mockResolvedValue(false);
    const attempt = () => POST(new NextRequest("http://localhost/api/sign/link-t/verify", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" },
      body: JSON.stringify({ password: "guess" }),
    }), { params: Promise.resolve({ linkId: "link-t" }) });

    for (let i = 0; i < 10; i += 1) expect((await attempt()).status).toBe(401);
    expect((await attempt()).status).toBe(429);
    bcrypt.compare.mockResolvedValue(true);
  });
});

describe("GET signing verification", () => {
  it("rejects a missing session cookie", async () => {
    const response = await GET(new NextRequest("http://localhost/api/sign/link-a/verify"), { params: Promise.resolve({ linkId: "link-a" }) });
    expect(response.status).toBe(401);
  });

  it("restores the existing verification payload for a valid cookie", async () => {
    db.getSigningSession.mockResolvedValue({ link_id: "link-a" });
    const request = new NextRequest("http://localhost/api/sign/link-a/verify", {
      headers: { cookie: "esign_sign_session=opaque-session-token" },
    });

    const response = await GET(request, { params: Promise.resolve({ linkId: "link-a" }) });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ verified: true, document: { pdf_url: "/api/sign/link-a/document" } });
  });

  it("refuses access once the document is past its retention period", async () => {
    db.getSigningSession.mockResolvedValue({ link_id: "link-a" });
    db.getDocumentById.mockResolvedValue({ ...document, created_at: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString() });
    const request = new NextRequest("http://localhost/api/sign/link-a/verify", {
      headers: { cookie: "esign_sign_session=opaque-session-token" },
    });

    const response = await GET(request, { params: Promise.resolve({ linkId: "link-a" }) });
    expect(response.status).toBe(410);
  });

  it.each(["expired", "cross-link"])("rejects an %s session", async () => {
    db.getSigningSession.mockResolvedValue(undefined);
    const request = new NextRequest("http://localhost/api/sign/link-a/verify", {
      headers: { cookie: "esign_sign_session=invalid-session-token" },
    });

    const response = await GET(request, { params: Promise.resolve({ linkId: "link-a" }) });
    expect(response.status).toBe(401);
  });
});
