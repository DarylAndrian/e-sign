import { NextRequest, NextResponse } from "next/server";
import { deleteUnlockedSignField } from "@/lib/db";

// DELETE /api/documents/:id/fields/:fieldId - Delete a single sign field
export async function DELETE(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string; fieldId: string }> }
) {
    const { id, fieldId } = await params;
    const result = await deleteUnlockedSignField(id, fieldId);
    if (result === "not_found") return NextResponse.json({ error: "Field not found" }, { status: 404 });
    if (result === "locked") return NextResponse.json({ error: "This field is locked because its signatory already has a signing link." }, { status: 409 });
    return NextResponse.json({ success: true });
}
