"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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

interface TrailEntry {
    timestamp: string;
    action: string;
    detail: string;
}

export default function ManageDocuments() {
    const [documents, setDocuments] = useState<Document[]>([]);
    const [loading, setLoading] = useState(true);
    const [showUpload, setShowUpload] = useState(false);
    const [title, setTitle] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [signerCount, setSignerCount] = useState(1);
    const [uploading, setUploading] = useState(false);
    const [trailModal, setTrailModal] = useState<{ docId: string; docTitle: string; entries: TrailEntry[] } | null>(null);
    const [trailLoading, setTrailLoading] = useState(false);
    const router = useRouter();

    const fetchDocuments = async () => {
        const res = await fetch("/api/documents");
        const data = await res.json();
        setDocuments(data);
        setLoading(false);
    };

    useEffect(() => {
        fetchDocuments();
    }, []);

    const handleUpload = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!file || !title) return;

        setUploading(true);
        const formData = new FormData();
        formData.append("title", title);
        formData.append("file", file);
        formData.append("signer_count", signerCount.toString());

        const res = await fetch("/api/documents", {
            method: "POST",
            body: formData,
        });

        if (res.ok) {
            const doc = await res.json();
            setTitle("");
            setFile(null);
            setSignerCount(1);
            setShowUpload(false);
            setUploading(false);
            router.push(`/admin/documents/${doc.id}`);
        } else {
            setUploading(false);
            alert("Upload failed");
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm("Are you sure you want to delete this document?")) return;
        await fetch(`/api/documents/${id}`, { method: "DELETE" });
        fetchDocuments();
    };

    const isAllSigned = (doc: Document) => {
        return doc.signer_count > 0 && doc.signed_count >= doc.signer_count;
    };

    const openTrail = async (docId: string, docTitle: string) => {
        setTrailLoading(true);
        setTrailModal({ docId, docTitle, entries: [] });
        try {
            const res = await fetch(`/api/documents/${docId}/trail`);
            if (res.ok) {
                const entries = await res.json();
                setTrailModal({ docId, docTitle, entries });
            }
        } catch {
            // ignore
        }
        setTrailLoading(false);
    };

    return (
        <div className="w-full px-6 py-8">
            <div className="flex items-center justify-between mb-8">
                <div>
                    <Link href="/admin" className="text-blue-600 dark:text-blue-400 hover:underline text-sm mb-1 inline-block">
                        ← Dashboard
                    </Link>
                    <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Manage Documents</h1>
                </div>
                <div className="flex items-center gap-3">
                    <button
                        onClick={() => setShowUpload(!showUpload)}
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                    >
                        {showUpload ? "Cancel" : "Upload PDF"}
                    </button>
                    <ThemeToggle />
                </div>
            </div>

            {showUpload && (
                <form
                    onSubmit={handleUpload}
                    className="mb-8 p-6 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-sm"
                >
                    <h2 className="text-lg font-semibold mb-4 text-gray-900 dark:text-gray-100">Upload New Document</h2>
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Document Title
                                </label>
                                <input
                                    type="text"
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700"
                                    placeholder="e.g., Employment Contract"
                                    required
                                />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                    Number of Signatory
                                </label>
                                <input
                                    type="number"
                                    min={1}
                                    max={20}
                                    value={signerCount}
                                    onChange={(e) => setSignerCount(Math.max(1, parseInt(e.target.value) || 1))}
                                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700"
                                    required
                                />
                            </div>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                PDF File
                            </label>
                            <input
                                type="file"
                                accept=".pdf"
                                onChange={(e) => setFile(e.target.files?.[0] || null)}
                                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 dark:text-gray-100 file:text-gray-700 dark:file:text-gray-300"
                                required
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={uploading}
                            className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 transition-colors"
                        >
                            {uploading ? "Uploading..." : "Upload"}
                        </button>
                    </div>
                </form>
            )}

            {loading ? (
                <div className="text-center py-12 text-gray-500 dark:text-gray-400">Loading...</div>
            ) : documents.length === 0 ? (
                <div className="text-center py-12">
                    <p className="text-gray-500 dark:text-gray-400 mb-4">No documents yet. Upload a PDF to get started.</p>
                    <button
                        onClick={() => setShowUpload(true)}
                        className="px-5 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
                    >
                        Upload PDF
                    </button>
                </div>
            ) : (
                <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden shadow-sm">
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                            <thead className="text-xs text-gray-700 dark:text-gray-300 uppercase bg-gray-50 dark:bg-gray-700">
                                <tr>
                                    <th className="px-6 py-3 font-medium">ID</th>
                                    <th className="px-6 py-3 font-medium">Document Name</th>
                                    <th className="px-6 py-3 font-medium text-center">Amount of Signatory</th>
                                    <th className="px-6 py-3 font-medium text-center">Original Document</th>
                                    <th className="px-6 py-3 font-medium text-center">Finalized Document</th>
                                    <th className="px-6 py-3 font-medium text-center">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                                {documents.map((doc) => (
                                    <tr
                                        key={doc.id}
                                        className="bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-750 transition-colors"
                                    >
                                        <td className="px-6 py-4 text-gray-500 dark:text-gray-400 font-mono text-xs">
                                            {doc.id.substring(0, 8)}...
                                        </td>
                                        <td className="px-6 py-4">
                                            <Link
                                                href={`/admin/documents/${doc.id}`}
                                                className="font-medium text-gray-900 dark:text-gray-100 hover:text-blue-600 dark:hover:text-blue-400"
                                            >
                                                {doc.title}
                                            </Link>
                                            <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                                                {new Date(doc.created_at).toLocaleDateString()}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 text-center text-gray-700 dark:text-gray-300">
                                            {doc.signer_count}
                                        </td>
                                        <td className="px-6 py-4 text-center">
                                            <a
                                                href={`/api/uploads/${doc.original_pdf_path}`}
                                                target="_blank"
                                                className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
                                            >
                                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                                </svg>
                                                View
                                            </a>
                                        </td>
                                        <td className="px-6 py-4 text-center">
                                            {isAllSigned(doc) && doc.signed_pdf_path ? (
                                                <a
                                                    href={`/api/uploads/${doc.signed_pdf_path}`}
                                                    target="_blank"
                                                    className="inline-flex items-center gap-1 text-green-600 dark:text-green-400 hover:underline"
                                                >
                                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                                    </svg>
                                                    View
                                                </a>
                                            ) : (
                                                <span className="text-gray-400 dark:text-gray-500 text-xs italic">Pending</span>
                                            )}
                                        </td>
                                        <td className="px-6 py-4 text-center">
                                            <div className="flex items-center justify-center gap-2">
                                                <button
                                                    onClick={() => openTrail(doc.id, doc.title)}
                                                    className="px-3 py-1.5 text-xs text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/30 rounded-md transition-colors border border-amber-200 dark:border-amber-800"
                                                    title="View activity trail log"
                                                >
                                                    Trail
                                                </button>
                                                <Link
                                                    href={`/admin/documents/${doc.id}`}
                                                    className="px-3 py-1.5 text-xs text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-md transition-colors border border-blue-200 dark:border-blue-800"
                                                    title="Manage document settings"
                                                >
                                                    Manage
                                                </Link>
                                                <button
                                                    onClick={() => handleDelete(doc.id)}
                                                    className="px-3 py-1.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors border border-red-200 dark:border-red-800"
                                                >
                                                    Delete
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Trail Modal */}
            {trailModal && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
                    <div className="bg-white dark:bg-gray-800 rounded-lg p-6 max-w-lg w-full mx-4 max-h-[80vh] flex flex-col">
                        <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-1">
                            Activity Trail
                        </h3>
                        <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">{trailModal.docTitle}</p>

                        <div className="flex-1 overflow-y-auto">
                            {trailLoading ? (
                                <div className="text-center py-8 text-gray-500 dark:text-gray-400">Loading...</div>
                            ) : trailModal.entries.length === 0 ? (
                                <div className="text-center py-8 text-gray-500 dark:text-gray-400">No activity yet.</div>
                            ) : (
                                <div className="relative pl-6">
                                    {/* Vertical timeline line */}
                                    <div className="absolute left-2 top-1 bottom-1 w-0.5 bg-gray-200 dark:bg-gray-600" />

                                    <div className="space-y-6">
                                        {trailModal.entries.map((entry, i) => (
                                            <div key={i} className="relative">
                                                {/* Timeline dot */}
                                                <div className={`absolute -left-4 top-1.5 w-3 h-3 rounded-full border-2 ${entry.action === "Document Signed"
                                                        ? "bg-green-500 border-green-500"
                                                        : entry.action === "Document Created"
                                                            ? "bg-blue-500 border-blue-500"
                                                            : "bg-amber-500 border-amber-500"
                                                    }`} />
                                                <div className="ml-2">
                                                    <div className="text-xs text-gray-400 dark:text-gray-500">
                                                        {new Date(entry.timestamp).toLocaleString()}
                                                    </div>
                                                    <div className={`text-sm font-medium ${entry.action === "Document Signed"
                                                            ? "text-green-700 dark:text-green-400"
                                                            : entry.action === "Document Created"
                                                                ? "text-blue-700 dark:text-blue-400"
                                                                : "text-amber-700 dark:text-amber-400"
                                                        }`}>
                                                        {entry.action}
                                                    </div>
                                                    <div className="text-sm text-gray-600 dark:text-gray-300">
                                                        {entry.detail}
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        <button
                            onClick={() => setTrailModal(null)}
                            className="mt-4 w-full px-4 py-2 bg-gray-200 dark:bg-gray-600 text-gray-800 dark:text-gray-200 rounded-md hover:bg-gray-300 dark:hover:bg-gray-500"
                        >
                            Close
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}