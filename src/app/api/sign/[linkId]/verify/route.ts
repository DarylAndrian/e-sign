import { NextRequest, NextResponse } from "next/server";
import { getSigningLinkById, getDocumentById, getSignFields } from "@/lib/db";
import bcrypt from "bcryptjs";

// POST /api/sign/:linkId/verify - Verify password for a signing link
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ linkId: string }> }
) {
    try {
        const { linkId } = await params;
        const body = await request.json().catch(() => null) as { password?: unknown } | null;
        const password = typeof body?.password === "string" ? body.password : "";
        if (!password) return NextResponse.json({ error: "Password is required." }, { status: 400 });

        const link = await getSigningLinkById(linkId);
        if (!link) return NextResponse.json({ error: "Signing link not found." }, { status: 404 });
        const isExpired = link.expires_at ? new Date(link.expires_at) < new Date() : false;
        if (link.status !== "signed" && isExpired) return NextResponse.json({ error: "This signing link has expired." }, { status: 400 });
        if (!bcrypt.compareSync(password, link.password_hash)) return NextResponse.json({ error: "The password is incorrect." }, { status: 401 });

        const document = await getDocumentById(link.document_id);
        if (!document) return NextResponse.json({ error: "The document for this signing link is no longer available." }, { status: 404 });
        const fields = (await getSignFields(link.document_id)).filter((field) => field.signer_index === link.signer_index);
        return NextResponse.json({ verified: true, document: { id: document.id, title: document.title, status: document.status, signed_pdf_path: document.signed_pdf_path }, signatory_name: link.signatory_name, signer_index: link.signer_index, status: link.status, signed_at: link.signed_at, fields });
    } catch (error) {
        console.error("Unable to verify signing link", error);
        return NextResponse.json({ error: "We couldn't verify access right now. Please try again." }, { status: 500 });
    }
}
