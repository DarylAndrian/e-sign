import { NextRequest, NextResponse } from "next/server";
import path from "path";
import { getFile } from "@/lib/storage";

// GET /api/uploads/:filename - Serve uploaded files
export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ filename: string }> }
) {
    const { filename } = await params;

    // Sanitize filename to prevent path traversal
    const safeName = path.basename(filename);

    const fileBuffer = await getFile(safeName);

    if (!fileBuffer) {
        return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const ext = path.extname(safeName).toLowerCase();

    const contentType = ext === ".pdf" ? "application/pdf" : "image/png";

    return new NextResponse(new Uint8Array(fileBuffer), {
        headers: {
            "Content-Type": contentType,
            "Content-Disposition": `inline; filename="${safeName}"`,
        },
    });
}