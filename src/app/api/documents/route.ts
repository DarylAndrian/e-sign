import { NextRequest, NextResponse } from "next/server";
import { getAllDocuments, createDocument, getSigningLinks, createAuditLog, getSignFields, deleteDocument, deleteAuditLogs } from "@/lib/db";
import type { Document, AuditLog } from "@/lib/db";
import { generateId } from "@/lib/utils";
import { deleteFile, storeFile } from "@/lib/storage";
import { documentExpiresAt, purgeExpiredDocumentsIfDue } from "@/lib/retention";

// GET /api/documents - List all documents
export async function GET() {
    try {
        await purgeExpiredDocumentsIfDue();
        const documents = await getAllDocuments();
        const results = [];
        for (const d of documents) {
            const links = await getSigningLinks(d.id);
            const fields = await getSignFields(d.id);
            results.push({ ...d, expires_at: documentExpiresAt(d.created_at), link_count: links.length, signed_count: links.filter(l => l.status === 'signed').length, field_count: fields.length });
        }
        return NextResponse.json(results);
    } catch (error) {
        console.error("Unable to list documents", error);
        return NextResponse.json({ error: "We couldn't load documents right now." }, { status: 500 });
    }
}

// POST /api/documents - Upload a new PDF document
export async function POST(request: NextRequest) {
    let id: string | undefined;
    let fileName: string | undefined;
    let documentCreated = false;
    try {
        const formData = await request.formData();
        const title = formData.get("title");
        const file = formData.get("file");
        if (typeof title !== "string" || !title.trim() || !file || typeof file === "string") {
            return NextResponse.json({ error: "A document title and PDF file are required." }, { status: 400 });
        }
        if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
            return NextResponse.json({ error: "Only PDF files are allowed." }, { status: 400 });
        }
        const bytes = await file.arrayBuffer();
        if (bytes.byteLength < 5 || new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") {
            return NextResponse.json({ error: "The uploaded file is not a valid PDF." }, { status: 400 });
        }

        id = generateId();
        fileName = `${id}.pdf`;
        await storeFile(fileName, Buffer.from(bytes));
        const now = new Date().toISOString();
        const doc: Document = { id, title: title.trim(), original_pdf_path: fileName, signed_pdf_path: null, status: "draft", signatory_count: 0, created_at: now, updated_at: now };
        await createDocument(doc);
        documentCreated = true;
        const auditLog: AuditLog = { id: generateId(), document_id: id, action: "document_created", details: `Document "${doc.title}" created.`, actor: "admin", created_at: now };
        await createAuditLog(auditLog);
        return NextResponse.json({ ...doc, expires_at: documentExpiresAt(doc.created_at) }, { status: 201 });
    } catch (error) {
        console.error("Unable to create document", error);
        if (id && documentCreated) {
            await deleteAuditLogs(id).catch(() => undefined);
            await deleteDocument(id).catch(() => undefined);
        }
        if (fileName) await deleteFile(fileName).catch(() => undefined);
        return NextResponse.json({ error: "We couldn't upload that PDF. Please try again." }, { status: 500 });
    }
}
