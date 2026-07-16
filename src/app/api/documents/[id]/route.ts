import { NextRequest, NextResponse } from "next/server";
import { getDocumentById, getSignFields, getSigningLinks, deleteDocument, deleteSignFields, deleteAuditLogs, createAuditLog, updateDocument } from "@/lib/db";
import type { AuditLog, Document } from "@/lib/db";
import { generateId } from "@/lib/utils";
import { deleteFile } from "@/lib/storage";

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
    const links = await getSigningLinks(id).then(ls => ls.map(l => ({
        ...l,
        is_expired: l.expires_at ? new Date(l.expires_at) < new Date() : false,
    })));

    return NextResponse.json({ ...document, fields, links });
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

    const document = await getDocumentById(id);
    if (!document) {
        return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    const updates: Partial<Document> = {};
    if (signatory_count !== undefined) {
        if (typeof signatory_count !== "number" || !Number.isInteger(signatory_count)) {
            return NextResponse.json({ error: "Number of signatories must be a whole number." }, { status: 400 });
        }
        if (signatory_count < 1) {
            return NextResponse.json({ error: "Number of signatories must be at least 1" }, { status: 400 });
        }
        if (signatory_count > 20) {
            return NextResponse.json({ error: "Number of signatories cannot exceed 20" }, { status: 400 });
        }
        updates.signatory_count = signatory_count;
    }

    const updated = await updateDocument(id, updates);
    if (!updated) {
        return NextResponse.json({ error: "Failed to update document" }, { status: 500 });
    }

    const fields = await getSignFields(id);
    const links = await getSigningLinks(id);

    return NextResponse.json({ ...updated, fields, links });
}

// DELETE /api/documents/:id - Delete a document
export async function DELETE(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;

    const document = await getDocumentById(id);
    if (!document) {
        return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    // Delete files
    await deleteFile(document.original_pdf_path);

    if (document.signed_pdf_path) {
        await deleteFile(document.signed_pdf_path);
    }

    // Delete signatures
    const links = await getSigningLinks(id);
    for (const link of links) {
        if (link.signature_image_path) {
            await deleteFile(link.signature_image_path);
        }
    }

    // Audit log before deletion
    const auditLog: AuditLog = {
        id: generateId(),
        document_id: id,
        action: 'document_deleted',
        details: `Document "${document.title}" deleted.`,
        actor: 'admin',
        created_at: new Date().toISOString(),
    };
    await createAuditLog(auditLog);

    await deleteAuditLogs(id);
    await deleteSignFields(id);
    await deleteDocument(id);

    return NextResponse.json({ success: true });
}
