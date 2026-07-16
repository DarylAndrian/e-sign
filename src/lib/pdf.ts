import { PDFDocument } from "pdf-lib";

export interface SignFieldData {
    page_number: number;
    x: number;      // percentage 0-100
    y: number;      // percentage 0-100
    width: number;   // percentage 0-100
    height: number;  // percentage 0-100
}

/**
 * Overlay a PNG or JPG signature image onto a PDF at the specified field locations.
 * Returns the modified PDF as a Uint8Array.
 */
export async function overlaySignatureOnPdf(
    originalPdfBytes: ArrayBuffer | Uint8Array,
    signaturePngBytes: ArrayBuffer | Uint8Array,
    fields: SignFieldData[]
): Promise<Uint8Array<ArrayBuffer>> {
    const pdfDoc = await PDFDocument.load(originalPdfBytes);
    const signatureBytes = new Uint8Array(signaturePngBytes);
    const isPng = signatureBytes.length >= 8 && signatureBytes.slice(0, 8).every((value, index) => value === [137, 80, 78, 71, 13, 10, 26, 10][index]);
    const signatureImage = isPng
        ? await pdfDoc.embedPng(signaturePngBytes)
        : await pdfDoc.embedJpg(signaturePngBytes);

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
