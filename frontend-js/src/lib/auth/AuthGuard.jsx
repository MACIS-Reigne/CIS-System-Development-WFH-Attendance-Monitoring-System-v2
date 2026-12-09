"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthContext } from "./AuthHook";
import AuthLoadingScreen from "@/components/auth/AuthLoadingScreen";

export function AuthGuard({ children }) {
  const router = useRouter();
  const { authenticated, loading, loggingOut } = useAuthContext();

  useEffect(() => {
    if (!loading && !authenticated) {
      router.replace(process.env.NEXT_PUBLIC_MAT_GALLERY ?? "");
    }
  }, [authenticated, loading, router]);

  if (loading || !authenticated) {
    return (
      <AuthLoadingScreen
        title={loggingOut ? "Signing out" : "Securing your workspace"}
        description={
          loggingOut
            ? "Ending your MAT Gallery session."
            : "Validating your session and permissions."
        }
      />
    );
  }

  return <>{children}</>;
}
