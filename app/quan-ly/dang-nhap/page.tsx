import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = {
  title: "Đăng nhập nhà thuốc — MedLink",
  description: "Đăng nhập an toàn vào không gian quản lý nhà thuốc của MedLink.",
};

export default async function PharmacySignInPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session?.user) redirect("/quan-ly");

  return <AuthForm mode="sign-in" />;
}
