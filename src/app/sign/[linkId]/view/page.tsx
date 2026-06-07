"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";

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
}

interface VerifyData {
    verified: boolean;
    document: DocInfo;
    signer_name: string;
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
    const [allSigned, setAllSigned] = useState(false);

    const canvasRef = useRef<HTMLCanvasElement>(null);
    const isDrawingRef = useRef(false);
    const lastPosRef = useRef({ x: 0, y: 0 });
    const pdfCanvasRefs = useRef<Map<number, HTMLCanvasElement>>(new Map());
    const pdfContainerRefs = useRef<Map<number, HTMLDivElement>>(new Map());
    const [pdfPages, setPdfPages] = useState<{ pageNumber: number; width: number; height: number }[]>([]);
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

    // Load PDF dimensions
    useEffect(() => {
        if (!data) return;
        let cancelled = false;

        const loadPdfInfo = async () => {
            const pdfjsLib = await import("pdfjs-dist");
            pdfjsLib.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

            const docId = data.document.id;
            const res = await fetch(`/api/documents/${docId}`);
            const docData = await res.json();

            if (cancelled) return;

            const pdf = await pdfjsLib.getDocument({ url: `/api/uploads/${docData.original_pdf_path}` }).promise;
            if (cancelled) return;

            const pages: { pageNumber: number; width: number; height: number }[] = [];
            for (let i = 1; i <= pdf.numPages; i++) {
                const page = await pdf.getPage(i);
                const viewport = page.getViewport({ scale: 1 });
                pages.push({ pageNumber: i, width: viewport.width, height: viewport.height });
            }

            if (cancelled) return;
            setPdfPages(pages);
        };

        loadPdfInfo();

        return () => { cancelled = true; };
    }, [data]);

    // Render PDF pages once canvases are available
    useEffect(() => {
        if (!data || pdfPages.length === 0) return;
        let cancelled = false;

        const renderPages = async () => {
            const pdfjsLib = await import("pdfjs-dist");
            pdfjsLib.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

            const docId = data.document.id;
            const res = await fetch(`/api/documents/${docId}`);
            const docData = await res.json();

            const pdf = await pdfjsLib.getDocument({ url: `/api/uploads/${docData.original_pdf_path}` }).promise;

            // Cancel any previous in-progress renders
            for (const task of renderTaskRef.current) {
                try { task.cancel(); } catch { /* ignore */ }
            }
            renderTaskRef.current = [];

            for (const pageInfo of pdfPages) {
                if (cancelled) break;

                const canvas = pdfCanvasRefs.current.get(pageInfo.pageNumber);
                if (!canvas) continue;

                const page = await pdf.getPage(pageInfo.pageNumber);
                const container = pdfContainerRefs.current.get(pageInfo.pageNumber);
                const containerWidth = container?.clientWidth || 800;
                const scale = containerWidth / pageInfo.width;
                const viewport = page.getViewport({ scale });

                canvas.width = viewport.width;
                canvas.height = viewport.height;

                const ctx = canvas.getContext("2d")!;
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
    }, [data, pdfPages]);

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
        setSignatureDataUrl(canvas.toDataURL("image/png"));
        setShowSignatureModal(false);
    };

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            setSignatureDataUrl(reader.result as string);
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
            const result = await submitRes.json();
            setAllSigned(result.allSigned);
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
                <div className="text-gray-500 dark:text-gray-400">Loading document...</div>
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
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
                <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md p-8 max-w-sm text-center">
                    <div className="text-4xl mb-4">✅</div>
                    <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100 mb-2">Document Signed!</h1>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
                        {allSigned
                            ? "Your signature has been successfully applied. All signers have signed — the finalized document is ready."
                            : "Your signature has been successfully applied. The document is still awaiting signatures from other signers."}
                    </p>
                    {allSigned && (
                        <a
                            href={`/api/uploads/${data?.document.id}-signed.pdf`}
                            target="_blank"
                            className="inline-block px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 transition-colors"
                        >
                            Download Signed PDF
                        </a>
                    )}
                </div>
            </div>
        );
    }

    if (!data) return null;

    return (
        <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
            <header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-4 py-3">
                <div className="max-w-4xl mx-auto flex items-center justify-between">
                    <div>
                        <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100">{data.document.title}</h1>
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                            Signing as: <span className="font-medium">{data.signer_name}</span>
                        </p>
                    </div>
                    <div className="flex items-center gap-3">
                        {signatureDataUrl && (
                            <div className="flex items-center gap-2">
                                <img
                                    src={signatureDataUrl}
                                    alt="Signature"
                                    className="h-8 border rounded bg-white"
                                />
                                <span className="text-sm text-green-600 dark:text-green-400">✓ Signature ready</span>
                            </div>
                        )}
                        <button
                            onClick={() => setShowSignatureModal(true)}
                            className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm hover:bg-blue-700"
                        >
                            {signatureDataUrl ? "Redo Signature" : "Sign"}
                        </button>
                        {signatureDataUrl && (
                            <button
                                onClick={handleSubmit}
                                disabled={submitting}
                                className="px-4 py-2 bg-green-600 text-white rounded-md text-sm hover:bg-green-700 disabled:opacity-50"
                            >
                                {submitting ? "Submitting..." : "Done — Submit"}
                            </button>
                        )}
                        <ThemeToggle />
                    </div>
                </div>
            </header>

            <main className="max-w-4xl mx-auto px-4 py-6">
                <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
                    <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
                        Review the document below. Your signature will be placed in the highlighted areas.
                    </p>

                    <div className="space-y-6">
                        {pdfPages.map((page) => (
                            <div key={page.pageNumber} className="relative">
                                <div className="text-xs text-gray-400 dark:text-gray-500 mb-1">Page {page.pageNumber}</div>
                                <div
                                    ref={(el) => {
                                        if (el) pdfContainerRefs.current.set(page.pageNumber, el);
                                    }}
                                    className="relative block w-full border border-gray-200 dark:border-gray-600 overflow-visible"
                                >
                                    <canvas
                                        ref={(el) => {
                                            if (el) pdfCanvasRefs.current.set(page.pageNumber, el);
                                        }}
                                        className="w-full block"
                                    />

                                    {/* Show sign field indicators */}
                                    {data.fields
                                        .filter((f) => f.page_number === page.pageNumber)
                                        .map((field, i) => (
                                            <div
                                                key={i}
                                                className="absolute border-2 border-dashed flex items-center justify-center z-10"
                                                style={{
                                                    left: `${field.x}%`,
                                                    top: `${field.y}%`,
                                                    width: `${field.width}%`,
                                                    height: `${field.height}%`,
                                                    backgroundColor: signatureDataUrl
                                                        ? "rgba(16, 185, 129, 0.2)"
                                                        : "rgba(59, 130, 246, 0.15)",
                                                    borderColor: signatureDataUrl
                                                        ? "rgb(16, 185, 129)"
                                                        : "rgb(59, 130, 246)",
                                                    borderWidth: "2px",
                                                    borderStyle: "dashed",
                                                    borderRadius: "4px",
                                                    minWidth: "60px",
                                                    minHeight: "30px",
                                                    animation: signatureDataUrl ? "none" : "pulse 2s ease-in-out infinite",
                                                }}
                                            >
                                                {signatureDataUrl ? (
                                                    <img
                                                        src={signatureDataUrl}
                                                        alt="Preview"
                                                        className="max-w-full max-h-full object-contain p-1"
                                                    />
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
            {showSignatureModal && (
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