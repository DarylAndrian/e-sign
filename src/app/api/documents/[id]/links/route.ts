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
        status: l.status,
        signed_at: l.signed_at,
        created_at: l.created_at,
        expires_at: l.expires_at,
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
    const { signer_name, signer_email } = body as { signer_name?: string; signer_email?: string };

    const document = await getDocumentById(id);
    if (!document) {
        return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }

    const linkId = generateId();
    const password = generatePassword();
    const passwordHash = bcrypt.hashSync(password, 10);

    const now = new Date().toISOString();
    const link: SigningLink = {
        id: linkId,
        document_id: id,
        password_hash: passwordHash,
        signer_name: signer_name || "Signer",
        signer_email: signer_email || null,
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
        status: link.status,
        created_at: link.created_at,
        password,
    }, { status: 201 });
}