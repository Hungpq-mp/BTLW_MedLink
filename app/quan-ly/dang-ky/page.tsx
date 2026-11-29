import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { AuthForm } from "../auth-form";

export const metadata: Metadata = {
  title: "Tạo tài khoản nhà thuốc — MedLink",
  description: "Tạo tài khoản để kết nối nhà thuốc với mạng lưới MedLink.",
};

export default async function PharmacySignUpPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session?.user) redirect("/quan-ly");

  return <AuthForm mode="sign-up" />;
}
