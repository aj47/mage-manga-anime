import type { Metadata } from "next";
import { Showcase } from "@/components/Showcase";

export const metadata: Metadata = { title: "A manga page and its anime film, made with Koma" };

export default function Shared() {
  return <Showcase />;
}
