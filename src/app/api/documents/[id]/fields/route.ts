import { NextRequest, NextResponse } from "next/server";
import { getSignFields, replaceSignFields, createAuditLog } from "@/lib/db";
import type { AuditLog } from "@/lib/db";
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
    const body = await request.json().catch(() => null) as {
        fields?: {
            page_number: number;
            x: number;
            y: number;
            width: number;
            height: number;
            signer_index: number;
        }[];
    } | null;
    const fields = body?.fields;

    if (!fields || !Array.isArray(fields)) {
        return NextResponse.json({ error: "fields array is required" }, { status: 400 });
    }

    if (fields.some((field) => !Number.isInteger(field.page_number) || field.page_number < 1 || !Number.isInteger(field.signer_index) || field.signer_index < 1 || ![field.x, field.y, field.width, field.height].every(Number.isFinite) || field.x < 0 || field.y < 0 || field.width <= 0 || field.height <= 0 || field.x + field.width > 100 || field.y + field.height > 100)) {
        return NextResponse.json({ error: "One or more signature fields are invalid." }, { status: 400 });
    }

    const result = await replaceSignFields(id, fields.map(({ page_number, x, y, width, height, signer_index }) => ({ page_number, x, y, width, height, signer_index })));
    if (result.status === "not_found") {
        return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }
    if (result.status === "document_signed") {
        return NextResponse.json({ error: "This document is fully signed, so its fields can no longer change." }, { status: 409 });
    }
    if (result.status === "locked") {
        return NextResponse.json({ error: `Signatory #${result.signer_index} already has a signing link, so their fields are locked. Cancel the link first to change them.` }, { status: 409 });
    }

    const auditLog: AuditLog = {
        id: generateId(),
        document_id: id,
        action: 'fields_saved',
        details: `${fields.length} sign field(s) saved.`,
        actor: 'admin',
        created_at: new Date().toISOString(),
    };
    await createAuditLog(auditLog);

    return NextResponse.json(result.fields);
}
