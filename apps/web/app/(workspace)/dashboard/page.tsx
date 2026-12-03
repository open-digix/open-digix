import { connection } from "next/server";
import { redirect } from "next/navigation";

export default async function DashboardPage() {
  await connection();
  redirect("/apps");
}
