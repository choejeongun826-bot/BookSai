"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export async function markRead(form: FormData) {
  const db = await createClient();
  const id = form.get("id");
  const {error} = await db.rpc("read_notification",{p_id:id?z.uuid().parse(id):null});
  if(error) throw new Error("읽음 상태를 저장할 수 없습니다.");
  revalidatePath("/notifications");
}
export async function openAlert(form: FormData) {
  const db = await createClient();
  const id = z.uuid().parse(form.get("id"));
  const {data} = await db.from("notifications").select("transaction_id").eq("id",id).single();
  if(!data) redirect("/notifications");
  await markRead(form);
  redirect("/trades/"+data.transaction_id);
}
export async function savePreferences(form: FormData) {
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user) redirect("/auth");
  const {error}=await db.from("notification_preferences").upsert({user_id:user.id,chat:form.has("chat"),reminders:form.has("reminders")});
  if(error) throw new Error("알림 설정을 저장할 수 없습니다.");
  revalidatePath("/notifications");
  redirect("/notifications?saved=1");
}
