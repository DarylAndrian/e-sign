"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";

interface SignField {
    id?: string;
    page_number: number;
    x: number;
    y: number;
    width: number;
    height: number;
    signer_index: number;
}

interface SigningLink {
    id: string;
    signer_name: string;
    signer_email: string;
    status: string;
    signed_at: string | null;
    password?: string;
    created_at: string;
}

interface DocData {
    id: string;
    title: string;
    status: string;
    original_pdf_path: string;
    signed_pdf_path: string | null;
    fields: SignField[];
    links: SigningLink[];
}

interface PdfPage {
    pageNumber: number;
    width: number;
    height: number;
}

export default function DocumentDetail() {
    const params = useParams();
    const docId = params.id as string;
    const [doc, setDoc] = useState<DocData | null>(null);
    const [loading, setLoading] = useState(true);
    const [pdfPages, setPdfPages] = useState<PdfPage[]>([]);
    const [drawingField, setDrawingField] = useState<SignField | null>(null);
    const [isDrawing, setIsDrawing] = useState(false);
    const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null);
    const [signerIndex, setSignerIndex] = useState(0);
    const [signerName, setSignerName] = useState("");
    const [createdLink, setCreatedLink] = useState<SigningLink & { password: string } | null>(null);
    const [showLinkModal, setShowLinkModal] = useState(false);
    const [copiedField, setCopiedField] = useState<string | null>(null);
    const canvasRefs = useRef<Map<number, HTMLCanvasElement>>(new Map());
    const containerRefs = useRef<Map<number, HTMLDivElement>>(new Map());

    const fetchDoc = useCallback(async () => {
        const res = await fetch(`/api/documents/${docId}`);
        if (res.ok) {
            const data = await res.json();
            setDoc(data);
        }
        setLoading(false);
    }, [docId]);

    useEffect(() => {
        fetchDoc();
    }, [fetchDoc]);

    // Load PDF and get page dimensions
    useEffect(() => {
        if (!doc) return;

        const loadPdf = async () => {
            const pdfjsLib = await import("pdfjs-dist");
            pdfjsLib.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

            const pdf = await pdfjsLib.getDocument({ url: `/api/uploads/${doc.original_pdf_path}` }).promise;
            const pages: PdfPage[] = [];
            for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const viewport = page.getViewport({ scale: 1 });
                pages.push({ pageNumber: i, width: viewport.width, height: viewport.height });
            }
            setPdfPages(pages);
        };

        loadPdf();
    }, [doc?.original_pdf_path]);

    // Render PDF pages on canvas
    useEffect(() => {
        if (!doc || pdfPages.length === 0) return;

        const renderPages = async () => {
            const pdfjsLib = await import("pdfjs-dist");
            pdfjsLib.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

            const pdf = await pdfjsLib.getDocument({ url: `/api/uploads/${doc.original_pdf_path}` }).promise;

            for (const pageInfo of pdfPages) {
                const canvas = canvasRefs.current.get(pageInfo.pageNumber);
                if (!canvas) continue;

                const page = await pdf.getPage(pageInfo.pageNumber);
                const container = containerRefs.current.get(pageInfo.pageNumber);
                const containerWidth = container?.clientWidth || 800;
                const scale = containerWidth / pageInfo.width;
                const viewport = page.getViewport({ scale });

                canvas.width = viewport.width;
                canvas.height = viewport.height;

                const ctx = canvas.getContext("2d")!;
                await page.render({ canvasContext: ctx, viewport, canvas } as unknown as Parameters<typeof page.render>[0]).promise;
            }
        };

        renderPages();
    }, [doc, pdfPages]);

    const getRelativePosition = (e: React.MouseEvent, pageNumber: number) => {
        const canvas = canvasRefs.current.get(pageNumber);
        if (!canvas) return { x: 0, y: 0 };
        const rect = canvas.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        return { x, y };
    };

    const handleMouseDown = (e: React.MouseEvent, pageNumber: number) => {
        if (doc?.status === "signed") return;
        const pos = getRelativePosition(e, pageNumber);
        setDrawStart(pos);
        setIsDrawing(true);
        setDrawingField({
            page_number: pageNumber,
            x: pos.x,
            y: pos.y,
            width: 0,
            height: 0,
            signer_index: signerIndex,
        });
    };

    const handleMouseMove = (e: React.MouseEvent, pageNumber: number) => {
        if (!isDrawing || !drawStart) return;
        const pos = getRelativePosition(e, pageNumber);
        const x = Math.min(drawStart.x, pos.x);
        const y = Math.min(drawStart.y, pos.y);
        const width = Math.abs(pos.x - drawStart.x);
        const height = Math.abs(pos.y - drawStart.y);
        setDrawingField({
            page_number: pageNumber,
            x,
            y,
            width,
            height,
            signer_index: signerIndex,
        });
    };

    const handleMouseUp = () => {
        if (!isDrawing || !drawingField) return;
        setIsDrawing(false);
        setDrawStart(null);

        // Only add if the rectangle is big enough
        if (drawingField.width > 1 && drawingField.height > 1) {
            setDoc((prev) => {
                if (!prev) return prev;
                return {
                    ...prev,
                    fields: [...prev.fields, drawingField],
                };
            });
        }
        setDrawingField(null);
    };

    const removeField = (index: number) => {
        setDoc((prev) => {
            if (!prev) return prev;
            return {
                ...prev,
                fields: prev.fields.filter((_, i) => i !== index),
            };
        });
    };

    const saveFields = async () => {
        if (!doc) return;
        const res = await fetch(`/api/documents/${docId}/fields`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ fields: doc.fields }),
        });
        if (res.ok) {
            alert("Sign fields saved!");
            fetchDoc();
        }
    };

    const createSigningLink = async () => {
        const res = await fetch(`/api/documents/${docId}/links`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ signer_name: signerName || "Signer" }),
        });
        if (res.ok) {
            const data = await res.json();
            setCreatedLink(data);
            setShowLinkModal(true);
            setSignerName("");
            setSignerIndex((i) => i + 1);
            fetchDoc();
        }
    };

    const copyToClipboard = (text: string, field: string) => {
        navigator.clipboard.writeText(text);
        setCopiedField(field);
        setTimeout(() => setCopiedField(null), 2000);
    };

    const getSignerColor = (index: number) => {
        const colors = [
            "rgba(59, 130, 246, 0.3)",  // blue
            "rgba(16, 185, 129, 0.3)",   // green
            "rgba(245, 158, 11, 0.3)",   // amber
            "rgba(239, 68, 68, 0.3)",    // red
            "rgba(139, 92, 246, 0.3)",   // violet
        ];
        return colors[index % colors.length];
    };

    const getSignerBorderColor = (index: number) => {
        const colors = [
            "rgb(59, 130, 246)",  // blue
            "rgb(16, 185, 129)",   // green
            "rgb(245, 158, 11)",   // amber
            "rgb(239, 68, 68)",    // red
            "rgb(139, 92, 246)",   // violet
        ];
        return colors[index % colors.length];
    };

    if (loading) {
        return <div className="max-w-5xl mx-auto px-4 py-8 text-gray-500 dark:text-gray-400">Loading...</div>;
    }

    if (!doc) {
        return <div className="max-w-5xl mx-auto px-4 py-8 text-gray-500 dark:text-gray-400">Document not found</div>;
    }

    return (
        <div className="max-w-6xl mx-auto px-4 py-8">
            <div className="flex items-center gap-2 mb-2">
                <Link href="/admin" className="text-blue-600 dark:text-blue-400 hover:underline text-sm">
                    ← Dashboard
                </Link>
            </div>

            <div className="flex items-center justify-between mb-6">
                <div>
                    <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{doc.title}</h1>
                    <span className="text-sm text-gray-500 dark:text-gray-400">Status: {doc.status}</span>
                </div>
                <div className="flex items-center gap-2">
                    <a
                        href={`/api/uploads/${doc.original_pdf_path}`}
                        target="_blank"
                        className="px-3 py-1.5 text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-md border border-gray-200 dark:border-gray-600"
                    >
                        View Original PDF
                    </a>
                    {doc.signed_pdf_path && (
                        <a
                            href={`/api/uploads/${doc.signed_pdf_path}`}
                            target="_blank"
                            className="px-3 py-1.5 text-sm text-green-600 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-900/30 rounded-md border border-green-300 dark:border-green-700"
                        >
                            View Signed PDF
                        </a>
                    )}
                    <ThemeToggle />
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* PDF Viewer Column */}
                <div className="lg:col-span-2 space-y-4">
                    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
                        <div className="flex items-center justify-between mb-3">
                            <h2 className="font-semibold text-gray-800 dark:text-gray-200">PDF Preview — Draw Signature Areas</h2>
                            <div className="flex items-center gap-2">
                                <label className="text-sm text-gray-600 dark:text-gray-400">Assign to Signer #:</label>
                                <input
                                    type="number"
                                    min={0}
                                    value={signerIndex}
                                    onChange={(e) => setSignerIndex(parseInt(e.target.value) || 0)}
                                    className="w-16 px-2 py-1 border border-gray-300 dark:border-gray-600 rounded text-sm text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700"
                                />
                            </div>
                        </div>
                        <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
                            Click and drag on the PDF to draw a rectangle for the signature area. Set the signer index before drawing.
                        </p>

                        <div className="space-y-6">
                            {pdfPages.map((page) => (
                                <div key={page.pageNumber} className="relative">
                                    <div className="text-xs text-gray-400 dark:text-gray-500 mb-1">Page {page.pageNumber}</div>
                                    <div
                                        ref={(el) => {
                                            if (el) containerRefs.current.set(page.pageNumber, el);
                                        }}
                                        className="relative inline-block w-full border border-gray-200 dark:border-gray-600"
                                        style={{ cursor: doc.status !== "signed" ? "crosshair" : "default" }}
                                    >
                                        <canvas
                                            ref={(el) => {
                                                if (el) canvasRefs.current.set(page.pageNumber, el);
                                            }}
                                            className="w-full"
                                            onMouseDown={(e) => handleMouseDown(e, page.pageNumber)}
                                            onMouseMove={(e) => handleMouseMove(e, page.pageNumber)}
                                            onMouseUp={handleMouseUp}
                                            onMouseLeave={handleMouseUp}
                                        />

                                        {/* Render saved fields */}
                                        {doc.fields
                                            .filter((f) => f.page_number === page.pageNumber)
                                            .map((field, i) => (
                                                <div
                                                    key={i}
                                                    className="absolute border-2 flex items-center justify-center cursor-pointer group"
                                                    style={{
                                                        left: `${field.x}%`,
                                                        top: `${field.y}%`,
                                                        width: `${field.width}%`,
                                                        height: `${field.height}%`,
                                                        backgroundColor: getSignerColor(field.signer_index),
                                                        borderColor: getSignerBorderColor(field.signer_index),
                                                    }}
                                                    title={`Signer #${field.signer_index} — Click X to remove`}
                                                >
                                                    <span className="text-xs font-bold opacity-60">
                                                        #{field.signer_index}
                                                    </span>
                                                    {doc.status !== "signed" && (
                                                        <button
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                const globalIndex = doc.fields.indexOf(field);
                                                                removeField(globalIndex);
                                                            }}
                                                            className="absolute -top-2 -right-2 w-5 h-5 bg-red-500 text-white rounded-full text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                                                        >
                                                            ×
                                                        </button>
                                                    )}
                                                </div>
                                            ))}

                                        {/* Render current drawing */}
                                        {drawingField && drawingField.page_number === page.pageNumber && (
                                            <div
                                                className="absolute border-2 border-dashed pointer-events-none"
                                                style={{
                                                    left: `${drawingField.x}%`,
                                                    top: `${drawingField.y}%`,
                                                    width: `${drawingField.width}%`,
                                                    height: `${drawingField.height}%`,
                                                    backgroundColor: getSignerColor(signerIndex),
                                                    borderColor: getSignerBorderColor(signerIndex),
                                                }}
                                            />
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Sidebar */}
                <div className="space-y-4">
                    {/* Sign Fields */}
                    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
                        <h3 className="font-semibold text-gray-800 dark:text-gray-200 mb-3">
                            Sign Fields ({doc.fields.length})
                        </h3>
                        {doc.fields.length === 0 ? (
                            <p className="text-sm text-gray-500 dark:text-gray-400">No fields drawn yet.</p>
                        ) : (
                            <ul className="space-y-2 text-sm">
                                {doc.fields.map((f, i) => (
                                    <li key={i} className="flex items-center justify-between p-2 bg-gray-50 dark:bg-gray-700 rounded">
                                        <span>
                                            <span className="font-medium" style={{ color: getSignerBorderColor(f.signer_index) }}>
                                                Signer #{f.signer_index}
                                            </span>
                                            {` — Page ${f.page_number}`}
                                        </span>
                                        {doc.status !== "signed" && (
                                            <button
                                                onClick={() => removeField(i)}
                                                className="text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                                            >
                                                ×
                                            </button>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                        {doc.status !== "signed" && doc.fields.length > 0 && (
                            <button
                                onClick={saveFields}
                                className="mt-3 w-full px-3 py-2 bg-blue-600 text-white rounded-md text-sm hover:bg-blue-700"
                            >
                                Save Fields
                            </button>
                        )}
                    </div>

                    {/* Create Signing Link */}
                    {doc.status !== "signed" && (
                        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
                            <h3 className="font-semibold text-gray-800 dark:text-gray-200 mb-3">Create Signing Link</h3>
                            <div className="space-y-3">
                                <div>
                                    <label className="text-sm text-gray-600 dark:text-gray-400">Signer Name</label>
                                    <input
                                        type="text"
                                        value={signerName}
                                        onChange={(e) => setSignerName(e.target.value)}
                                        placeholder="e.g., John Doe"
                                        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md text-sm text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700"
                                    />
                                </div>
                                <div>
                                    <label className="text-sm text-gray-600 dark:text-gray-400">Signer Index (matches field assignment)</label>
                                    <input
                                        type="number"
                                        min={0}
                                        value={signerIndex}
                                        onChange={(e) => setSignerIndex(parseInt(e.target.value) || 0)}
                                        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md text-sm text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700"
                                    />
                                </div>
                                <button
                                    onClick={createSigningLink}
                                    className="w-full px-3 py-2 bg-green-600 text-white rounded-md text-sm hover:bg-green-700"
                                >
                                    Generate Link
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Signing Links */}
                    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
                        <h3 className="font-semibold text-gray-800 dark:text-gray-200 mb-3">
                            Signing Links ({doc.links.length})
                        </h3>
                        {doc.links.length === 0 ? (
                            <p className="text-sm text-gray-500 dark:text-gray-400">No links created yet.</p>
                        ) : (
                            <ul className="space-y-3">
                                {doc.links.map((link) => (
                                    <li key={link.id} className="p-3 bg-gray-50 dark:bg-gray-700 rounded text-sm">
                                        <div className="font-medium text-gray-800 dark:text-gray-200">{link.signer_name}</div>
                                        <div className="text-gray-500 dark:text-gray-400 text-xs mt-1">
                                            Status:{" "}
                                            <span
                                                className={
                                                    link.status === "signed"
                                                        ? "text-green-600 dark:text-green-400 font-medium"
                                                        : "text-amber-600 dark:text-amber-400"
                                                }
                                            >
                                                {link.status}
                                            </span>
                                        </div>
                                        {link.signed_at && (
                                            <div className="text-gray-400 dark:text-gray-500 text-xs">
                                                Signed: {new Date(link.signed_at).toLocaleString()}
                                            </div>
                                        )}
                                        <div className="mt-2 flex flex-col gap-1">
                                            <button
                                                onClick={() =>
                                                    copyToClipboard(
                                                        `${window.location.origin}/sign/${link.id}`,
                                                        `link-${link.id}`
                                                    )
                                                }
                                                className="text-blue-600 dark:text-blue-400 hover:underline text-xs text-left"
                                            >
                                                {copiedField === `link-${link.id}`
                                                    ? "✓ Copied!"
                                                    : "Copy signing link"}
                                            </button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
            </div>

            {/* Link Created Modal */}
            {showLinkModal && createdLink && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
                    <div className="bg-white dark:bg-gray-800 rounded-lg p-6 max-w-md w-full mx-4">
                        <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">
                            Signing Link Created
                        </h3>
                        <div className="space-y-3">
                            <div>
                                <label className="text-sm text-gray-600 dark:text-gray-400">Signer</label>
                                <p className="font-medium text-gray-800 dark:text-gray-200">{createdLink.signer_name}</p>
                            </div>
                            <div>
                                <label className="text-sm text-gray-600 dark:text-gray-400">Signing Link</label>
                                <div className="flex items-center gap-2">
                                    <input
                                        readOnly
                                        value={`${window.location.origin}/sign/${createdLink.id}`}
                                        className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded text-sm bg-gray-50 dark:bg-gray-700 text-gray-800 dark:text-gray-200"
                                    />
                                    <button
                                        onClick={() =>
                                            copyToClipboard(
                                                `${window.location.origin}/sign/${createdLink.id}`,
                                                "modal-link"
                                            )
                                        }
                                        className="px-3 py-2 bg-blue-600 text-white rounded text-sm"
                                    >
                                        {copiedField === "modal-link" ? "✓" : "Copy"}
                                    </button>
                                </div>
                            </div>
                            <div>
                                <label className="text-sm text-gray-600 dark:text-gray-400">Password</label>
                                <div className="flex items-center gap-2">
                                    <input
                                        readOnly
                                        value={createdLink.password}
                                        className="flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded text-sm bg-gray-50 dark:bg-gray-700 font-mono text-gray-800 dark:text-gray-200"
                                    />
                                    <button
                                        onClick={() => copyToClipboard(createdLink.password, "modal-pw")}
                                        className="px-3 py-2 bg-blue-600 text-white rounded text-sm"
                                    >
                                        {copiedField === "modal-pw" ? "✓" : "Copy"}
                                    </button>
                                </div>
                            </div>
                        </div>
                        <button
                            onClick={() => {
                                setShowLinkModal(false);
                                setCreatedLink(null);
                            }}
                            className="mt-6 w-full px-4 py-2 bg-gray-200 dark:bg-gray-600 text-gray-800 dark:text-gray-200 rounded-md hover:bg-gray-300 dark:hover:bg-gray-500"
                        >
                            Close
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}