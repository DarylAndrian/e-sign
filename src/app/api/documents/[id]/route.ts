import { NextRequest, NextResponse } from "next/server";
import { getDocumentById, getSignFields, getSigningLinks, deleteDocument, deleteSignFields, updateDocument } from "@/lib/db";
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
    const links = await getSigningLinks(id);

    return NextResponse.json({ ...document, fields, links });
}

// PATCH /api/documents/:id - Update document settings
export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;
    const body = await request.json();

    const document = await getDocumentById(id);
    if (!document) {
        return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    const updates: Record<string, unknown> = {};
    if (typeof body.signer_count === "number") {
        updates.signer_count = body.signer_count;
    }
    if (typeof body.title === "string") {
        updates.title = body.title;
    }

    const updated = await updateDocument(id, updates);
    return NextResponse.json(updated);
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

    await deleteSignFields(id);
    await deleteDocument(id);

    return NextResponse.json({ success: true });
}