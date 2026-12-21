import type { Metadata } from "next";
import { BillsRegisterView } from "@/components/bills-register-view";

export const metadata: Metadata = { title: "Bills" };
export const instant = false;

export default async function BillsPage({
  searchParams,
}: PageProps<"/bills">) {
  const params = await searchParams;
  const vehicleNumber =
    typeof params.vehicle_number === "string" ? params.vehicle_number : "";

  return (
    <BillsRegisterView
      key={vehicleNumber}
      initialVehicleNumber={vehicleNumber}
    />
  );
}
