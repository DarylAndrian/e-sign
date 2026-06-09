import { NextRequest, NextResponse } from "next/server";
import { getSigningLinkById, getDocumentById, getSignFields, getSigningLinks, updateSigningLink, updateDocument, createAuditLog } from "@/lib/db";
import type { AuditLog } from "@/lib/db";
import { overlaySignatureOnPdf } from "@/lib/pdf";
import { generateId } from "@/lib/utils";
import { storeFile, getFile } from "@/lib/storage";

// POST /api/sign/:linkId/submit - Submit a signature
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ linkId: string }> }
) {
    const { linkId } = await params;

    const link = await getSigningLinkById(linkId);
    if (!link) {
        return NextResponse.json({ error: "Signing link not found" }, { status: 404 });
    }

    if (link.status === "signed") {
        return NextResponse.json({ error: "Document already signed" }, { status: 400 });
    }

    // Check expiry
    if (link.expires_at && new Date(link.expires_at) < new Date()) {
        return NextResponse.json({ error: "Signing link has expired" }, { status: 400 });
    }

    const formData = await request.formData();
    const signature = formData.get("signature") as File;

    if (!signature) {
        return NextResponse.json({ error: "Signature image is required" }, { status: 400 });
    }

    // Save signature image
    const sigId = generateId();
    const sigFileName = `${sigId}.png`;
    const sigBytes = await signature.arrayBuffer();
    await storeFile(sigFileName, Buffer.from(sigBytes));

    const now = new Date().toISOString();

    // Update the signing link
    await updateSigningLink(linkId, {
        status: "signed",
        signature_image_path: sigFileName,
        signed_at: now,
    });

    // Audit log for signing
    const signAuditLog: AuditLog = {
        id: generateId(),
        document_id: link.document_id,
        action: 'document_signed',
        details: `"${link.signatory_name}" (index ${link.signer_index}) signed the document.`,
        actor: link.signatory_name,
        created_at: now,
    };
    await createAuditLog(signAuditLog);

    // Check if all signers for this document have signed
    const docId = link.document_id;
    const allLinks = await getSigningLinks(docId);
    const allSigned = allLinks.every((l) => l.status === "signed");

    if (allSigned) {
        // Merge all signatures into the final PDF
        const document = await getDocumentById(docId);
        if (!document) {
            return NextResponse.json({ error: "Document not found" }, { status: 404 });
        }

        const originalPdf = await getFile(document.original_pdf_path);
        if (!originalPdf) {
            return NextResponse.json({ error: "Original PDF not found" }, { status: 404 });
        }
        let currentPdfBytes: Uint8Array<ArrayBuffer> = new Uint8Array(originalPdf);

        // For each signed link, overlay their signature on their assigned fields
        const fields = await getSignFields(docId);
        const signedLinks = allLinks.filter(l => l.status === "signed");
        for (const sl of signedLinks) {
            if (!sl.signature_image_path) continue;
            const sigImageBuf = await getFile(sl.signature_image_path);
            if (!sigImageBuf) continue;

            const filteredFields = fields.filter(f => f.signer_index === sl.signer_index);

            if (filteredFields.length === 0) continue;

            currentPdfBytes = await overlaySignatureOnPdf(
                currentPdfBytes,
                sigImageBuf,
                filteredFields.map((f) => ({
                    page_number: f.page_number,
                    x: f.x,
                    y: f.y,
                    width: f.width,
                    height: f.height,
                }))
            );
        }

        // Save the signed PDF
        const signedFileName = `${docId}-signed.pdf`;
        await storeFile(signedFileName, Buffer.from(currentPdfBytes));

        await updateDocument(docId, {
            signed_pdf_path: signedFileName,
            status: "signed",
        });

        // Audit log for all signed
        const completeAuditLog: AuditLog = {
            id: generateId(),
            document_id: docId,
            action: 'all_signed',
            details: `All signatories have signed. Final PDF generated.`,
            actor: 'system',
            created_at: new Date().toISOString(),
        };
        await createAuditLog(completeAuditLog);
    }

    return NextResponse.json({ success: true, allSigned });
}