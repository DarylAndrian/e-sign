import { NextRequest, NextResponse } from "next/server";
import { deleteSignField } from "@/lib/db";

// DELETE /api/documents/:id/fields/:fieldId - Delete a single sign field
export async function DELETE(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string; fieldId: string }> }
) {
    const { id, fieldId } = await params;
    await deleteSignField(fieldId);
    return NextResponse.json({ success: true });
}