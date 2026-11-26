import { NextRequest, NextResponse } from "next/server";
import { getDocumentById, getSignFields, getSigningLinks, removeDocumentCascade, updateSignatoryCount } from "@/lib/db";
import type { SigningLink } from "@/lib/db";
import { deleteFile } from "@/lib/storage";
import { documentExpiresAt } from "@/lib/retention";

/** Admin-facing view of a link: never expose the password hash or storage keys. */
function publicLink(link: SigningLink) {
    return {
        id: link.id,
        document_id: link.document_id,
        signatory_name: link.signatory_name,
        signatory_email: link.signatory_email,
        signer_index: link.signer_index,
        status: link.status,
        signed_at: link.signed_at,
        created_at: link.created_at,
        expires_at: link.expires_at,
        is_expired: link.expires_at ? new Date(link.expires_at) < new Date() : false,
    };
}

// GET /api/documents/:id - Get document details
export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;

    const document = await getDocumentById(id);
    if (!document) {
        return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    const fields = await getSignFields(id);
    const links = (await getSigningLinks(id)).map(publicLink);

    return NextResponse.json({ ...document, fields, links, expires_at: documentExpiresAt(document.created_at) });
}

// PATCH /api/documents/:id - Update document (e.g., signatory_count)
export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;
    const body = await request.json().catch(() => null) as { signatory_count?: unknown } | null;
    if (!body) return NextResponse.json({ error: "Invalid request data." }, { status: 400 });
    const signatory_count = body.signatory_count;

    if (typeof signatory_count !== "number" || !Number.isInteger(signatory_count)) {
        return NextResponse.json({ error: "Number of signatories must be a whole number." }, { status: 400 });
    }
    if (signatory_count < 1) {
        return NextResponse.json({ error: "Number of signatories must be at least 1" }, { status: 400 });
    }
    if (signatory_count > 20) {
        return NextResponse.json({ error: "Number of signatories cannot exceed 20" }, { status: 400 });
    }

    const result = await updateSignatoryCount(id, signatory_count);
    if (result.status === "not_found") {
        return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }
    if (result.status === "document_signed") {
        return NextResponse.json({ error: "This document is already fully signed." }, { status: 409 });
    }
    if (result.status === "below_linked") {
        return NextResponse.json({ error: `Signatory #${result.minimum} already has a signing link, so you need at least ${result.minimum} signatories. Cancel that link first.` }, { status: 409 });
    }
    const updated = result.document;

    const fields = await getSignFields(id);
    const links = (await getSigningLinks(id)).map(publicLink);

    return NextResponse.json({ ...updated, fields, links, expires_at: documentExpiresAt(updated.created_at) });
}

// DELETE /api/documents/:id - Delete a document
export async function DELETE(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;

    const fileKeys = await removeDocumentCascade(id);
    if (!fileKeys) {
        return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    // Records are gone; a failed file delete only leaves an orphaned blob.
    await Promise.all(fileKeys.map(key => deleteFile(key).catch(error => console.error(`Unable to delete file ${key}`, error))));

    return NextResponse.json({ success: true });
}
