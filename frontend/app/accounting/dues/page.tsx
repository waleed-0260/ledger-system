import type { Metadata } from "next";
import { DuesView } from "@/components/dues-view";

export const metadata: Metadata = { title: "Credit / payable record" };

export default function DuesPage() {
  return <DuesView />;
}
