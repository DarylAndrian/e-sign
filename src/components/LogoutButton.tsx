"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/primitives";

export function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const logout = async () => {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/login");
    router.refresh();
  };

  return (
    <Button variant="ghost" size="icon" onClick={logout} disabled={busy} aria-label="Sign out" title="Sign out">
      <LogOut className="h-4 w-4" aria-hidden="true" />
    </Button>
  );
}
