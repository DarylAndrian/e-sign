import { NextRequest, NextResponse } from "next/server";
import { getSigningLinkById, deleteSigningLink } from "@/lib/db";

// DELETE /api/documents/:id/links/:linkId - Delete a single signing link
export async function DELETE(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string; linkId: string }> }
) {
    const { linkId } = await params;

    const link = await getSigningLinkById(linkId);
    if (!link) {
        return NextResponse.json({ error: "Link not found" }, { status: 404 });
    }

    if (link.status === "signed") {
        return NextResponse.json({ error: "Cannot delete a link that has already been signed" }, { status: 400 });
    }

    await deleteSigningLink(linkId);

    return NextResponse.json({ success: true });
}