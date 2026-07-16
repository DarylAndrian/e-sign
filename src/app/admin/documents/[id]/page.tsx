"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import { InlineAlert, PageError, PageLoading, Spinner } from "@/components/Feedback";
import { friendlyError, requestJson } from "@/lib/client";

interface SignField {
    id?: string;
    page_number: number;
    x: number;
    y: number;
    width: number;
    height: number;
    signer_index: number;
    is_locked?: boolean;
}

interface SigningLink {
    id: string;
    signatory_name: string;
    signatory_email: string | null;
    signer_index: number;
    status: string;
    signed_at: string | null;
    password?: string;
    created_at: string;
    expires_at: string | null;
    is_expired?: boolean;
}

interface DocData {
    id: string;
    title: string;
    status: string;
    signatory_count: number;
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
    const [loadError, setLoadError] = useState("");
    const [pdfPages, setPdfPages] = useState<PdfPage[]>([]);
    const [pdfError, setPdfError] = useState("");
    const [drawingField, setDrawingField] = useState<SignField | null>(null);
    const [isDrawing, setIsDrawing] = useState(false);
    const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null);
    const [signerIndex, setSignerIndex] = useState(1);
    const [hasAutoSelectedSigner, setHasAutoSelectedSigner] = useState(false);
    const [signatoryName, setSignatoryName] = useState("");
    const [signatoryCount, setSignatoryCount] = useState(1);
    const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const fieldSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [fieldsSaving, setFieldsSaving] = useState(false);
    const [fieldsSaved, setFieldsSaved] = useState(false);
    const [fieldsError, setFieldsError] = useState("");
    const [signatorySaving, setSignatorySaving] = useState(false);
    const [signatoryError, setSignatoryError] = useState("");
    const [createdLink, setCreatedLink] = useState<SigningLink & { password: string } | null>(null);
    const [showLinkModal, setShowLinkModal] = useState(false);
    const [copiedField, setCopiedField] = useState<string | null>(null);
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [linkCreating, setLinkCreating] = useState(false);
    const [expiringLinkId, setExpiringLinkId] = useState<string | null>(null);
    const [linkError, setLinkError] = useState("");
    const [copyError, setCopyError] = useState("");
    const canvasRefs = useRef<Map<number, HTMLCanvasElement>>(new Map());
    const containerRefs = useRef<Map<number, HTMLDivElement>>(new Map());
    const fieldsModifiedByUserRef = useRef(false);

    const fetchDoc = useCallback(async () => {
        setLoadError("");
        try {
            const data = await requestJson<DocData>(`/api/documents/${docId}`);
            setDoc(data);
            setSignatoryCount(Math.max(data.signatory_count || 1, 1));
        } catch (error) {
            setLoadError(friendlyError(error, "We couldn't load this document."));
        } finally {
            setLoading(false);
        }
    }, [docId]);

    useEffect(() => {
        fetchDoc();
    }, [fetchDoc]);

    // Auto-select the first signer index that doesn't have an active link
    useEffect(() => {
        if (!doc || hasAutoSelectedSigner) return;

        const isLocked = (index: number) =>
            doc.links.some(
                (l) => l.signer_index === index && l.status === "pending" && !l.is_expired
            );

        // If the current signerIndex is locked, find the first unlocked one
        if (isLocked(signerIndex)) {
            const count = Math.max(signatoryCount, 1);
            for (let i = 1; i <= count; i++) {
                if (!isLocked(i)) {
                    setSignerIndex(i);
                    break;
                }
            }
        }
        setHasAutoSelectedSigner(true);
    }, [doc, signerIndex, signatoryCount, hasAutoSelectedSigner]);

    const originalPdfPath = doc?.original_pdf_path;

    // Load PDF and get page dimensions
    useEffect(() => {
        if (!originalPdfPath) return;

        const loadPdf = async () => {
            setPdfError("");
            setPdfPages([]);
            try {
                const pdfjsLib = await import("pdfjs-dist");
                pdfjsLib.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;
                const pdf = await pdfjsLib.getDocument({ url: `/api/uploads/${originalPdfPath}` }).promise;
                const pages: PdfPage[] = [];
                for (let i = 1; i <= pdf.numPages; i++) {
                    const page = await pdf.getPage(i);
                    const viewport = page.getViewport({ scale: 1 });
                    pages.push({ pageNumber: i, width: viewport.width, height: viewport.height });
                }
                setPdfPages(pages);
            } catch {
                setPdfError("We couldn't load this PDF. Please try again.");
            }
        };

        loadPdf();
    }, [originalPdfPath]);

    // Render PDF pages on canvas
    useEffect(() => {
        if (!doc || pdfPages.length === 0) return;

        const renderPages = async () => {
            try {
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
                    const ctx = canvas.getContext("2d");
                    if (!ctx) throw new Error("Canvas is unavailable");
                    await page.render({ canvasContext: ctx, viewport, canvas } as unknown as Parameters<typeof page.render>[0]).promise;
                }
            } catch {
                setPdfError("We couldn't display this PDF. Please try again.");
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

    // Check if a signer index has an active (non-expired, non-signed) link
    const isSignerIndexLocked = (index: number) => {
        if (!doc) return false;
        return doc.links.some(
            (l) => l.signer_index === index && l.status === "pending" && !l.is_expired
        );
    };

    const handleMouseDown = (e: React.MouseEvent, pageNumber: number) => {
        if (doc?.status === "signed") return;
        if (isSignerIndexLocked(signerIndex)) return;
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
            fieldsModifiedByUserRef.current = true;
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
        const field = doc?.fields[index];
        if (field?.is_locked) return;
        fieldsModifiedByUserRef.current = true;
        setDoc((prev) => {
            if (!prev) return prev;
            return {
                ...prev,
                fields: prev.fields.filter((_, i) => i !== index),
            };
        });
    };

    const saveFields = useCallback(async (fields: SignField[]) => {
        setFieldsSaving(true);
        setFieldsSaved(false);
        setFieldsError("");
        try {
            await requestJson(`/api/documents/${docId}/fields`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ fields }),
            });
            setFieldsSaved(true);
            setTimeout(() => setFieldsSaved(false), 2000);
            await fetchDoc();
        } catch (error) {
            setFieldsError(friendlyError(error, "We couldn't save your field changes."));
        } finally {
            setFieldsSaving(false);
        }
    }, [docId, fetchDoc]);

    // Auto-save fields when they change (debounced)
    useEffect(() => {
        if (!doc) return;
        // Only save if fields were modified by the user (not on initial load or server refetch)
        if (!fieldsModifiedByUserRef.current) return;

        if (fieldSaveTimeoutRef.current) {
            clearTimeout(fieldSaveTimeoutRef.current);
        }
        fieldSaveTimeoutRef.current = setTimeout(() => {
            fieldsModifiedByUserRef.current = false;
            saveFields(doc.fields);
        }, 1000);

        return () => {
            if (fieldSaveTimeoutRef.current) {
                clearTimeout(fieldSaveTimeoutRef.current);
            }
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [doc?.fields]);

    const saveSignatoryCount = useCallback(async (count: number) => {
        setSignatorySaving(true);
        setSignatoryError("");
        try {
            await requestJson(`/api/documents/${docId}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ signatory_count: count }),
            });
            await fetchDoc();
        } catch (error) {
            setSignatoryError(friendlyError(error, "We couldn't save the number of signatories."));
        } finally {
            setSignatorySaving(false);
        }
    }, [docId, fetchDoc]);

    // Debounced auto-save when signatoryCount changes
    useEffect(() => {
        if (!doc) return;
        if (signatoryCount === doc.signatory_count) return;
        if (signatoryCount < 1) return;

        if (saveTimeoutRef.current) {
            clearTimeout(saveTimeoutRef.current);
        }
        saveTimeoutRef.current = setTimeout(() => {
            saveSignatoryCount(signatoryCount);
        }, 500);

        return () => {
            if (saveTimeoutRef.current) {
                clearTimeout(saveTimeoutRef.current);
            }
        };
    }, [signatoryCount, doc, saveSignatoryCount]);

    const generateAutoPassword = () => {
        const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%&*";
        let result = "";
        for (let i = 0; i < 16; i++) {
            result += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        setPassword(result);
        setShowPassword(true);
    };

    const createSigningLink = async () => {
        if (!signatoryName.trim()) {
            setLinkError("Enter a signatory name before creating a link.");
            return;
        }

        setLinkCreating(true);
        setLinkError("");
        try {
            const data = await requestJson<SigningLink & { password: string }>(`/api/documents/${docId}/links`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ signatory_name: signatoryName, signer_index: signerIndex, password: password || undefined }),
            });
            setCreatedLink(data);
            setShowLinkModal(true);
            setSignatoryName("");
            setPassword("");
            setShowPassword(false);
            await fetchDoc();
        } catch (error) {
            setLinkError(friendlyError(error, "We couldn't create the signing link."));
        } finally {
            setLinkCreating(false);
        }
    };

    const expireLink = async (linkId: string) => {
        if (!confirm("This will expire the signing link and unlock the fields for this signatory. Continue?")) return;
        setExpiringLinkId(linkId);
        setLinkError("");
        try {
            await requestJson(`/api/documents/${docId}/links/${linkId}`, { method: "PATCH" });
            await fetchDoc();
        } catch (error) {
            setLinkError(friendlyError(error, "We couldn't cancel the signing link."));
        } finally {
            setExpiringLinkId(null);
        }
    };

    const copyToClipboard = async (text: string, field: string) => {
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            // Fallback for non-secure contexts
            const textArea = document.createElement("textarea");
            textArea.value = text;
            textArea.style.position = "fixed";
            textArea.style.left = "-9999px";
            document.body.appendChild(textArea);
            textArea.select();
            try {
                if (!document.execCommand("copy")) throw new Error("Copy unavailable");
            } catch {
                setCopyError("We couldn't copy that value. Select and copy it manually.");
                document.body.removeChild(textArea);
                return;
            }
            document.body.removeChild(textArea);
        }
        setCopiedField(field);
        setCopyError("");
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
        return <div className="w-full px-6 py-8"><PageLoading label="Loading document…" /></div>;
    }

    if (loadError) {
        return <div className="w-full px-6 py-8"><PageError title="We couldn't load this document" message={loadError} onRetry={() => { setLoading(true); fetchDoc(); }} action={<Link href="/admin" className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium dark:border-gray-600">Dashboard</Link>} /></div>;
    }

    if (!doc) {
        return (
            <div className="w-full px-6 py-8">
                <div className="flex flex-col items-center justify-center py-16 gap-4">
                    <svg className="h-16 w-16 text-gray-300 dark:text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span className="text-gray-500 dark:text-gray-400 text-lg font-medium">Document not found</span>
                    <Link href="/" className="px-6 py-2 bg-blue-600 text-white rounded-md text-sm font-medium hover:bg-blue-700 transition-colors">
                        ← Home
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="w-full px-6 py-8">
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
                                <label className="text-sm text-gray-600 dark:text-gray-400">Assign to Signatory #:</label>
                                <select
                                    value={signerIndex}
                                    onChange={(e) => setSignerIndex(parseInt(e.target.value))}
                                    className="px-2 py-1 border border-gray-300 dark:border-gray-600 rounded text-sm text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700"
                                >
                                    {Array.from({ length: Math.max(signatoryCount, 1) }, (_, i) => (
                                        <option key={i + 1} value={i + 1}>
                                            #{i + 1}{isSignerIndexLocked(i + 1) ? " 🔒" : ""}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
                            Click and drag on the PDF to draw a rectangle for the signature area. Set the signatory index before drawing.
                            {isSignerIndexLocked(signerIndex) && (
                                <span className="text-amber-600 dark:text-amber-400 ml-1">
                                    ⚠️ This signatory has an active signing link. Expire the link first to edit fields.
                                </span>
                            )}
                        </p>

                        {pdfError ? (
                            <InlineAlert message={pdfError} onRetry={() => { setPdfError(""); setPdfPages([]); fetchDoc(); }} className="mb-4" />
                        ) : pdfPages.length === 0 ? (
                            <PageLoading label="Loading PDF preview…" />
                        ) : null}

                        <div className="space-y-6">
                            {pdfPages.map((page) => (
                                <div key={page.pageNumber} className="relative">
                                    <div className="text-xs text-gray-400 dark:text-gray-500 mb-1">Page {page.pageNumber}</div>
                                    <div
                                        ref={(el) => {
                                            if (el) containerRefs.current.set(page.pageNumber, el);
                                        }}
                                        className="relative inline-block w-full border border-gray-200 dark:border-gray-600"
                                        style={{ cursor: doc.status !== "signed" && !isSignerIndexLocked(signerIndex) ? "crosshair" : "default" }}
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
                                                        opacity: field.is_locked ? 0.7 : 1,
                                                    }}
                                                    title={`Signatory #${field.signer_index}${field.is_locked ? " (locked)" : ""} — Click × to remove`}
                                                >
                                                    <span className="text-xs font-bold opacity-60">
                                                        #{field.signer_index}{field.is_locked ? " 🔒" : ""}
                                                    </span>
                                                    {doc.status !== "signed" && !field.is_locked && (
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
                    {/* Signatory Count */}
                    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
                        <h3 className="font-semibold text-gray-800 dark:text-gray-200 mb-3">Signatory Setup</h3>
                        <div className="flex items-center gap-2">
                            <label className="text-sm text-gray-600 dark:text-gray-400 whitespace-nowrap">Number of Signatories:</label>
                            <input
                                type="number"
                                min={1}
                                max={20}
                                value={signatoryCount}
                                onChange={(e) => {
                                    const val = parseInt(e.target.value);
                                    if (isNaN(val) || val < 1) {
                                        setSignatoryCount(1);
                                    } else if (val > 20) {
                                        setSignatoryCount(20);
                                    } else {
                                        setSignatoryCount(val);
                                    }
                                }}
                                className="w-20 px-2 py-1 border border-gray-300 dark:border-gray-600 rounded text-sm text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700"
                            />
                        </div>
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                            {signatorySaving ? "Saving signatory count…" : "Set how many people need to sign this document. Auto-saved on change."}
                        </p>
                        {signatoryError && <InlineAlert message={signatoryError} onRetry={() => saveSignatoryCount(signatoryCount)} className="mt-3" />}
                    </div>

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
                                                Signatory #{f.signer_index}
                                            </span>
                                            {` — Page ${f.page_number}`}
                                            {f.is_locked && (
                                                <span className="ml-1 text-xs text-amber-600 dark:text-amber-400">🔒</span>
                                            )}
                                        </span>
                                        {doc.status !== "signed" && !f.is_locked && (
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
                            <div className="mt-3 flex items-center justify-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                                {fieldsSaving ? (
                                    <>
                                        <Spinner className="h-4 w-4" /> Saving fields…
                                    </>
                                ) : fieldsError ? (
                                    <button type="button" onClick={() => saveFields(doc.fields)} className="text-red-600 underline underline-offset-2 dark:text-red-400">Couldn&apos;t save fields — Retry</button>
                                ) : fieldsSaved ? (
                                    <span className="text-green-600 dark:text-green-400">✓ Fields auto-saved</span>
                                ) : (
                                    <span>Fields auto-save on change</span>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Create Signing Link */}
                    {doc.status !== "signed" && (
                        <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
                            <h3 className="font-semibold text-gray-800 dark:text-gray-200 mb-3">Create Signing Link</h3>
                            <div className="space-y-3">
                                <div>
                                    <label className="text-sm text-gray-600 dark:text-gray-400">Signatory Name</label>
                                    <input
                                        type="text"
                                        value={signatoryName}
                                        onChange={(e) => setSignatoryName(e.target.value)}
                                        placeholder="e.g., John Doe"
                                        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md text-sm text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700"
                                    />
                                </div>
                                <div>
                                    <label className="text-sm text-gray-600 dark:text-gray-400">Signatory Index</label>
                                    <select
                                        value={signerIndex}
                                        onChange={(e) => setSignerIndex(parseInt(e.target.value))}
                                        className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md text-sm text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700"
                                    >
                                        {Array.from({ length: Math.max(signatoryCount, 1) }, (_, i) => (
                                            <option key={i + 1} value={i + 1} disabled={isSignerIndexLocked(i + 1)}>
                                                Signatory #{i + 1}{isSignerIndexLocked(i + 1) ? " (link active)" : ""}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-sm text-gray-600 dark:text-gray-400">Password</label>
                                    <div className="flex gap-2">
                                        <div className="relative flex-1">
                                            <input
                                                type={showPassword ? "text" : "password"}
                                                value={password}
                                                onChange={(e) => setPassword(e.target.value)}
                                                placeholder="Enter password or auto-generate"
                                                className="w-full px-3 py-2 pr-10 border border-gray-300 dark:border-gray-600 rounded-md text-sm text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => setShowPassword(!showPassword)}
                                                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                                            >
                                                {showPassword ? (
                                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                                                    </svg>
                                                ) : (
                                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                                                    </svg>
                                                )}
                                            </button>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={generateAutoPassword}
                                            className="px-3 py-2 bg-amber-500 text-white rounded-md text-sm hover:bg-amber-600 whitespace-nowrap"
                                            title="Auto-generate a secure password"
                                        >
                                            🔑 Auto
                                        </button>
                                    </div>
                                    <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                                        Leave empty to auto-generate. Or type your own password.
                                    </p>
                                </div>
                                <button
                                    onClick={createSigningLink}
                                    disabled={isSignerIndexLocked(signerIndex) || linkCreating}
                                    className="w-full px-3 py-2 bg-green-600 text-white rounded-md text-sm hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {linkCreating ? "Creating link…" : isSignerIndexLocked(signerIndex) ? "Link Already Active" : "Generate Link"}
                                </button>
                                {linkError && <InlineAlert message={linkError} onRetry={linkError.startsWith("Enter") ? undefined : createSigningLink} />}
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
                                        <div className="flex items-center justify-between">
                                            <div>
                                                <div className="font-medium text-gray-800 dark:text-gray-200">
                                                    {link.signatory_name}
                                                    <span className="ml-2 text-xs text-gray-400">#{link.signer_index}</span>
                                                </div>
                                                <div className="text-gray-500 dark:text-gray-400 text-xs mt-1">
                                                    Status:{" "}
                                                    <span
                                                        className={
                                                            link.is_expired
                                                                ? "text-red-600 dark:text-red-400 font-medium"
                                                                : link.status === "signed"
                                                                    ? "text-green-600 dark:text-green-400 font-medium"
                                                                    : "text-amber-600 dark:text-amber-400"
                                                        }
                                                    >
                                                        {link.is_expired ? "expired" : link.status}
                                                    </span>
                                                </div>
                                                {link.signed_at && (
                                                    <div className="text-gray-400 dark:text-gray-500 text-xs">
                                                        Signed: {new Date(link.signed_at).toLocaleString()}
                                                    </div>
                                                )}
                                            </div>
                                            {doc.status !== "signed" && link.status === "pending" && !link.is_expired && (
                                                <button
                                                    onClick={() => expireLink(link.id)}
                                                    disabled={expiringLinkId === link.id}
                                                    className="px-2 py-1 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 rounded border border-red-300 dark:border-red-700"
                                                    title="Expire this signing link (cancel it) and unlock fields for editing"
                                                >
                                                    {expiringLinkId === link.id ? "Cancelling…" : "✕ Cancel"}
                                                </button>
                                            )}
                                        </div>
                                        <div className="mt-2 flex flex-col gap-1">
                                            {!link.is_expired && link.status === "pending" && (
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
                                            )}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                    {copyError && <InlineAlert message={copyError} className="mt-4" />}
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
                                <label className="text-sm text-gray-600 dark:text-gray-400">Signatory</label>
                                <p className="font-medium text-gray-800 dark:text-gray-200">{createdLink.signatory_name}</p>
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
