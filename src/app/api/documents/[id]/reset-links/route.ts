import { NextRequest, NextResponse } from "next/server";
import { getDocumentById, updateDocument, deleteSignFields, deleteSigningLinksByDocument } from "@/lib/db";

// POST /api/documents/:id/reset-links - Delete all links, fields, and reset document status
export async function POST(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;

    const document = await getDocumentById(id);
    if (!document) {
        return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    // Delete all signing links
    await deleteSigningLinksByDocument(id);

    // Delete all sign fields
    await deleteSignFields(id);

    // Reset document status and clear signed PDF
    await updateDocument(id, {
        status: "active",
        signed_pdf_path: null,
    });

    return NextResponse.json({ success: true });
}