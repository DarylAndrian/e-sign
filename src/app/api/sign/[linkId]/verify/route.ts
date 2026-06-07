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

    if (link.status === "signed") {
        return NextResponse.json({ error: "Document already signed by this signer" }, { status: 400 });
    }

    // Check expiry
    if (link.expires_at && new Date(link.expires_at) < new Date()) {
        return NextResponse.json({ error: "Signing link has expired" }, { status: 400 });
    }

    const isValid = bcrypt.compareSync(password, link.password_hash);
    if (!isValid) {
        return NextResponse.json({ error: "Invalid password" }, { status: 401 });
    }

    // Get document info
    const document = await getDocumentById(link.document_id);

    // Get sign fields for this signer only
    const allFields = await getSignFields(link.document_id);
    const fields = allFields.filter(f => f.signer_index === link.signer_index);

    return NextResponse.json({
        verified: true,
        document: document ? { id: document.id, title: document.title, status: document.status } : null,
        signer_name: link.signer_name,
        signer_index: link.signer_index,
        fields,
    });
}