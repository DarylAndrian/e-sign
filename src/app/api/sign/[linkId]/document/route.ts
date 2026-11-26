import { NextRequest, NextResponse } from "next/server";
import { getDocumentById, getSigningLinkById } from "@/lib/db";
import { isDocumentExpired } from "@/lib/retention";
import { hasSigningSession } from "@/lib/signing-session";
import { getFile } from "@/lib/storage";

// GET /api/sign/:linkId/document - The PDF for a password-verified signatory.
// Serves the final signed PDF once everyone has signed, otherwise the original.
export async function GET(request: NextRequest, { params }: { params: Promise<{ linkId: string }> }) {
  try {
    const { linkId } = await params;
    if (!(await hasSigningSession(request, linkId))) {
      return NextResponse.json({ error: "Enter the document password to continue." }, { status: 401 });
    }
    const link = await getSigningLinkById(linkId);
    const document = link ? await getDocumentById(link.document_id) : undefined;
    if (!link || !document || isDocumentExpired(document.created_at)) {
      return NextResponse.json({ error: "This document is no longer available." }, { status: 404 });
    }

    const key = document.status === "signed" && document.signed_pdf_path ? document.signed_pdf_path : document.original_pdf_path;
    const file = await getFile(key);
    if (!file) return NextResponse.json({ error: "This document is no longer available." }, { status: 404 });

    const safeTitle = document.title.replace(/[^\w\- ]+/g, "").trim() || "document";
    return new NextResponse(new Uint8Array(file), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${safeTitle}${document.status === "signed" ? " (signed)" : ""}.pdf"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Unable to serve signer document", error);
    return NextResponse.json({ error: "We couldn't load the document right now." }, { status: 500 });
  }
}
