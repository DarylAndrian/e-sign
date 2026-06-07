"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { PDFDocument } from "pdf-lib";
import { ThemeToggle } from "@/components/ThemeToggle";

interface Document {
    id: string;
    title: string;
    status: string;
    signer_count: number;
    signed_count: number;
    original_pdf_path: string;
    signed_pdf_path: string | null;
    created_at: string;
}

interface SigningLink {
    id: string;
    document_id: string;
    signer_name: string;
    signer_email: string;
    signer_index: number;
    status: string;
    signed_at: string | null;
    created_at: string;
    password_plain: string;
}

interface SignField {
    id: string;
    page_number: number;
    x: number;
    y: number;
    width: number;
    height: number;
    signer_index: number;
}

export default function DocumentDetail() {
    const { id } = useParams();
    const router = useRouter();
    const [doc, setDoc] = useState<Document | null>(null);
    const [links, setLinks] = useState<SigningLink[]>([]);
    const [fields, setFields] = useState<SignField[]>([]);
    const [loading, setLoading] = useState(true);
    const [creating, setCreating] = useState(false);
    const [showCreateForm, setShowCreateForm] = useState(false);

    const [signerName, setSignerName] = useState("");
    const [signerEmail, setSignerEmail] = useState("");
    const [signerPassword, setSignerPassword] = useState("");
    const [selectedSignerIndex, setSelectedSignerIndex] = useState(0);
    const [lastCreatedLink, setLastCreatedLink] = useState<{ link: string; password: string } | null>(null);
    const [showLastPassword, setShowLastPassword] = useState(false);

    // Field placement state
    const [pdfBytes, setPdfBytes] = useState<ArrayBuffer | null>(null);
    const [totalPages, setTotalPages] = useState(1);
    const [currentPage, setCurrentPage] = useState(1);
    const [placingField, setPlacingField] = useState(false);
    const [placingSignerIndex, setPlacingSignerIndex] = useState(0);
    const [pageWidth, setPageWidth] = useState(612);
    const [pageHeight, setPageHeight] = useState(792);

    // Individual password visibility
    const [visiblePasswords, setVisiblePasswords] = useState<Set<string>>(new Set());

    // Reset confirm
    const [showResetConfirm, setShowResetConfirm] = useState(false);

    const fetchDoc = useCallback(async () => {
        const res = await fetch(`/api/documents/${id}`);
        if (res.ok) {
            const data = await res.json();
            setDoc(data);
        } else {
            router.push("/admin/documents");
        }
    }, [id, router]);

    const fetchLinks = useCallback(async () => {
        const res = await fetch(`/api/documents/${id}/links`);
        if (res.ok) {
            const data = await res.json();
            setLinks(data);
        }
    }, [id]);

    const fetchFields = useCallback(async () => {
        const res = await fetch(`/api/documents/${id}/fields`);
        if (res.ok) {
            const data = await res.json();
            setFields(data);
        }
    }, [id]);

    const loadPdf = useCallback(async () => {
        const docRes = await fetch(`/api/documents/${id}`);
        if (!docRes.ok) return;
        const docData = await docRes.json();
        const res = await fetch(`/api/uploads/${docData.original_pdf_path}`);
        if (res.ok) {
            const bytes = await res.arrayBuffer();
            setPdfBytes(bytes);
            const pdfDoc = await PDFDocument.load(bytes);
            setTotalPages(pdfDoc.getPageCount());
            const page = pdfDoc.getPage(0);
            const { width, height } = page.getSize();
            setPageWidth(width);
            setPageHeight(height);
        }
    }, [id]);

    useEffect(() => {
        Promise.all([fetchDoc(), fetchLinks(), fetchFields(), loadPdf()]).then(() => setLoading(false));
    }, [fetchDoc, fetchLinks, fetchFields, loadPdf]);

    const isAllSigned = doc ? doc.signer_count > 0 && doc.signed_count >= doc.signer_count : false;

    // Available signer indices that don't have a link yet
    const assignedIndices = new Set(links.map(l => l.signer_index));
    const availableIndices = Array.from({ length: doc?.signer_count || 1 }, (_, i) => i).filter(i => !assignedIndices.has(i));

    const handleCreateLink = async (e: React.FormEvent) => {
        e.preventDefault();
        setCreating(true);
        setLastCreatedLink(null);
        setShowLastPassword(false);

        const res = await fetch(`/api/documents/${id}/links`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                signer_name: signerName,
                signer_email: signerEmail,
                password: signerPassword,
                signer_index: selectedSignerIndex,
            }),
        });

        if (res.ok) {
            const data = await res.json();
            const link = `${window.location.origin}/sign/${data.id}`;
            setLastCreatedLink({ link, password: data.password });
            setShowLastPassword(true);
            setSignerName("");
            setSignerEmail("");
            setSignerPassword("");
            setShowCreateForm(false);
            fetchLinks();
        } else {
            const data = await res.json();
            alert(data.error || "Failed to create link");
        }
        setCreating(false);
    };

    const handleDeleteLink = async (linkId: string) => {
        if (!confirm("Are you sure you want to delete this signing link?")) return;

        const res = await fetch(`/api/documents/${id}/links/${linkId}`, { method: "DELETE" });
        if (res.ok) {
            fetchLinks();
        } else {
            const data = await res.json();
            alert(data.error || "Failed to delete link");
        }
    };

    const handleResetLinks = async () => {
        setShowResetConfirm(false);
        const res = await fetch(`/api/documents/${id}/reset-links`, { method: "POST" });
        if (res.ok) {
            fetchDoc();
            fetchLinks();
            fetchFields();
            loadPdf();
        } else {
            alert("Failed to reset");
        }
    };

    const togglePasswordVisibility = (linkId: string) => {
        setVisiblePasswords(prev => {
            const next = new Set(prev);
            if (next.has(linkId)) {
                next.delete(linkId);
            } else {
                next.add(linkId);
            }
            return next;
        });
    };

    // Field placement click handler
    const handlePageClick = async (e: React.MouseEvent<HTMLDivElement>) => {
        if (!placingField) return;

        const rect = e.currentTarget.getBoundingClientRect();
        const scaleX = pageWidth / rect.width;
        const scaleY = pageHeight / rect.height;
        const x = (e.clientX - rect.left) * scaleX;
        const y = pageHeight - (e.clientY - rect.top) * scaleY;

        const fieldWidth = 180;
        const fieldHeight = 50;

        await fetch(`/api/documents/${id}/fields`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                page_number: currentPage,
                x,
                y,
                width: fieldWidth,
                height: fieldHeight,
                signer_index: placingSignerIndex,
            }),
        });

        setPlacingField(false);
        fetchFields();
    };

    const handleDeleteField = async (fieldId: string) => {
        await fetch(`/api/documents/${id}/fields/${fieldId}`, { method: "DELETE" });
        fetchFields();
    };

    const copyToClipboard = (text: string) => {
        navigator.clipboard.writeText(text);
    };

    if (loading) {
        return (
            <div className="w-full px-6 py-8">
                <div className="text-center py-12 text-gray-500 dark:text-gray-400">Loading document...</div>
            </div>
        );
    }

    if (!doc) return null;

    return (
        <div className="w-full px-6 py-8">
            {/* Header */}
            <div className="mb-8">
                <Link href="/admin/documents" className="text-blue-600 dark:text-blue-400 hover:underline text-sm mb-2 inline-block">
                    ← Manage Documents
                </Link>
                <div className="flex items-center justify-between">
                    <div>
                        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{doc.title}</h1>
                        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                            Created {new Date(doc.created_at).toLocaleString()} · {doc.signer_count} signatory
                            {doc.signer_count !== 1 ? "s" : ""}
                        </p>
                    </div>
                    <div className="flex items-center gap-3">
                        <span className={`px-2.5 py-1 text-xs font-medium rounded-full ${isAllSigned
                            ? "bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-300"
                            : doc.status === "active"
                                ? "bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300"
                                : "bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-300"
                            }`}>
                            {isAllSigned ? "All Signed" : doc.status}
                        </span>
                        <ThemeToggle />
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
                {/* Left: PDF Viewer */}
                <div>
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Document Preview</h2>
                        <div className="flex items-center gap-2">
                            <label className="text-sm text-gray-600 dark:text-gray-400">Signer:</label>
                            <select
                                value={placingSignerIndex}
                                onChange={(e) => setPlacingSignerIndex(parseInt(e.target.value))}
                                className="px-2 py-1 border border-gray-300 dark:border-gray-600 rounded text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                            >
                                {Array.from({ length: doc.signer_count }, (_, i) => (
                                    <option key={i} value={i}>Signatory {i + 1}</option>
                                ))}
                            </select>
                            <button
                                onClick={() => setPlacingField(!placingField)}
                                className={`px-3 py-1 text-sm rounded ${placingField
                                    ? "bg-red-600 text-white hover:bg-red-700"
                                    : "bg-blue-600 text-white hover:bg-blue-700"
                                    }`}
                            >
                                {placingField ? "Cancel" : "Place Signature"}
                            </button>
                        </div>
                    </div>

                    {/* Page navigation */}
                    {totalPages > 1 && (
                        <div className="flex items-center justify-center gap-2 mb-3">
                            <button
                                onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                                disabled={currentPage <= 1}
                                className="px-2 py-1 text-sm border border-gray-300 dark:border-gray-600 rounded disabled:opacity-50 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                            >
                                ← Prev
                            </button>
                            <span className="text-sm text-gray-700 dark:text-gray-300">
                                Page {currentPage} / {totalPages}
                            </span>
                            <button
                                onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                                disabled={currentPage >= totalPages}
                                className="px-2 py-1 text-sm border border-gray-300 dark:border-gray-600 rounded disabled:opacity-50 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                            >
                                Next →
                            </button>
                        </div>
                    )}

                    {placingField && (
                        <div className="mb-2 px-3 py-2 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded text-sm text-yellow-800 dark:text-yellow-200">
                            ✏️ Click on the PDF to place a signature field for <strong>Signatory {placingSignerIndex + 1}</strong>
                        </div>
                    )}

                    <div
                        className={`relative border border-gray-300 dark:border-gray-600 rounded-lg overflow-hidden bg-white shadow-sm ${placingField ? "cursor-crosshair" : ""}`}
                        onClick={handlePageClick}
                    >
                        {pdfBytes && (
                            <PdfPageRenderer
                                pdfBytes={pdfBytes}
                                pageNumber={currentPage}
                                width={600}
                                pageWidth={pageWidth}
                                pageHeight={pageHeight}
                                fields={fields.filter(f => f.page_number === currentPage)}
                                onDeleteField={handleDeleteField}
                            />
                        )}
                    </div>
                </div>

                {/* Right: Links & Fields management */}
                <div className="space-y-6">
                    {/* Edit Sign Needs button */}
                    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 shadow-sm">
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Signature Fields</h3>
                                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                                    Place signature fields on the PDF, then create signing links.
                                </p>
                            </div>
                            <button
                                onClick={() => setShowResetConfirm(true)}
                                className="px-3 py-1.5 text-xs text-orange-600 dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-900/30 rounded-md transition-colors border border-orange-200 dark:border-orange-800"
                            >
                                Edit Sign Needs
                            </button>
                        </div>
                        {fields.length > 0 && (
                            <div className="mt-3 space-y-1">
                                {fields.map((f) => (
                                    <div key={f.id} className="flex items-center justify-between text-sm text-gray-700 dark:text-gray-300">
                                        <span>
                                            Page {f.page_number} — Signatory {f.signer_index + 1} ({Math.round(f.x)}, {Math.round(f.y)})
                                        </span>
                                        <button
                                            onClick={() => handleDeleteField(f.id)}
                                            className="text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 text-xs"
                                        >
                                            Remove
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Signing Links */}
                    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4 shadow-sm">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Signing Links</h2>
                            <button
                                onClick={() => setShowCreateForm(!showCreateForm)}
                                disabled={availableIndices.length === 0}
                                className="px-3 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
                            >
                                {showCreateForm ? "Cancel" : availableIndices.length === 0 ? "All Slots Filled" : "Create Link"}
                            </button>
                        </div>

                        {lastCreatedLink && (
                            <div className="mb-4 p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg">
                                <p className="text-sm font-medium text-green-800 dark:text-green-200 mb-1">Link created successfully!</p>
                                <div className="flex items-center gap-2 mb-1">
                                    <code className="text-xs bg-gray-100 dark:bg-gray-700 px-2 py-1 rounded flex-1 overflow-x-auto text-gray-800 dark:text-gray-200">
                                        {lastCreatedLink.link}
                                    </code>
                                    <button
                                        onClick={() => copyToClipboard(lastCreatedLink.link)}
                                        className="px-2 py-1 text-xs bg-gray-200 dark:bg-gray-600 rounded hover:bg-gray-300 dark:hover:bg-gray-500 text-gray-800 dark:text-gray-200"
                                    >
                                        Copy
                                    </button>
                                </div>
                                <div className="flex items-center gap-2">
                                    <span className="text-xs text-gray-600 dark:text-gray-400">Password:</span>
                                    <code className="text-xs bg-gray-100 dark:bg-gray-700 px-2 py-1 rounded text-gray-800 dark:text-gray-200">
                                        {showLastPassword ? lastCreatedLink.password : "••••••••"}
                                    </code>
                                    <button
                                        onClick={() => setShowLastPassword(!showLastPassword)}
                                        className="text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                                        title={showLastPassword ? "Hide password" : "Show password"}
                                    >
                                        {showLastPassword ? (
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                                            </svg>
                                        ) : (
                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                                            </svg>
                                        )}
                                    </button>
                                    <button
                                        onClick={() => copyToClipboard(lastCreatedLink.password)}
                                        className="px-2 py-1 text-xs bg-gray-200 dark:bg-gray-600 rounded hover:bg-gray-300 dark:hover:bg-gray-500 text-gray-800 dark:text-gray-200"
                                    >
                                        Copy
                                    </button>
                                </div>
                            </div>
                        )}

                        {showCreateForm && availableIndices.length > 0 && (
                            <form onSubmit={handleCreateLink} className="mb-4 p-3 bg-gray-50 dark:bg-gray-750 border border-gray-200 dark:border-gray-600 rounded-lg space-y-3">
                                <div>
                                    <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                                        Assign to Signatory
                                    </label>
                                    <select
                                        value={selectedSignerIndex}
                                        onChange={(e) => setSelectedSignerIndex(parseInt(e.target.value))}
                                        className="w-full px-2.5 py-1.5 border border-gray-300 dark:border-gray-600 rounded-md text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                                    >
                                        {availableIndices.map((i) => (
                                            <option key={i} value={i}>Signatory {i + 1}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                                        Signer Name
                                    </label>
                                    <input
                                        type="text"
                                        value={signerName}
                                        onChange={(e) => setSignerName(e.target.value)}
                                        className="w-full px-2.5 py-1.5 border border-gray-300 dark:border-gray-600 rounded-md text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                                        placeholder="e.g., John Doe"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                                        Signer Email (optional)
                                    </label>
                                    <input
                                        type="email"
                                        value={signerEmail}
                                        onChange={(e) => setSignerEmail(e.target.value)}
                                        className="w-full px-2.5 py-1.5 border border-gray-300 dark:border-gray-600 rounded-md text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                                        placeholder="e.g., john@example.com"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                                        Password <span className="text-gray-400 dark:text-gray-500">(leave blank for auto-generate)</span>
                                    </label>
                                    <div className="relative">
                                        <input
                                            type={showLastPassword ? "text" : "password"}
                                            value={signerPassword}
                                            onChange={(e) => setSignerPassword(e.target.value)}
                                            className="w-full px-2.5 py-1.5 pr-9 border border-gray-300 dark:border-gray-600 rounded-md text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                                            placeholder="Auto-generate if empty"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowLastPassword(!showLastPassword)}
                                            className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                                        >
                                            {showLastPassword ? (
                                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                                                </svg>
                                            ) : (
                                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                                                </svg>
                                            )}
                                        </button>
                                    </div>
                                </div>
                                <button
                                    type="submit"
                                    disabled={creating}
                                    className="w-full px-3 py-1.5 bg-green-600 text-white rounded-md text-sm hover:bg-green-700 disabled:opacity-50 transition-colors"
                                >
                                    {creating ? "Creating..." : "Generate Link"}
                                </button>
                            </form>
                        )}

                        {links.length === 0 ? (
                            <p className="text-sm text-gray-500 dark:text-gray-400">No signing links yet.</p>
                        ) : (
                            <div className="space-y-3">
                                {links.map((link) => {
                                    const isSigned = link.status === "signed";
                                    const isPasswordVisible = visiblePasswords.has(link.id);
                                    return (
                                        <div
                                            key={link.id}
                                            className={`p-3 rounded-lg border ${isSigned
                                                ? "bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800"
                                                : "bg-white dark:bg-gray-750 border-gray-200 dark:border-gray-600"
                                                }`}
                                        >
                                            <div className="flex items-center justify-between mb-1">
                                                <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
                                                    {link.signer_name || `Signatory ${link.signer_index + 1}`}
                                                </span>
                                                <div className="flex items-center gap-2">
                                                    <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${isSigned
                                                        ? "bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-300"
                                                        : "bg-yellow-100 dark:bg-yellow-900/40 text-yellow-800 dark:text-yellow-300"
                                                        }`}>
                                                        {isSigned ? "Signed" : "Pending"}
                                                    </span>
                                                    {!isSigned && (
                                                        <button
                                                            onClick={() => handleDeleteLink(link.id)}
                                                            className="text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                                                            title="Delete this link"
                                                        >
                                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                                            </svg>
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                            {link.signer_email && (
                                                <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">{link.signer_email}</p>
                                            )}
                                            {/* Password display */}
                                            <div className="flex items-center gap-1 mb-1">
                                                <span className="text-xs text-gray-500 dark:text-gray-400">Password:</span>
                                                <code className="text-xs bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 rounded text-gray-800 dark:text-gray-200">
                                                    {isPasswordVisible && link.password_plain ? link.password_plain : "••••••••"}
                                                </code>
                                                {link.password_plain && (
                                                    <>
                                                        <button
                                                            onClick={() => togglePasswordVisibility(link.id)}
                                                            className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300"
                                                        >
                                                            {isPasswordVisible ? (
                                                                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                                                                </svg>
                                                            ) : (
                                                                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                                                                </svg>
                                                            )}
                                                        </button>
                                                        <button
                                                            onClick={() => copyToClipboard(link.password_plain)}
                                                            className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300"
                                                            title="Copy password"
                                                        >
                                                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                                            </svg>
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                            {/* Link display */}
                                            <div className="flex items-center gap-1">
                                                <span className="text-xs text-gray-500 dark:text-gray-400">Link:</span>
                                                <code className="text-xs bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 rounded flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-gray-800 dark:text-gray-200">
                                                    {`${typeof window !== "undefined" ? window.location.origin : ""}/sign/${link.id}`}
                                                </code>
                                                <button
                                                    onClick={() => copyToClipboard(`${window.location.origin}/sign/${link.id}`)}
                                                    className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300"
                                                    title="Copy link"
                                                >
                                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                                    </svg>
                                                </button>
                                            </div>
                                            {isSigned && link.signed_at && (
                                                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                                                    Signed {new Date(link.signed_at).toLocaleString()}
                                                </p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Reset Confirm Modal */}
            {showResetConfirm && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
                    <div className="bg-white dark:bg-gray-800 rounded-lg p-6 max-w-md w-full mx-4">
                        <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">Edit Sign Needs?</h3>
                        <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                            This will delete all signing links and signature fields, and reset the document to active status. You'll need to re-place signature fields and create new links.
                        </p>
                        <div className="flex gap-3">
                            <button
                                onClick={() => setShowResetConfirm(false)}
                                className="flex-1 px-4 py-2 bg-gray-200 dark:bg-gray-600 text-gray-800 dark:text-gray-200 rounded-md hover:bg-gray-300 dark:hover:bg-gray-500"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleResetLinks}
                                className="flex-1 px-4 py-2 bg-orange-600 text-white rounded-md hover:bg-orange-700"
                            >
                                Yes, Reset
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function PdfPageRenderer({
    pdfBytes,
    pageNumber,
    width,
    pageWidth,
    pageHeight,
    fields,
    onDeleteField,
}: {
    pdfBytes: ArrayBuffer;
    pageNumber: number;
    width: number;
    pageWidth: number;
    pageHeight: number;
    fields: SignField[];
    onDeleteField: (id: string) => void;
}) {
    const [svgContent, setSvgContent] = useState<string>("");

    useEffect(() => {
        const renderPage = async () => {
            const pdfDoc = await PDFDocument.load(pdfBytes);
            const page = pdfDoc.getPage(pageNumber - 1);

            const scale = width / pageWidth;
            const scaledWidth = width;
            const scaledHeight = pageHeight * scale;

            const newPdf = await PDFDocument.create();
            const [copiedPage] = await newPdf.copyPages(pdfDoc, [pageNumber - 1]);
            newPdf.addPage(copiedPage);

            const modifiedBytes = await newPdf.save();
            const modifiedBuffer = new ArrayBuffer(modifiedBytes.length);
            new Uint8Array(modifiedBuffer).set(modifiedBytes);
            const blob = new Blob([modifiedBuffer], { type: "application/pdf" });
            const url = URL.createObjectURL(blob);

            setSvgContent(`
                <iframe
                    src="${url}#toolbar=0&navpanes=0&scrollbar=0&page=1"
                    style="width:${scaledWidth}px;height:${scaledHeight}px;border:none;pointer-events:none;"
                />
            `);
        };
        renderPage();
    }, [pdfBytes, pageNumber, pageWidth, pageHeight]);

    const scale = width / pageWidth;
    const scaledHeight = pageHeight * scale;

    return (
        <div className="relative" style={{ width, height: scaledHeight }}>
            {svgContent && (
                <div dangerouslySetInnerHTML={{ __html: svgContent }} />
            )}
            {/* Render field overlays */}
            {fields.map((field) => {
                const x = field.x * scale;
                const y = (pageHeight - field.y - field.height) * scale;
                const w = field.width * scale;
                const h = field.height * scale;

                const colors = [
                    "border-blue-500 bg-blue-100/40 dark:bg-blue-900/40",
                    "border-red-500 bg-red-100/40 dark:bg-red-900/40",
                    "border-green-500 bg-green-100/40 dark:bg-green-900/40",
                    "border-purple-500 bg-purple-100/40 dark:bg-purple-900/40",
                    "border-orange-500 bg-orange-100/40 dark:bg-orange-900/40",
                ];
                const colorClass = colors[field.signer_index % colors.length];

                return (
                    <div
                        key={field.id}
                        className={`absolute border-2 border-dashed ${colorClass} rounded flex items-center justify-center group cursor-pointer`}
                        style={{ left: x, top: y, width: w, height: h }}
                    >
                        <span className="text-[10px] font-bold text-gray-600 dark:text-gray-300 select-none">
                            Signatory {field.signer_index + 1}
                        </span>
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                onDeleteField(field.id);
                            }}
                            className="absolute -top-2 -right-2 w-5 h-5 bg-red-500 text-white rounded-full text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600"
                        >
                            ×
                        </button>
                    </div>
                );
            })}
        </div>
    );
}