"use client";

import { Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { InlineAlert, Spinner } from "@/components/Feedback";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button, Card, FieldLabel, Input } from "@/components/ui/primitives";
import { friendlyError, requestJson } from "@/lib/client";

export default function SignPasswordPage() {
  const params = useParams();
  const router = useRouter();
  const linkId = params.linkId as string;
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    requestJson(`/api/sign/${linkId}/verify`)
      .then(() => router.replace(`/sign/${linkId}/view`))
      .catch(() => undefined);
  }, [linkId, router]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await requestJson(`/api/sign/${linkId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      router.push(`/sign/${linkId}/view`);
    } catch (submitError) {
      setError(friendlyError(submitError, "We couldn't verify that password."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center px-4 py-10 sm:px-6">
      <div className="absolute right-4 top-4 sm:right-6 sm:top-6"><ThemeToggle /></div>
      <div className="w-full max-w-md">
        <div className="mb-7 flex justify-center"><Logo size="lg" layout="vertical" showText /></div>
        <Card className="p-6 sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100 text-primary-text dark:bg-indigo-950/70">
            <LockKeyhole className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="mt-4 text-center">
            <h1 className="text-xl font-bold tracking-tight text-foreground">Secure document access</h1>
            <p className="mt-2 text-sm leading-6 text-muted">Enter the password provided by the sender to review and sign this document.</p>
          </div>
          <form onSubmit={handleSubmit} className="mt-6">
            <FieldLabel htmlFor="signing-password">Document password</FieldLabel>
            <div className="relative">
              <Input id="signing-password" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter signing password" className="pr-12" required autoFocus disabled={loading} autoComplete="current-password" />
              <button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-[10px] text-muted hover:text-foreground" aria-label={showPassword ? "Hide password" : "Show password"}>
                {showPassword ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
              </button>
            </div>
            {error && <InlineAlert message={error} className="mt-4" />}
            <Button type="submit" size="lg" className="mt-5 w-full" disabled={loading || !password}>
              {loading ? <Spinner className="h-4 w-4" /> : <ShieldCheck className="h-5 w-5" aria-hidden="true" />}
              {loading ? "Verifying access…" : "Review document"}
            </Button>
          </form>
          <div className="mt-6 flex items-start gap-2 border-t border-border pt-5 text-xs leading-5 text-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <p>Your password is verified securely and is no longer stored in browser session storage.</p>
          </div>
        </Card>
        <p className="mt-5 text-center text-xs text-subtle">Electronic signatures · Secure access · Audit trail</p>
      </div>
    </main>
  );
}
