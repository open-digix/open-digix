import { connection } from "next/server";
import { redirect } from "next/navigation";

export default async function ReportsPage() {
  await connection();
  redirect("/apps");
}
