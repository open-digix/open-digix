import { connection } from "next/server";
import { redirect } from "next/navigation";

export default async function RecordsPage() {
  await connection();
  redirect("/apps");
}
