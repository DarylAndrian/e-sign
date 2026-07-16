import { NextRequest, NextResponse } from "next/server";
import { getSigningLinkById, updateSigningLink, getSignFields, updateSignField, createAuditLog } from "@/lib/db";
import type { AuditLog } from "@/lib/db";
import { generateId } from "@/lib/utils";

// PATCH /api/documents/:id/links/:linkId - Expire a signing link (Edit action)
export async function PATCH(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string; linkId: string }> }
) {
    const { id, linkId } = await params;

    const link = await getSigningLinkById(linkId);
    if (!link || link.document_id !== id) {
        return NextResponse.json({ error: "Link not found" }, { status: 404 });
    }
    if (link.status === "signed" || (link.expires_at && new Date(link.expires_at) < new Date())) {
        return NextResponse.json({ error: "This signing link can no longer be cancelled." }, { status: 400 });
    }

    const now = new Date().toISOString();

    // Expire the link
    const updatedLink = await updateSigningLink(linkId, {
        expires_at: now,
    });

    if (!updatedLink) {
        return NextResponse.json({ error: "Failed to update link" }, { status: 500 });
    }

    // Unlock fields for this signer_index
    const fields = await getSignFields(id);
    for (const field of fields) {
        if (field.signer_index === link.signer_index && field.is_locked) {
            await updateSignField(field.id, { is_locked: false });
        }
    }

    // Audit log
    const auditLog: AuditLog = {
        id: generateId(),
        document_id: id,
        action: 'link_expired',
        details: `Signing link for "${link.signatory_name}" (index ${link.signer_index}) expired by admin. Fields unlocked for editing.`,
        actor: 'admin',
        created_at: now,
    };
    await createAuditLog(auditLog);

    return NextResponse.json({
        id: updatedLink.id,
        document_id: updatedLink.document_id,
        signatory_name: updatedLink.signatory_name,
        signer_index: updatedLink.signer_index,
        status: updatedLink.status,
        expires_at: updatedLink.expires_at,
        is_expired: true,
    });
}
