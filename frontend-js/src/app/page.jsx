"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuthContext } from "@/lib/auth/AuthHook";

function getLandingPath(user) {
  const roles = user?.data?.roles ?? [];
  const elevatedRole = roles.find((role) => ["super_admin", "admin"].includes(role.key));
  const selectedRole = elevatedRole ?? roles[0];
  const path = selectedRole?.landing_path;

  return typeof path === "string" && path !== "/" && /^\/(?!\/)[A-Za-z0-9_\/-]*$/.test(path)
    ? path
    : "/dashboard";
}

export default function Page() {
  const router = useRouter();
  const { user, loading, authenticated } = useAuthContext();

  useEffect(() => {
    if (!loading) {
      router.replace(authenticated ? getLandingPath(user) : "/dashboard");
    }
  }, [authenticated, loading, router, user]);

  return null;
}
