import { NextRequest, NextResponse } from "next/server";
import { getSigningLinkById, getDocumentById, getSignFields } from "@/lib/db";
import bcrypt from "bcryptjs";

// POST /api/sign/:linkId/verify - Verify password for a signing link
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ linkId: string }> }
) {
    const { linkId } = await params;
    const body = await request.json();
    const { password } = body as { password: string };

    if (!password) {
        return NextResponse.json({ error: "Password is required" }, { status: 400 });
    }

    const link = await getSigningLinkById(linkId);
    if (!link) {
        return NextResponse.json({ error: "Signing link not found" }, { status: 404 });
    }

    // Check expiry (but allow already-signed links to be re-verified for viewing)
    const isExpired = link.expires_at ? new Date(link.expires_at) < new Date() : false;

    if (link.status !== "signed" && isExpired) {
        return NextResponse.json({ error: "Signing link has expired" }, { status: 400 });
    }

    const isValid = bcrypt.compareSync(password, link.password_hash);
    if (!isValid) {
        return NextResponse.json({ error: "Invalid password" }, { status: 401 });
    }

    // Get document info
    const document = await getDocumentById(link.document_id);

    // Get sign fields for this document, filtered to this signer's fields only
    const allFields = await getSignFields(link.document_id);
    const fields = allFields.filter((f: { signer_index: number }) => f.signer_index === link.signer_index);

    return NextResponse.json({
        verified: true,
        document: document ? { id: document.id, title: document.title, status: document.status, signed_pdf_path: document.signed_pdf_path } : null,
        signatory_name: link.signatory_name,
        signer_index: link.signer_index,
        status: link.status,
        signed_at: link.signed_at,
        fields,
    });
}