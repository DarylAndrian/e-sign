import { PDFDocument } from "pdf-lib";

export interface SignFieldData {
    page_number: number;
    x: number;      // percentage 0-100
    y: number;      // percentage 0-100
    width: number;   // percentage 0-100
    height: number;  // percentage 0-100
}

/**
 * Overlay a signature PNG image onto a PDF at the specified field locations.
 * Returns the modified PDF as a Uint8Array.
 */
export async function overlaySignatureOnPdf(
    originalPdfBytes: ArrayBuffer | Uint8Array,
    signaturePngBytes: ArrayBuffer | Uint8Array,
    fields: SignFieldData[]
): Promise<Uint8Array<ArrayBuffer>> {
    const pdfDoc = await PDFDocument.load(originalPdfBytes);
    const signatureImage = await pdfDoc.embedPng(signaturePngBytes);

    for (const field of fields) {
        const page = pdfDoc.getPage(field.page_number - 1);
        const { width: pageWidth, height: pageHeight } = page.getSize();

        const x = (field.x / 100) * pageWidth;
        const heightPx = (field.height / 100) * pageHeight;
        const widthPx = (field.width / 100) * pageWidth;
        // PDF coordinates are bottom-left origin; our y is top-left
        const y = pageHeight - (field.y / 100) * pageHeight - heightPx;

        page.drawImage(signatureImage, {
            x,
            y,
            width: widthPx,
            height: heightPx,
        });
    }

    return await pdfDoc.save() as Uint8Array<ArrayBuffer>;
}