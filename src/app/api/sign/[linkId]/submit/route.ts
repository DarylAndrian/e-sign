import { NextRequest, NextResponse } from "next/server";
import { createAuditLog, getDocumentById, getSignFields, getSigningLinkById, getSigningLinks, updateDocument, updateSigningLink } from "@/lib/db";
import type { AuditLog, SigningLink } from "@/lib/db";
import { overlaySignatureOnPdf } from "@/lib/pdf";
import { generateId } from "@/lib/utils";
import { deleteFile, getFile, storeFile } from "@/lib/storage";

export async function POST(request: NextRequest, { params }: { params: Promise<{ linkId: string }> }) {
    let signatureFileName: string | undefined;
    let signedFileName: string | undefined;
    let updatedLink = false;
    let documentId: string | undefined;

    try {
        const { linkId } = await params;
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

        documentId = link.document_id;
        signatureFileName = `${generateId()}.${isPng ? "png" : "jpg"}`;
        await storeFile(signatureFileName, signatureBytes);

        const now = new Date().toISOString();
        const allLinks = await getSigningLinks(documentId);
        const allOtherSignersHaveSigned = allLinks.filter((item) => item.id !== linkId).every((item) => item.status === "signed");

        if (allOtherSignersHaveSigned) {
            const document = await getDocumentById(documentId);
            if (!document) throw new Error("Document not found");
            const originalPdf = await getFile(document.original_pdf_path);
            if (!originalPdf) throw new Error("Original PDF not found");

            const fields = await getSignFields(documentId);
            const signers: SigningLink[] = [...allLinks.filter((item) => item.status === "signed"), { ...link, signature_image_path: signatureFileName }];
            let currentPdfBytes: Uint8Array<ArrayBuffer> = new Uint8Array(originalPdf);
            for (const signer of signers) {
                if (!signer.signature_image_path) continue;
                const image = await getFile(signer.signature_image_path);
                if (!image) throw new Error("Saved signature image is missing");
                const signerFields = fields.filter((field) => field.signer_index === signer.signer_index);
                if (signerFields.length) currentPdfBytes = await overlaySignatureOnPdf(currentPdfBytes, image, signerFields);
            }
            signedFileName = `${documentId}-signed.pdf`;
            await storeFile(signedFileName, Buffer.from(currentPdfBytes));
        }

        const changedLink = await updateSigningLink(linkId, { status: "signed", signature_image_path: signatureFileName, signed_at: now });
        if (!changedLink) throw new Error("Signing link could not be updated");
        updatedLink = true;

        if (signedFileName) {
            const changedDocument = await updateDocument(documentId, { signed_pdf_path: signedFileName, status: "signed" });
            if (!changedDocument) throw new Error("Signed document could not be updated");
        }

        const signLog: AuditLog = { id: generateId(), document_id: documentId, action: "document_signed", details: `"${link.signatory_name}" (index ${link.signer_index}) signed the document.`, actor: link.signatory_name, created_at: now };
        await createAuditLog(signLog);
        if (signedFileName) {
            await createAuditLog({ id: generateId(), document_id: documentId, action: "all_signed", details: "All signatories have signed. Final PDF generated.", actor: "system", created_at: now });
        }
        return NextResponse.json({ success: true, allSigned: Boolean(signedFileName) });
    } catch (error) {
        console.error("Unable to submit signature", error);
        if (updatedLink && documentId) {
            const { linkId } = await params;
            await updateSigningLink(linkId, { status: "pending", signature_image_path: null, signed_at: null }).catch(() => undefined);
            await updateDocument(documentId, { status: "active", signed_pdf_path: null }).catch(() => undefined);
        }
        if (signedFileName) await deleteFile(signedFileName).catch(() => undefined);
        if (signatureFileName) await deleteFile(signatureFileName).catch(() => undefined);
        return NextResponse.json({ error: "We couldn't submit your signature. Please try again." }, { status: 500 });
    }
}
