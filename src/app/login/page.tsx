"use client";

import { Eye, EyeOff, LogIn, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { InlineAlert, Spinner } from "@/components/Feedback";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button, Card, FieldLabel, Input } from "@/components/ui/primitives";
import { friendlyError, requestJson } from "@/lib/client";

function safeNextPath() {
  const next = new URLSearchParams(window.location.search).get("next");
  // Only allow same-site relative paths to avoid open redirects.
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/admin";
}

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await requestJson("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      router.replace(safeNextPath());
      router.refresh();
    } catch (loginError) {
      setError(friendlyError(loginError, "We couldn't sign you in."));
      setLoading(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center px-4 py-10 sm:px-6">
      <div className="absolute right-4 top-4 sm:right-6 sm:top-6"><ThemeToggle /></div>
      <div className="w-full max-w-md">
        <div className="mb-7 flex justify-center"><Logo size="lg" layout="vertical" showText /></div>
        <Card className="p-6 sm:p-8">
          <div className="text-center">
            <h1 className="text-xl font-bold tracking-tight text-foreground">Admin sign in</h1>
            <p className="mt-2 text-sm leading-6 text-muted">Sign in to manage documents and signing links.</p>
          </div>
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <FieldLabel htmlFor="admin-username">Username</FieldLabel>
              <Input id="admin-username" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" required autoFocus disabled={loading} />
            </div>
            <div>
              <FieldLabel htmlFor="admin-password">Password</FieldLabel>
              <div className="relative">
                <Input id="admin-password" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" className="pr-12" required disabled={loading} />
                <button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-[10px] text-muted hover:text-foreground" aria-label={showPassword ? "Hide password" : "Show password"}>
                  {showPassword ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
                </button>
              </div>
            </div>
            {error && <InlineAlert message={error} />}
            <Button type="submit" size="lg" className="w-full" disabled={loading || !username || !password}>
              {loading ? <Spinner className="h-4 w-4" /> : <LogIn className="h-5 w-5" aria-hidden="true" />}
              {loading ? "Signing in…" : "Sign in"}
            </Button>
          </form>
          <div className="mt-6 flex items-start gap-2 border-t border-border pt-5 text-xs leading-5 text-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            <p>Signatories don&apos;t need an account. They open their signing link and enter the password you share with them.</p>
          </div>
        </Card>
      </div>
    </main>
  );
}
