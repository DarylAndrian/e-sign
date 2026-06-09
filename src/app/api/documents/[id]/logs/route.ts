import { NextRequest, NextResponse } from "next/server";
import { getAuditLogs } from "@/lib/db";

// GET /api/documents/:id/logs - Get audit logs for a document
export async function GET(
    _request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { id } = await params;
    const logs = await getAuditLogs(id);
    return NextResponse.json(logs);
}