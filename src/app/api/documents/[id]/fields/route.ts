import { NextRequest, NextResponse } from "next/server";
import { getDocumentById, getSignFields, createSignField, deleteSignFields, updateDocument, createAuditLog } from "@/lib/db";
import type { SignField, AuditLog } from "@/lib/db";
import { generateId } from "@/lib/utils";

// GET /api/documents/:id/fields - Get sign fields for a document
export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;
    const fields = await getSignFields(id);
    return NextResponse.json(fields);
}

// POST /api/documents/:id/fields - Save/update sign fields for a document
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;
    const body = await request.json();
    const { fields } = body as {
        fields: {
            page_number: number;
            x: number;
            y: number;
            width: number;
            height: number;
            signer_index: number;
        }[];
    };

    if (!fields || !Array.isArray(fields)) {
        return NextResponse.json({ error: "fields array is required" }, { status: 400 });
    }

    const document = await getDocumentById(id);
    if (!document) {
        return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    // Delete existing fields for this document
    await deleteSignFields(id);

    // Insert new fields
    const now = new Date().toISOString();
    for (const field of fields) {
        const newField: SignField = {
            id: generateId(),
            document_id: id,
            page_number: field.page_number,
            x: field.x,
            y: field.y,
            width: field.width,
            height: field.height,
            signer_index: field.signer_index,
            created_at: now,
            is_locked: false,
        };
        await createSignField(newField);
    }

    // Update document status to active if it was draft
    if (document.status === 'draft') {
        await updateDocument(id, { status: 'active' });
    }

    // Audit log
    const auditLog: AuditLog = {
        id: generateId(),
        document_id: id,
        action: 'fields_saved',
        details: `${fields.length} sign field(s) saved.`,
        actor: 'admin',
        created_at: now,
    };
    await createAuditLog(auditLog);

    const updatedFields = await getSignFields(id);
    return NextResponse.json(updatedFields);
}