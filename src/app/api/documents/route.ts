import { NextRequest, NextResponse } from "next/server";
import { getAllDocuments, createDocument, getSigningLinks, createAuditLog, getSignFields } from "@/lib/db";
import type { Document, AuditLog } from "@/lib/db";
import { generateId } from "@/lib/utils";
import { storeFile } from "@/lib/storage";

// GET /api/documents - List all documents
export async function GET() {
    const documents = await getAllDocuments();
    const results = [];
    for (const d of documents) {
        const links = await getSigningLinks(d.id);
        const fields = await getSignFields(d.id);
        results.push({
            ...d,
            link_count: links.length,
            signed_count: links.filter(l => l.status === 'signed').length,
            field_count: fields.length,
        });
    }
    return NextResponse.json(results);
}

// POST /api/documents - Upload a new PDF document
export async function POST(request: NextRequest) {
    const formData = await request.formData();
    const title = formData.get("title") as string;
    const file = formData.get("file") as File;

    if (!title || !file) {
        return NextResponse.json({ error: "Title and PDF file are required" }, { status: 400 });
    }

    if (!file.name.endsWith(".pdf")) {
        return NextResponse.json({ error: "Only PDF files are allowed" }, { status: 400 });
    }

    const id = generateId();
    const fileName = `${id}.pdf`;

    const bytes = await file.arrayBuffer();
    await storeFile(fileName, Buffer.from(bytes));

    const now = new Date().toISOString();
    const doc: Document = {
        id,
        title,
        original_pdf_path: fileName,
        signed_pdf_path: null,
        status: "draft",
        signatory_count: 0,
        created_at: now,
        updated_at: now,
    };
    console.log("Creating document:",doc);
    const createdDoc = await createDocument(doc);
    console.log("Document created:",createdDoc);

    // Audit log
    const auditLog: AuditLog = {
        id: generateId(),
        document_id: id,
        action: 'document_created',
        details: `Document "${title}" created.`,
        actor: 'admin',
        created_at: now,
    };
    await createAuditLog(auditLog);

    console.log("Document created:",doc); return NextResponse.json(doc, { status: 201 });
}