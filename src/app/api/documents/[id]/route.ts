import { NextRequest, NextResponse } from "next/server";
import { getDocumentById, getSignFields, getSigningLinks, deleteDocument, deleteSignFields } from "@/lib/db";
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