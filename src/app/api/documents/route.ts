import { NextRequest, NextResponse } from "next/server";
import { getAllDocuments, createDocument, getSigningLinks } from "@/lib/db";
import type { Document } from "@/lib/db";
import { generateId } from "@/lib/utils";
import { storeFile } from "@/lib/storage";

// GET /api/documents - List all documents
export async function GET() {
    const documents = await getAllDocuments();
    const results = [];
    for (const d of documents) {
        const links = await getSigningLinks(d.id);
        results.push({
            ...d,
            signed_count: links.filter(l => l.status === 'signed').length,
        });
    }
    return NextResponse.json(results);
}

// POST /api/documents - Upload a new PDF document
export async function POST(request: NextRequest) {
    const formData = await request.formData();
    const title = formData.get("title") as string;
    const file = formData.get("file") as File;
    const signerCount = formData.get("signer_count") as string;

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
        signer_count: parseInt(signerCount) || 1,
        created_at: now,
        updated_at: now,
    };
    await createDocument(doc);

    return NextResponse.json(doc, { status: 201 });
}
