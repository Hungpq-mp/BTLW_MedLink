import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import PharmacySystem from "./pharmacy-system";

export const metadata: Metadata = {
  title: "Quản lý nhà thuốc — MedLink",
  description:
    "Không gian điều phối tồn kho, lô thuốc, phiếu nhập xuất và đề nghị điều chuyển của MedLink.",
};

export default async function PharmacyManagerPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) redirect("/quan-ly/dang-nhap");

  return (
    <PharmacySystem
      user={{ name: session.user.name, email: session.user.email }}
    />
  );
}
