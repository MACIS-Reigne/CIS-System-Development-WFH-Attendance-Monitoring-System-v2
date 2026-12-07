"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AppLoader } from "@/components/custom/AppLoader";
import { useAuthContext } from "./AuthHook";
export function AuthGuard({ children }) {
  const router = useRouter();
  const { authenticated, loading } = useAuthContext();

  useEffect(() => {
    if (!loading && !authenticated) {
      router.replace(process.env.NEXT_PUBLIC_MAT_GALLERY ?? "");
    }
  }, [authenticated, loading, router]);

  if (loading || !authenticated) {
    return <AppLoader label="Securing your workspace…" variant="screen" />;
  }

  return <>{children}</>;
}
