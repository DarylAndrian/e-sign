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
    created_at: string;
}

export default function AdminDashboard() {
    const [documents, setDocuments] = useState<Document[]>([]);
    const [loading, setLoading] = useState(true);
    const [showUpload, setShowUpload] = useState(false);
    const [title, setTitle] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [uploading, setUploading] = useState(false);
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

        const res = await fetch("/api/documents", {
            method: "POST",
            body: formData,
        });

        if (res.ok) {
            const doc = await res.json();
            setTitle("");
            setFile(null);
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

    return (
        <div className="w-full px-6 py-8">
            <div className="flex items-center justify-between mb-8">
                <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">E-Sign Dashboard</h1>
                <div className="flex items-center gap-3">
                    <Link
                        href="/admin/documents"
                        className="px-4 py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors text-sm font-medium border border-gray-200 dark:border-gray-600"
                    >
                        Manage Documents
                    </Link>
                    <button
                        onClick={() => setShowUpload(!showUpload)}
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                    >
                        {showUpload ? "Cancel" : "Upload PDF"}
                    </button>
                    <ThemeToggle />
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
                    <div className="space-y-3">
                        {documents.map((doc) => (
                            <div
                                key={doc.id}
                                className="p-4 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:shadow-md transition-shadow flex items-center justify-between"
                            >
                                <div className="flex-1">
                                    <Link
                                        href={`/admin/documents/${doc.id}`}
                                        className="text-lg font-medium text-gray-900 dark:text-gray-100 hover:text-blue-600 dark:hover:text-blue-400"
                                    >
                                        {doc.title}
                                    </Link>
                                    <div className="flex items-center gap-3 mt-1">
                                        <span
                                            className={`px-2 py-0.5 text-xs font-medium rounded-full ${statusColor(doc.status)}`}
                                        >
                                            {doc.status}
                                        </span>
                                        <span className="text-sm text-gray-500 dark:text-gray-400">
                                            {doc.signer_count} signer{doc.signer_count !== 1 ? "s" : ""}
                                            {doc.signer_count > 0 && ` · ${doc.signed_count}/${doc.signer_count} signed`}
                                        </span>
                                        <span className="text-sm text-gray-400 dark:text-gray-500">
                                            {new Date(doc.created_at).toLocaleDateString()}
                                        </span>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Link
                                        href={`/admin/documents/${doc.id}`}
                                        className="px-3 py-1.5 text-sm text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-md transition-colors"
                                    >
                                        Manage
                                    </Link>
                                    <button
                                        onClick={() => handleDelete(doc.id)}
                                        className="px-3 py-1.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors"
                                    >
                                        Delete
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
            );
}