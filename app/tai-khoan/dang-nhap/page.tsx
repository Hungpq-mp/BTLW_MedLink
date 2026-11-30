import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { AuthForm } from "../../quan-ly/auth-form";

export const metadata: Metadata = {
  title: "Đăng nhập — MedLink",
  description: "Đăng nhập vào tài khoản cộng đồng MedLink.",
};

export default async function CommunitySignInPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session?.user) redirect("/");

  return <AuthForm mode="sign-in" audience="community" />;
}
