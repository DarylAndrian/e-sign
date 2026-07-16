"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Logo } from "@/components/Logo";
import { InlineAlert, PageError, PageLoading, Spinner } from "@/components/Feedback";
import { friendlyError, requestJson } from "@/lib/client";

interface Document {
    id: string;
    title: string;
    status: string;
    signatory_count: number;
    signed_count: number;
    link_count: number;
    original_pdf_path: string;
    signed_pdf_path: string | null;
    created_at: string;
}

interface AuditLog {
    id: string;
    document_id: string;
    action: string;
    details: string;
    actor: string;
    created_at: string;
}

export default function AdminDashboard() {
    const [documents, setDocuments] = useState<Document[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [showUpload, setShowUpload] = useState(false);
    const [title, setTitle] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [uploading, setUploading] = useState(false);
    const [uploadError, setUploadError] = useState("");
    const [showLogModal, setShowLogModal] = useState(false);
    const [logDocTitle, setLogDocTitle] = useState("");
    const [logDocId, setLogDocId] = useState("");
    const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
    const [loadingLogs, setLoadingLogs] = useState(false);
    const [logsError, setLogsError] = useState("");
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [actionDropdown, setActionDropdown] = useState<string | null>(null);
    const router = useRouter();

    const fetchDocuments = async () => {
        setLoadError("");
        try {
            setDocuments(await requestJson<Document[]>("/api/documents"));
        } catch (error) {
            setLoadError(friendlyError(error, "We couldn't load your documents."));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchDocuments();
    }, []);

    // Close dropdown on outside click
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            if (!target.closest("[data-action-dropdown]")) {
                setActionDropdown(null);
            }
        };
        document.addEventListener("click", handler);
        return () => document.removeEventListener("click", handler);
    }, []);

    const handleUpload = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!file || !title.trim()) return;

        if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
            setUploadError("Choose a PDF file to upload.");
            return;
        }

        setUploading(true);
        setUploadError("");
        const formData = new FormData();
        formData.append("title", title);
        formData.append("file", file);

        try {
            const doc = await requestJson<Document>("/api/documents", {
                method: "POST",
                body: formData,
            });
            setTitle("");
            setFile(null);
            setShowUpload(false);
            router.push(`/admin/documents/${doc.id}`);
        } catch (error) {
            setUploadError(friendlyError(error, "We couldn't upload that PDF."));
        } finally {
            setUploading(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm("Are you sure you want to delete this document? This action cannot be undone.")) return;
        setDeletingId(id);
        setLoadError("");
        try {
            await requestJson(`/api/documents/${id}`, { method: "DELETE" });
            await fetchDocuments();
        } catch (error) {
            setLoadError(friendlyError(error, "We couldn't delete that document."));
        } finally {
            setDeletingId(null);
        }
    };

    const handleViewLogs = async (docId: string, docTitle: string) => {
        setLogDocTitle(docTitle);
        setLogDocId(docId);
        setLoadingLogs(true);
        setLogsError("");
        setShowLogModal(true);
        setActionDropdown(null);
        try {
            setAuditLogs(await requestJson<AuditLog[]>(`/api/documents/${docId}/logs`));
        } catch (error) {
            setLogsError(friendlyError(error, "We couldn't load the audit log."));
        } finally {
            setLoadingLogs(false);
        }
    };

    const statusColor = (status: string) => {
        switch (status) {
            case "draft":
                return "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300";
            case "active":
                return "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300";
            case "signed":
                return "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300";
            default:
                return "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300";
        }
    };

    const getActionIcon = (action: string) => {
        switch (action) {
            case "document_created":
                return "📄";
            case "fields_saved":
                return "✏️";
            case "link_created":
                return "🔗";
            case "link_expired":
                return "⏰";
            case "document_signed":
                return "✍️";
            case "all_signed":
                return "✅";
            case "document_deleted":
                return "🗑️";
            default:
                return "📋";
        }
    };

    const truncateId = (id: string) => {
        return id.length > 8 ? id.substring(0, 8) + "..." : id;
    };

    return (
        <div className="w-full px-6 py-8 max-w-7xl mx-auto">
            <div className="flex items-center justify-between mb-8 pb-5 border-b border-gray-200/60 dark:border-gray-700/60">
                <div className="flex items-center gap-2">
                    <Logo showText={true} variant="mark-only" size="md" />
                    <span className="text-sm font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-200/50 dark:border-slate-700/50 ml-2">
                        Dashboard
                    </span>
                </div>
                <div className="flex items-center gap-3">
                    <button
                        onClick={() => setShowUpload(!showUpload)}
                        className={`px-4 py-2 text-white font-medium rounded-lg shadow-sm transition-all duration-200 cursor-pointer flex items-center gap-1.5 ${
                            showUpload 
                            ? "bg-slate-600 hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600" 
                            : "bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 hover:shadow-md"
                        }`}
                    >
                        {showUpload ? (
                            <>
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                                Cancel
                            </>
                        ) : (
                            <>
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                                </svg>
                                Upload PDF
                            </>
                        )}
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
                                disabled={uploading}
                            />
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
                                disabled={uploading}
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={uploading}
                            className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 transition-colors"
                        >
                            {uploading && <Spinner className="mr-2 inline h-4 w-4 align-[-2px]" />}
                            {uploading ? "Uploading…" : "Upload"}
                        </button>
                        {uploadError && <InlineAlert message={uploadError} />}
                    </div>
                </form>
            )}

            {loading ? (
                <PageLoading label="Loading documents…" />
            ) : loadError ? (
                <PageError title="We couldn't load your documents" message={loadError} onRetry={() => { setLoading(true); fetchDocuments(); }} />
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
                <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-sm overflow-visible">
                    <div className="overflow-visible">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="bg-gray-50 dark:bg-gray-700/50 border-b border-gray-200 dark:border-gray-700">
                                    <th className="text-left px-4 py-3 font-semibold text-gray-700 dark:text-gray-300">ID</th>
                                    <th className="text-left px-4 py-3 font-semibold text-gray-700 dark:text-gray-300">Document Name</th>
                                    <th className="text-center px-4 py-3 font-semibold text-gray-700 dark:text-gray-300">Signatories</th>
                                    <th className="text-center px-4 py-3 font-semibold text-gray-700 dark:text-gray-300">Status</th>
                                    <th className="text-center px-4 py-3 font-semibold text-gray-700 dark:text-gray-300">Original File</th>
                                    <th className="text-center px-4 py-3 font-semibold text-gray-700 dark:text-gray-300">Final File</th>
                                    <th className="text-center px-4 py-3 font-semibold text-gray-700 dark:text-gray-300">Created</th>
                                    <th className="text-center px-4 py-3 font-semibold text-gray-700 dark:text-gray-300">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {documents.map((doc) => (
                                    <tr
                                        key={doc.id}
                                        className="border-b border-gray-100 dark:border-gray-700 last:border-b-0 hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors"
                                    >
                                        <td className="px-4 py-3">
                                            <span className="font-mono text-xs text-gray-500 dark:text-gray-400" title={doc.id}>
                                                {truncateId(doc.id)}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3">
                                            <Link
                                                href={`/admin/documents/${doc.id}`}
                                                className="font-medium text-gray-900 dark:text-gray-100 hover:text-blue-600 dark:hover:text-blue-400"
                                            >
                                                {doc.title}
                                            </Link>
                                        </td>
                                        <td className="px-4 py-3 text-center">
                                            <span className="text-gray-700 dark:text-gray-300">
                                                {doc.signatory_count || doc.link_count}
                                                {doc.link_count > 0 && (
                                                    <span className="text-gray-400 dark:text-gray-500 ml-1">
                                                        ({doc.signed_count}/{doc.link_count} signed)
                                                    </span>
                                                )}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-center">
                                            <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${statusColor(doc.status)}`}>
                                                {doc.status}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-center">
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
                                        <td className="px-4 py-3 text-center">
                                            {doc.signed_pdf_path ? (
                                                <a
                                                    href={`/api/uploads/${doc.signed_pdf_path}`}
                                                    target="_blank"
                                                    className="inline-flex items-center gap-1 text-green-600 dark:text-green-400 hover:underline"
                                                >
                                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                                    </svg>
                                                    Download
                                                </a>
                                            ) : (
                                                <span className="text-gray-400 dark:text-gray-500">—</span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-center text-gray-500 dark:text-gray-400 text-xs">
                                            {new Date(doc.created_at).toLocaleDateString()}
                                        </td>
                                        <td className="px-4 py-3 text-center">
                                            <div className="relative inline-block" data-action-dropdown>
                                                <button
                                                    onClick={() => setActionDropdown(actionDropdown === doc.id ? null : doc.id)}
                                                    className="p-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors"
                                                    title="Actions"
                                                >
                                                    <svg className="w-5 h-5 text-gray-500 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
                                                    </svg>
                                                </button>
                                                {actionDropdown === doc.id && (
                                    <div className="absolute right-0 top-full mt-1 w-44 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg z-50 py-1">
                                                        <button
                                                            onClick={() => {
                                                                setActionDropdown(null);
                                                                router.push(`/admin/documents/${doc.id}`);
                                                            }}
                                                            className="action-dropdown-item edit-log"
                                                        >
                                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                                            </svg>
                                                            Edit
                                                        </button>
                                                        <button
                                                            onClick={() => handleViewLogs(doc.id, doc.title)}
                                                            className="action-dropdown-item edit-log"
                                                        >
                                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
                                                            </svg>
                                                            Log
                                                        </button>
                                                        <div className="border-t border-gray-100 dark:border-gray-700 my-1"></div>
                                                        <button
                                                            onClick={() => {
                                                                setActionDropdown(null);
                                                                handleDelete(doc.id);
                                                            }}
                                                            className="action-dropdown-item delete-item"
                                                            disabled={deletingId === doc.id}
                                                        >
                                                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                                            </svg>
                                                            {deletingId === doc.id ? "Deleting…" : "Delete"}
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Audit Log Modal */}
            {showLogModal && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
                    <div className="bg-white dark:bg-gray-800 rounded-lg p-6 max-w-lg w-full mx-4 max-h-[80vh] flex flex-col">
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                                Audit Log — {logDocTitle}
                            </h3>
                            <button
                                onClick={() => {
                                    setShowLogModal(false);
                                    setAuditLogs([]);
                                    setLogsError("");
                                }}
                                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                            >
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </button>
                        </div>

                        <div className="overflow-y-auto flex-1 pr-1">
                            {loadingLogs ? (
                                <PageLoading label="Loading audit log…" />
                            ) : logsError ? (
                                <InlineAlert message={logsError} onRetry={() => handleViewLogs(logDocId, logDocTitle)} />
                            ) : auditLogs.length === 0 ? (
                                <div className="text-center py-8 text-gray-500 dark:text-gray-400">No audit logs found.</div>
                            ) : (
                                <div className="relative">
                                    {/* Timeline line */}
                                    <div className="absolute left-4 top-0 bottom-0 w-0.5 bg-gray-200 dark:bg-gray-600"></div>

                                    <div className="space-y-4">
                                        {auditLogs.map((log) => (
                                            <div key={log.id} className="relative pl-10">
                                                {/* Timeline dot */}
                                                <div className="absolute left-2.5 top-1 w-3 h-3 rounded-full bg-blue-500 border-2 border-white dark:border-gray-800"></div>

                                                <div className="bg-gray-50 dark:bg-gray-700/50 rounded-lg p-3">
                                                    <div className="flex items-center gap-2 mb-1">
                                                        <span className="text-base">{getActionIcon(log.action)}</span>
                                                        <span className="text-sm font-medium text-gray-800 dark:text-gray-200">
                                                            {log.action.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())}
                                                        </span>
                                                    </div>
                                                    <p className="text-sm text-gray-600 dark:text-gray-400">{log.details}</p>
                                                    <div className="flex items-center gap-3 mt-2 text-xs text-gray-400 dark:text-gray-500">
                                                        <span>By: {log.actor}</span>
                                                        <span>•</span>
                                                        <span>{new Date(log.created_at).toLocaleString()}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        <button
                            onClick={() => {
                                setShowLogModal(false);
                                setAuditLogs([]);
                            }}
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
