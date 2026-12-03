import { connection } from "next/server";
import { redirect } from "next/navigation";

export default async function TasksPage() {
  await connection();
  redirect("/apps");
}
