import { NextRequest, NextResponse } from "next/server";
import {
    completeDocumentSigning,
    getDocumentById,
    getSignFields,
    getSigningLinkById,
    getSigningLinks,
    recordSigningSubmission,
    rollbackSigningSubmission,
} from "@/lib/db";
import type { AuditLog, SigningLink } from "@/lib/db";
import { overlaySignatureOnPdf } from "@/lib/pdf";
import { generateId } from "@/lib/utils";
import { deleteFile, getFile, storeFile } from "@/lib/storage";
import { isDocumentExpired } from "@/lib/retention";
import { hasSigningSession } from "@/lib/signing-session";

function getCompletedSigners(signatoryCount: number, links: SigningLink[]): SigningLink[] | null {
    // A signature document always requires at least one signer. signatory_count
    // can be 0 for documents whose signatory count was never explicitly saved
    // (the admin UI defaults to 1 but only persists the value when changed).
    // Treat anything below 1 as 1 so a single signed link still completes the
    // document, matching the "1/1 signed" progress shown in the UI.
    const requiredCount = Math.max(signatoryCount, 1);

    const signedByIndex = new Map<number, SigningLink>();
    for (const link of links) {
        if (
            link.status === "signed"
            && link.signature_image_path
            && link.signer_index >= 1
            && link.signer_index <= requiredCount
        ) {
            signedByIndex.set(link.signer_index, link);
        }
    }

    const signers: SigningLink[] = [];
    for (let signerIndex = 1; signerIndex <= requiredCount; signerIndex += 1) {
        const signer = signedByIndex.get(signerIndex);
        if (!signer) return null;
        signers.push(signer);
    }
    return signers;
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ linkId: string }> }) {
    const { linkId } = await params;
    let signatureFileName: string | undefined;
    let signatureRecorded = false;
    let signAuditLogId: string | undefined;
    let documentId: string | undefined;

    try {
        if (!(await hasSigningSession(request, linkId))) {
            return NextResponse.json({ error: "Your signing session has ended. Enter the document password again." }, { status: 401 });
        }
        const link = await getSigningLinkById(linkId);
        if (!link) return NextResponse.json({ error: "Signing link not found." }, { status: 404 });
        if (link.status === "signed") return NextResponse.json({ error: "This document has already been signed." }, { status: 400 });
        if (link.expires_at && new Date(link.expires_at) < new Date()) return NextResponse.json({ error: "This signing link has expired." }, { status: 400 });

        const formData = await request.formData();
        const signature = formData.get("signature");
        if (!signature || typeof signature === "string") return NextResponse.json({ error: "A signature image is required." }, { status: 400 });
        if (!["image/png", "image/jpeg"].includes(signature.type)) return NextResponse.json({ error: "Use a PNG or JPG signature image." }, { status: 400 });

        const signatureBytes = Buffer.from(await signature.arrayBuffer());
        if (signatureBytes.length === 0) return NextResponse.json({ error: "The signature image is empty." }, { status: 400 });
        const isPng = signatureBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
        const isJpeg = signatureBytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
        if (!isPng && !isJpeg) return NextResponse.json({ error: "The signature image is invalid." }, { status: 400 });

        const linkDocument = await getDocumentById(link.document_id);
        if (!linkDocument || isDocumentExpired(linkDocument.created_at)) {
            return NextResponse.json({ error: "This document is no longer available." }, { status: 410 });
        }

        documentId = link.document_id;
        signatureFileName = `${generateId()}.${isPng ? "png" : "jpg"}`;
        await storeFile(signatureFileName, signatureBytes);

        const now = new Date().toISOString();
        signAuditLogId = generateId();
        const signLog: AuditLog = {
            id: signAuditLogId,
            document_id: documentId,
            action: "document_signed",
            details: `"${link.signatory_name}" (index ${link.signer_index}) signed the document.`,
            actor: link.signatory_name,
            created_at: now,
        };
        const recording = await recordSigningSubmission(linkId, signatureFileName, now, signLog);
        if (recording.status !== "recorded") {
            await deleteFile(signatureFileName).catch(() => undefined);
            signatureFileName = undefined;
            const errorByStatus = {
                already_signed: "This document has already been signed.",
                document_signed: "This document has already been completed.",
                expired: "This signing link has expired.",
                not_found: "Signing link not found.",
            } as const;
            return NextResponse.json(
                { error: errorByStatus[recording.status] },
                { status: recording.status === "not_found" ? 404 : 400 },
            );
        }
        signatureRecorded = true;

        const document = await getDocumentById(documentId);
        if (!document) throw new Error("Document not found");
        const allLinks = await getSigningLinks(documentId);
        const signers = getCompletedSigners(document.signatory_count, allLinks);
        if (!signers) {
            return NextResponse.json({ success: true, allSigned: false });
        }

        const originalPdf = await getFile(document.original_pdf_path);
        if (!originalPdf) throw new Error("Original PDF not found");
        const fields = await getSignFields(documentId);
        let currentPdfBytes: Uint8Array<ArrayBuffer> = new Uint8Array(originalPdf);
        for (const signer of signers) {
            const image = await getFile(signer.signature_image_path!);
            if (!image) throw new Error(`Saved signature image is missing for signer ${signer.signer_index}`);
            const signerFields = fields.filter((field) => field.signer_index === signer.signer_index);
            if (signerFields.length) {
                currentPdfBytes = await overlaySignatureOnPdf(currentPdfBytes, image, signerFields);
            }
        }

        const signedFileName = `${documentId}-signed.pdf`;
        await storeFile(signedFileName, Buffer.from(currentPdfBytes));
        const completion = await completeDocumentSigning(
            documentId,
            signedFileName,
            now,
            {
                id: generateId(),
                document_id: documentId,
                action: "all_signed",
                details: "All configured signatories have signed. Final PDF generated.",
                actor: "system",
                created_at: now,
            },
        );
        if (completion === "not_found") throw new Error("Signed document could not be updated");
        if (completion === "not_ready") throw new Error("The signer records changed while generating the final PDF");

        return NextResponse.json({ success: true, allSigned: true });
    } catch (error) {
        console.error("Unable to submit signature", error);
        if (signatureRecorded && signatureFileName && signAuditLogId) {
            const rolledBack = await rollbackSigningSubmission(linkId, signatureFileName, signAuditLogId).catch(() => false);
            if (rolledBack) {
                await deleteFile(signatureFileName).catch(() => undefined);
            } else if (documentId) {
                const document = await getDocumentById(documentId).catch(() => undefined);
                if (document?.status === "signed" && document.signed_pdf_path) {
                    return NextResponse.json({ success: true, allSigned: true });
                }
            }
        } else if (signatureFileName) {
            await deleteFile(signatureFileName).catch(() => undefined);
        }
        return NextResponse.json({ error: "We couldn't submit your signature. Please try again." }, { status: 500 });
    }
}
