import type { Metadata } from "next";
import { Suspense } from "react";
import { Auth } from "@/components/auth";

export const metadata: Metadata = { title: "حساب جديد" };
export default function Page() { return <Suspense><Auth register /></Suspense>; }
