"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function SignPasswordPage() {
    const params = useParams();
    const router = useRouter();
    const linkId = params.linkId as string;
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");
        setLoading(true);

        const res = await fetch(`/api/sign/${linkId}/verify`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ password }),
        });

        if (res.ok) {
            // Store verification in sessionStorage for the view page
            sessionStorage.setItem(`sign_verified_${linkId}`, password);
            router.push(`/sign/${linkId}/view`);
        } else {
            const data = await res.json();
            setError(data.error || "Verification failed");
            setLoading(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
            <div className="w-full max-w-sm mx-auto px-4">
                <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md p-8 relative">
                    <div className="absolute top-3 right-3">
                        <ThemeToggle />
                    </div>
                    <h1 className="text-xl font-bold text-gray-900 dark:text-gray-100 text-center mb-2">
                        Document Signing
                    </h1>
                    <p className="text-sm text-gray-500 dark:text-gray-400 text-center mb-6">
                        Enter the password provided to you to access the document.
                    </p>

                    <form onSubmit={handleSubmit}>
                        <div className="mb-4">
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                                Password
                            </label>
                            <input
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-900 dark:text-gray-100 bg-white dark:bg-gray-700"
                                placeholder="Enter signing password"
                                required
                                autoFocus
                            />
                        </div>

                        {error && (
                            <div className="mb-4 p-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-md text-sm text-red-600 dark:text-red-400">
                                {error}
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 transition-colors"
                        >
                            {loading ? "Verifying..." : "Access Document"}
                        </button>
                    </form>
                </div>
            </div>
        </div>
    );
}