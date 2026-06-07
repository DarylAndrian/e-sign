import { NextRequest, NextResponse } from "next/server";
import { getDocumentById, getSigningLinks, createSigningLink } from "@/lib/db";
import type { SigningLink } from "@/lib/db";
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
        signer_name: l.signer_name,
        signer_email: l.signer_email,
        signer_index: l.signer_index,
        status: l.status,
        signed_at: l.signed_at,
        created_at: l.created_at,
        expires_at: l.expires_at,
        password_plain: l.password_plain || '',
    }));

    return NextResponse.json(links);
}

// POST /api/documents/:id/links - Create a new signing link
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;
    const body = await request.json();
    const { signer_name, signer_email, password: customPassword, signer_index } = body as { signer_name?: string; signer_email?: string; password?: string; signer_index?: number };

    const document = await getDocumentById(id);
    if (!document) {
        return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    // Check for duplicate signer_index
    const existingLinks = await getSigningLinks(id);
    const duplicate = existingLinks.find(l => l.signer_index === (signer_index ?? 0));
    if (duplicate) {
        return NextResponse.json({ error: `A signing link for Signatory ${(signer_index ?? 0) + 1} already exists. Delete it first.` }, { status: 409 });
    }

    const linkId = generateId();
    const password = customPassword && customPassword.trim().length > 0 ? customPassword.trim() : generatePassword();
    const passwordHash = bcrypt.hashSync(password, 10);

    const now = new Date().toISOString();
    const link: SigningLink = {
        id: linkId,
        document_id: id,
        password_hash: passwordHash,
        password_plain: password,
        signer_name: signer_name || `Signatory ${signer_index !== undefined ? signer_index + 1 : ''}`,
        signer_email: signer_email || null,
        signer_index: signer_index ?? 0,
        status: "pending",
        signature_image_path: null,
        signed_at: null,
        created_at: now,
        expires_at: null,
    };
    await createSigningLink(link);

    return NextResponse.json({
        id: link.id,
        document_id: link.document_id,
        signer_name: link.signer_name,
        signer_email: link.signer_email,
        signer_index: link.signer_index,
        status: link.status,
        created_at: link.created_at,
        password,
    }, { status: 201 });
}
