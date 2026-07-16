import { NextRequest, NextResponse } from "next/server";
import { getDocumentById, getSigningLinks, createSigningLink, getSignFields, createAuditLog, updateSignField } from "@/lib/db";
import type { SigningLink, AuditLog } from "@/lib/db";
import { generateId, generatePassword } from "@/lib/utils";
import bcrypt from "bcryptjs";

// GET /api/documents/:id/links - Get signing links for a document
export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;

    const allLinks = await getSigningLinks(id);
    const links = allLinks.map(l => ({
        id: l.id,
        document_id: l.document_id,
        signatory_name: l.signatory_name,
        signatory_email: l.signatory_email,
        signer_index: l.signer_index,
        status: l.status,
        signed_at: l.signed_at,
        created_at: l.created_at,
        expires_at: l.expires_at,
        is_expired: l.expires_at ? new Date(l.expires_at) < new Date() : false,
    }));

    return NextResponse.json(links);
}

// POST /api/documents/:id/links - Create a new signing link
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;
    const body = await request.json().catch(() => null) as {
        signatory_name?: string;
        signatory_email?: string;
        signer_index?: number;
        password?: string;
    } | null;
    if (!body) return NextResponse.json({ error: "Invalid request data." }, { status: 400 });
    const { signatory_name, signatory_email, signer_index, password: manualPassword } = body;

    const document = await getDocumentById(id);
    if (!document) {
        return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    if (typeof signatory_name !== "string" || !signatory_name.trim()) {
        return NextResponse.json({ error: "A signatory name is required." }, { status: 400 });
    }
    if (!Number.isInteger(signer_index) || !signer_index || signer_index < 1 || signer_index > Math.max(document.signatory_count, 1)) {
        return NextResponse.json({ error: "Choose a valid signatory." }, { status: 400 });
    }

    // Use manual password or auto-generate
    const password = manualPassword && manualPassword.trim().length > 0 ? manualPassword.trim() : generatePassword();
    const passwordHash = bcrypt.hashSync(password, 10);

    const linkId = generateId();
    const now = new Date().toISOString();
    const link: SigningLink = {
        id: linkId,
        document_id: id,
        password_hash: passwordHash,
        signatory_name: signatory_name.trim(),
        signatory_email: signatory_email || null,
        signer_index,
        status: "pending",
        signature_image_path: null,
        signed_at: null,
        created_at: now,
        expires_at: null,
    };
    await createSigningLink(link);

    // Lock fields for this signer_index
    const fields = await getSignFields(id);
    for (const field of fields) {
        if (field.signer_index === signer_index && !field.is_locked) {
            await updateSignField(field.id, { is_locked: true });
        }
    }

    // Audit log
    const auditLog: AuditLog = {
        id: generateId(),
        document_id: id,
        action: 'link_created',
        details: `Signing link created for "${signatory_name.trim()}" (index ${signer_index}).`,
        actor: 'admin',
        created_at: now,
    };
    await createAuditLog(auditLog);

    return NextResponse.json({
        id: link.id,
        document_id: link.document_id,
        signatory_name: link.signatory_name,
        signatory_email: link.signatory_email,
        signer_index: link.signer_index,
        status: link.status,
        created_at: link.created_at,
        password,
    }, { status: 201 });
}
