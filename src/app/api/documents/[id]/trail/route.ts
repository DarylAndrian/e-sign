import { NextRequest, NextResponse } from "next/server";
import { getDocumentById, getSigningLinks } from "@/lib/db";

interface TrailEntry {
    timestamp: string;
    action: string;
    detail: string;
}

// GET /api/documents/:id/trail - Get activity trail for a document
export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;

    const document = await getDocumentById(id);
    if (!document) {
        return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    const links = await getSigningLinks(id);
    const entries: TrailEntry[] = [];

    // Document created
    entries.push({
        timestamp: document.created_at,
        action: "Document Created",
        detail: `Document "${document.title}" was uploaded`,
    });

    // Link events
    for (const link of links) {
        entries.push({
            timestamp: link.created_at,
            action: "Signing Link Created",
            detail: `Link created for ${link.signer_name} (Signatory ${link.signer_index + 1})`,
        });

        if (link.status === "signed" && link.signed_at) {
            entries.push({
                timestamp: link.signed_at,
                action: "Document Signed",
                detail: `${link.signer_name} (Signatory ${link.signer_index + 1}) signed the document`,
            });
        }
    }

    // Sort by timestamp ascending
    entries.sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    return NextResponse.json(entries);
}