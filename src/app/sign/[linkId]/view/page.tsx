"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Logo } from "@/components/Logo";

interface SignField {
    id: string;
    page_number: number;
    x: number;
    y: number;
    width: number;
    height: number;
    signer_index: number;
}

interface DocInfo {
    id: string;
    title: string;
    status: string;
    signed_pdf_path: string | null;
}

interface VerifyData {
    verified: boolean;
    document: DocInfo;
    signatory_name: string;
    signer_index: number;
    status: string;
    signed_at: string | null;
    fields: SignField[];
}

export default function SignViewPage() {
    const params = useParams();
    const router = useRouter();
    const linkId = params.linkId as string;

    const [data, setData] = useState<VerifyData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [showSignatureModal, setShowSignatureModal] = useState(false);
    const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<"draw" | "upload">("draw");
    const [submitting, setSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);

    const canvasRef = useRef<HTMLCanvasElement>(null);
    const isDrawingRef = useRef(false);
    const lastPosRef = useRef({ x: 0, y: 0 });
    const pdfCanvasRefs = useRef<Map<number, HTMLCanvasElement>>(new Map());
    const pdfContainerRefs = useRef<Map<number, HTMLDivElement>>(new Map());
    const [pdfPages, setPdfPages] = useState<{ pageNumber: number; width: number; height: number }[]>([]);
    const [pdfReady, setPdfReady] = useState(false);
    const renderTaskRef = useRef<any[]>([]);

    // Verify and load document
    useEffect(() => {
        const password = sessionStorage.getItem(`sign_verified_${linkId}`);
        if (!password) {
            router.push(`/sign/${linkId}`);
            return;
        }

        const verify = async () => {
            const res = await fetch(`/api/sign/${linkId}/verify`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ password }),
            });

            if (res.ok) {
                const result = await res.json();
                setData(result);
            } else {
                const err = await res.json();
                setError(err.error || "Verification failed");
            }
            setLoading(false);
        };

        verify();
    }, [linkId, router]);

    // Load PDF and get page dimensions
    useEffect(() => {
        if (!data) return;
        let cancelled = false;

        const loadPdf = async () => {
            const pdfjsLib = await import("pdfjs-dist");
            pdfjsLib.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

            // Fetch the full document to get the original_pdf_path
            const docRes = await fetch(`/api/documents/${data.document.id}`);
            if (!docRes.ok) return;
            const docData = await docRes.json();

            // Use signed PDF if all parties signed, otherwise use original
            const actualPdfPath = data.document.status === "signed" && docData.signed_pdf_path
                ? `/api/uploads/${docData.signed_pdf_path}`
                : `/api/uploads/${docData.original_pdf_path}`;

            const pdf = await pdfjsLib.getDocument({ url: actualPdfPath }).promise;

            const pages: { pageNumber: number; width: number; height: number }[] = [];
            for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const viewport = page.getViewport({ scale: 1 });
                pages.push({ pageNumber: i, width: viewport.width, height: viewport.height });
            }

            if (!cancelled) {
                setPdfPages(pages);
                // Wait for React to render the canvas elements
                await new Promise((resolve) => setTimeout(resolve, 100));
                setPdfReady(true);
            }
        };

        loadPdf();

        return () => {
            cancelled = true;
        };
    }, [data]);

    // Render PDF pages once canvases are ready
    useEffect(() => {
        if (!pdfReady || pdfPages.length === 0 || !data) return;
        let cancelled = false;

        const renderPages = async () => {
            const pdfjsLib = await import("pdfjs-dist");
            pdfjsLib.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

            // Re-fetch document for the actual PDF path
            const docRes = await fetch(`/api/documents/${data.document.id}`);
            if (!docRes.ok) return;
            const docData = await docRes.json();

            const actualPdfPath = data.document.status === "signed" && docData.signed_pdf_path
                ? `/api/uploads/${docData.signed_pdf_path}`
                : `/api/uploads/${docData.original_pdf_path}`;

            const pdf = await pdfjsLib.getDocument({ url: actualPdfPath }).promise;

            // Cancel any previous renders
            for (const task of renderTaskRef.current) {
                try { task.cancel(); } catch { /* ignore */ }
            }
            renderTaskRef.current = [];

            for (const pageInfo of pdfPages) {
                if (cancelled) break;

                const canvas = pdfCanvasRefs.current.get(pageInfo.pageNumber);
                if (!canvas) {
                    console.warn(`Canvas not found for page ${pageInfo.pageNumber}`);
                    continue;
                }

                const page = await pdf.getPage(pageInfo.pageNumber);
                const container = pdfContainerRefs.current.get(pageInfo.pageNumber);
                const containerWidth = container?.clientWidth || 800;
                const scale = containerWidth / pageInfo.width;
                const viewport = page.getViewport({ scale });

                canvas.width = viewport.width;
                canvas.height = viewport.height;

                const ctx = canvas.getContext("2d")!;
                if (!ctx) continue;

                const renderTask = page.render({ canvasContext: ctx, viewport, canvas } as unknown as Parameters<typeof page.render>[0]);
                renderTaskRef.current.push(renderTask);
                await renderTask.promise;
            }
        };

        renderPages();

        return () => {
            cancelled = true;
            for (const task of renderTaskRef.current) {
                try { task.cancel(); } catch { /* ignore */ }
            }
            renderTaskRef.current = [];
        };
    }, [pdfReady, pdfPages, data]);

    // Signature pad drawing
    const initCanvas = useCallback(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d")!;
        canvas.width = 400;
        canvas.height = 200;
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = "black";
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
    }, []);

    useEffect(() => {
        if (showSignatureModal && activeTab === "draw") {
            initCanvas();
        }
    }, [showSignatureModal, activeTab, initCanvas]);

    const getCanvasPos = (e: React.MouseEvent | React.TouchEvent) => {
        const canvas = canvasRef.current;
        if (!canvas) return { x: 0, y: 0 };
        const rect = canvas.getBoundingClientRect();
        const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
        const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
        return {
            x: ((clientX - rect.left) / rect.width) * canvas.width,
            y: ((clientY - rect.top) / rect.height) * canvas.height,
        };
    };

    const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
        isDrawingRef.current = true;
        lastPosRef.current = getCanvasPos(e);
    };

    const draw = (e: React.MouseEvent | React.TouchEvent) => {
        if (!isDrawingRef.current) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d")!;
        const pos = getCanvasPos(e);

        ctx.beginPath();
        ctx.moveTo(lastPosRef.current.x, lastPosRef.current.y);
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
        lastPosRef.current = pos;
    };

    const stopDrawing = () => {
        isDrawingRef.current = false;
    };

    const clearSignature = () => {
        initCanvas();
    };

    const acceptDrawnSignature = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const sigData = canvas.toDataURL("image/png");
        setSignatureDataUrl(sigData);
        setShowSignatureModal(false);
    };

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            const sigData = reader.result as string;
            setSignatureDataUrl(sigData);
            setShowSignatureModal(false);
        };
        reader.readAsDataURL(file);
    };

    const handleSubmit = async () => {
        if (!signatureDataUrl) return;
        setSubmitting(true);

        // Convert data URL to blob
        const res = await fetch(signatureDataUrl);
        const blob = await res.blob();
        const file = new File([blob], "signature.png", { type: "image/png" });

        const formData = new FormData();
        formData.append("signature", file);

        const submitRes = await fetch(`/api/sign/${linkId}/submit`, {
            method: "POST",
            body: formData,
        });

        if (submitRes.ok) {
            setSubmitted(true);
        } else {
            const err = await submitRes.json();
            alert(err.error || "Submission failed");
        }
        setSubmitting(false);
    };

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
                <div className="flex flex-col items-center gap-3">
                    <svg className="animate-spin h-8 w-8 text-indigo-600 dark:text-indigo-400" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    <span className="text-sm text-gray-500 dark:text-gray-400">Loading document...</span>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
                <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md p-8 max-w-sm text-center">
                    <div className="text-red-500 dark:text-red-400 mb-4">{error}</div>
                    <button
                        onClick={() => router.push(`/sign/${linkId}`)}
                        className="px-4 py-2 bg-blue-600 text-white rounded-md"
                    >
                        Try Again
                    </button>
                </div>
            </div>
        );
    }

    if (submitted) {
        const allPartiesSigned = data?.document.status === "signed";
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
                <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md p-8 max-w-sm text-center">
                    <div className="text-4xl mb-4">✅</div>
                    <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-2">Document Signed!</h1>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
                        Your signature has been successfully applied to the document.
                    </p>
                    {allPartiesSigned ? (
                        <a
                            href={`/api/uploads/${data?.document.signed_pdf_path || `${data?.document.id}-signed.pdf`}`}
                            target="_blank"
                            className="inline-block px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 transition-colors"
                        >
                            Download Signed PDF
                        </a>
                    ) : (
                        <p className="text-sm text-amber-600 dark:text-amber-400">
                            Your document will be available once all parties have signed the document.
                        </p>
                    )}
                </div>
            </div>
        );
    }

    if (!data) return null;

    // If this signatory has already signed, show them a read-only view with a message
    const alreadySigned = data.status === "signed";

    return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
            <header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-4 py-3 sticky top-0 z-30 shadow-sm backdrop-blur-md bg-opacity-95 dark:bg-opacity-95">
                <div className="max-w-5xl mx-auto flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <Logo size="sm" showText={true} />
                        <div className="h-8 w-px bg-gray-200 dark:bg-gray-700 hidden sm:block"></div>
                        <div className="hidden sm:block">
                            <h1 className="text-base font-bold text-gray-900 dark:text-gray-100 max-w-md truncate" title={data.document.title}>
                                {data.document.title}
                            </h1>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                {alreadySigned ? (
                                    <>
                                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">✓ Already signed</span>
                                        {data.signed_at && (
                                            <span className="ml-1 text-[10px] text-gray-400">
                                                ({new Date(data.signed_at).toLocaleDateString()})
                                            </span>
                                        )}
                                    </>
                                ) : (
                                    <>
                                        Signing as: <span className="font-semibold text-indigo-600 dark:text-teal-400">{data.signatory_name}</span>
                                    </>
                                )}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        {!alreadySigned && signatureDataUrl && (
                            <div className="flex items-center gap-2">
                                <img
                                    src={signatureDataUrl}
                                    alt="Signature"
                                    className="h-8 border rounded bg-white"
                                />
                                <span className="text-sm text-green-600 dark:text-green-400">✓ Signature ready</span>
                            </div>
                        )}
                        {!alreadySigned && (
                            <>
                                <button
                                    onClick={() => setShowSignatureModal(true)}
                                    className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white rounded-lg text-sm font-medium shadow-sm hover:shadow transition-all duration-200 cursor-pointer"
                                >
                                    {signatureDataUrl ? "Redo Signature" : "Add Signature"}
                                </button>
                                {signatureDataUrl && (
                                    <button
                                        onClick={handleSubmit}
                                        disabled={submitting}
                                        className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-lg text-sm font-semibold shadow-sm hover:shadow-md disabled:opacity-50 transition-all duration-200 cursor-pointer"
                                    >
                                        {submitting ? "Submitting..." : "Submit Signature"}
                                    </button>
                                )}
                            </>
                        )}
                        <ThemeToggle />
                    </div>
                </div>
            </header>

            <main className="max-w-4xl mx-auto px-4 py-6">
                {alreadySigned && (
                    <div className="mb-4 p-4 bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 rounded-lg">
                        <div className="flex items-center gap-2">
                            <span className="text-green-600 dark:text-green-400 text-lg">✅</span>
                            <div>
                                <p className="text-sm font-medium text-green-800 dark:text-green-200">
                                    You have already signed this document as &ldquo;{data.signatory_name}&rdquo;
                                </p>
                                <p className="text-xs text-green-600 dark:text-green-400 mt-1">
                                    {data.document.status === "signed"
                                        ? "All parties have signed. You can view the final signed document below."
                                        : "Waiting for other signatories to complete their signatures. You can review the document below."}
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
                    <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
                        {alreadySigned
                            ? "Review the document below."
                            : "Review the document below. Your signature will be placed in the highlighted areas."}
                    </p>

                    {pdfPages.length === 0 && (
                        <div className="flex flex-col items-center justify-center py-12 gap-3">
                            <svg className="animate-spin h-8 w-8 text-indigo-600 dark:text-indigo-400" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                            </svg>
                            <span className="text-sm text-gray-400 dark:text-gray-500">Loading PDF...</span>
                        </div>
                    )}

                    <div className="space-y-6">
                        {pdfPages.map((page) => (
                            <div key={page.pageNumber} className="relative">
                                <div className="text-xs text-gray-400 dark:text-gray-500 mb-1">Page {page.pageNumber}</div>
                                <div
                                    ref={(el) => {
                                        if (el) pdfContainerRefs.current.set(page.pageNumber, el);
                                    }}
                                    className="relative block w-full border border-gray-200 dark:border-gray-600 overflow-visible"
                                    style={{ minHeight: "200px" }}
                                >
                                    <canvas
                                        ref={(el) => {
                                            if (el) pdfCanvasRefs.current.set(page.pageNumber, el);
                                        }}
                                        className="w-full block"
                                    />

                                    {/* Show sign field indicators - only show current signer's fields */}
                                    {data.document.status !== "signed" && data.fields
                                        .filter((f) => f.page_number === page.pageNumber && f.signer_index === data.signer_index)
                                        .map((field, i) => (
                                            <div
                                                key={i}
                                                className="absolute border-2 border-dashed flex items-center justify-center z-10"
                                                style={{
                                                    left: `${field.x}%`,
                                                    top: `${field.y}%`,
                                                    width: `${field.width}%`,
                                                    height: `${field.height}%`,
                                                    backgroundColor: signatureDataUrl && !alreadySigned
                                                        ? "rgba(16, 185, 129, 0.2)"
                                                        : alreadySigned
                                                            ? "rgba(107, 114, 128, 0.1)"
                                                            : "rgba(59, 130, 246, 0.15)",
                                                    borderColor: signatureDataUrl && !alreadySigned
                                                        ? "rgb(16, 185, 129)"
                                                        : alreadySigned
                                                            ? "rgb(107, 114, 128)"
                                                            : "rgb(59, 130, 246)",
                                                    borderWidth: "2px",
                                                    borderStyle: "dashed",
                                                    borderRadius: "4px",
                                                    minWidth: "60px",
                                                    minHeight: "30px",
                                                    animation: !signatureDataUrl && !alreadySigned ? "pulse 2s ease-in-out infinite" : "none",
                                                }}
                                            >
                                                {signatureDataUrl && !alreadySigned ? (
                                                    <img
                                                        src={signatureDataUrl}
                                                        alt="Preview"
                                                        className="max-w-full max-h-full object-contain p-1"
                                                    />
                                                ) : alreadySigned ? (
                                                    <span className="text-xs text-gray-500 dark:text-gray-400 font-semibold bg-gray-50/80 dark:bg-gray-700/60 px-2 py-1 rounded select-none pointer-events-none">
                                                        ✍ Signatory #{field.signer_index}
                                                    </span>
                                                ) : (
                                                    <span className="text-xs text-blue-600 dark:text-blue-300 font-semibold bg-blue-50/80 dark:bg-blue-900/60 px-2 py-1 rounded select-none pointer-events-none">
                                                        ✍ Signature Area
                                                    </span>
                                                )}
                                            </div>
                                        ))}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </main>

            {/* Signature Modal */}
            {!alreadySigned && showSignatureModal && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
                    <div className="bg-white dark:bg-gray-800 rounded-lg p-6 max-w-lg w-full mx-4">
                        <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">Create Your Signature</h3>

                        <div className="flex gap-2 mb-4">
                            <button
                                onClick={() => setActiveTab("draw")}
                                className={`px-4 py-2 text-sm rounded-md ${activeTab === "draw"
                                    ? "bg-blue-600 text-white"
                                    : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600"
                                    }`}
                            >
                                Draw
                            </button>
                            <button
                                onClick={() => setActiveTab("upload")}
                                className={`px-4 py-2 text-sm rounded-md ${activeTab === "upload"
                                    ? "bg-blue-600 text-white"
                                    : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600"
                                    }`}
                            >
                                Upload Image
                            </button>
                        </div>

                        {activeTab === "draw" ? (
                            <div>
                                <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg mb-4 bg-white">
                                    <canvas
                                        ref={canvasRef}
                                        className="w-full cursor-crosshair"
                                        style={{ touchAction: "none" }}
                                        onMouseDown={startDrawing}
                                        onMouseMove={draw}
                                        onMouseUp={stopDrawing}
                                        onMouseLeave={stopDrawing}
                                        onTouchStart={startDrawing}
                                        onTouchMove={draw}
                                        onTouchEnd={stopDrawing}
                                    />
                                </div>
                                <div className="flex gap-2">
                                    <button
                                        onClick={clearSignature}
                                        className="px-4 py-2 bg-gray-200 dark:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-md text-sm hover:bg-gray-300 dark:hover:bg-gray-500"
                                    >
                                        Clear
                                    </button>
                                    <button
                                        onClick={acceptDrawnSignature}
                                        className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-md text-sm hover:bg-blue-700"
                                    >
                                        Accept Signature
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div>
                                <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg p-8 text-center mb-4">
                                    <input
                                        type="file"
                                        accept="image/png,image/jpeg"
                                        onChange={handleFileUpload}
                                        className="w-full text-gray-700 dark:text-gray-300"
                                    />
                                    <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">
                                        Upload a PNG or JPG of your signature
                                    </p>
                                </div>
                            </div>
                        )}

                        <button
                            onClick={() => setShowSignatureModal(false)}
                            className="w-full mt-2 px-4 py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-md text-sm hover:bg-gray-200 dark:hover:bg-gray-600"
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}