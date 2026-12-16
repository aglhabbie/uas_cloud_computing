"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import AuthForm from "@/components/auth-form";
import { apiRequest, setSession, User } from "@/lib/api";

export default function RegisterPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(email: string, password: string, name: string) {
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ token: string; user: User }>("/auth/register", {
        method: "POST",
        body: JSON.stringify({ name, email, password }),
      });
      setSession(result.token, result.user);
      router.replace("/");
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <AuthForm mode="register" error={error} busy={busy} onSubmit={submit} />;
}
