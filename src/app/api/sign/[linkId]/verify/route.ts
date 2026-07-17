import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import {
  createSigningSession,
  getDocumentById,
  getSignFields,
  getSigningLinkById,
  getSigningSession,
} from "@/lib/db";

const SESSION_COOKIE = "esign_sign_session";
const SESSION_SECONDS = 2 * 60 * 60;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

async function verifiedPayload(linkId: string) {
  const link = await getSigningLinkById(linkId);
  if (!link) return { error: "Signing link not found.", status: 404 } as const;
  const isExpired = link.expires_at ? new Date(link.expires_at) < new Date() : false;
  if (link.status !== "signed" && isExpired) return { error: "This signing link has expired.", status: 400 } as const;
  const document = await getDocumentById(link.document_id);
  if (!document) return { error: "The document for this signing link is no longer available.", status: 404 } as const;
  const fields = (await getSignFields(link.document_id)).filter((field) => field.signer_index === link.signer_index);
  const pdfPath = document.status === "signed" && document.signed_pdf_path
    ? document.signed_pdf_path
    : document.original_pdf_path;
  return {
    data: {
      verified: true,
      document: {
        id: document.id,
        title: document.title,
        status: document.status,
        signed_pdf_path: document.signed_pdf_path,
        pdf_url: `/api/uploads/${pdfPath}`,
      },
      signatory_name: link.signatory_name,
      signer_index: link.signer_index,
      status: link.status,
      signed_at: link.signed_at,
      fields,
    },
    link,
  } as const;
}

// Existing password-verification contract. The response fields remain compatible;
// a short-lived opaque session cookie and document.pdf_url are additive.
export async function POST(request: NextRequest, { params }: { params: Promise<{ linkId: string }> }) {
  try {
    const { linkId } = await params;
    const body = await request.json().catch(() => null) as { password?: unknown } | null;
    const password = typeof body?.password === "string" ? body.password : "";
    if (!password) return NextResponse.json({ error: "Password is required." }, { status: 400 });

    const result = await verifiedPayload(linkId);
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    if (!bcrypt.compareSync(password, result.link.password_hash)) {
      return NextResponse.json({ error: "The password is incorrect." }, { status: 401 });
    }

    const token = randomBytes(32).toString("base64url");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_SECONDS * 1000);
    await createSigningSession({
      token_hash: hashToken(token),
      link_id: linkId,
      created_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
    });

    const response = NextResponse.json(result.data);
    response.cookies.set({
      name: SESSION_COOKIE,
      value: token,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: SESSION_SECONDS,
      path: `/api/sign/${linkId}`,
    });
    return response;
  } catch (error) {
    console.error("Unable to verify signing link", error);
    return NextResponse.json({ error: "We couldn't verify access right now. Please try again." }, { status: 500 });
  }
}

// Additive cookie-based verification used by the signer document view.
export async function GET(request: NextRequest, { params }: { params: Promise<{ linkId: string }> }) {
  try {
    const { linkId } = await params;
    const token = request.cookies.get(SESSION_COOKIE)?.value;
    if (!token || !(await getSigningSession(linkId, hashToken(token)))) {
      return NextResponse.json({ error: "Enter the document password to continue." }, { status: 401 });
    }
    const result = await verifiedPayload(linkId);
    if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(result.data);
  } catch (error) {
    console.error("Unable to restore signing session", error);
    return NextResponse.json({ error: "We couldn't verify access right now. Please try again." }, { status: 500 });
  }
}
