"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

async function adminClient() {
  const db = await createClient();
  const { data, error } = await db.rpc("is_admin");
  if (error || data !== true) throw new Error("관리자 권한을 확인하세요.");
  return db;
}
function finish(tab: string, success: boolean) {
  revalidatePath("/admin");
  redirect("/admin?section=" + encodeURIComponent(tab) + "&notice=" + (success ? "saved" : "invalid"));
}
export async function manage(data: FormData) {
  const db = await adminClient();
  const values = Object.fromEntries([...data].filter(([,v]) => typeof v === "string"));
  const { error } = await db.rpc("admin_manage", { p_kind: values.kind, p_reason: values.reason, p_data: values });
  finish(String(values.section || "members"), !error);
}

function imageFormat(bytes: Uint8Array) {
  if ([0x89,0x50,0x4e,0x47,13,10,26,10].every((b,i)=>bytes[i]===b)) return ["png","image/png"];
  if (bytes[0]===255 && bytes[1]===216 && bytes[2]===255) return ["jpg","image/jpeg"];
  if (String.fromCharCode(...bytes.slice(0,4))==="RIFF" && String.fromCharCode(...bytes.slice(8,12))==="WEBP") return ["webp","image/webp"];
  return null;
}
export async function saveAd(data: FormData) {
  const db = await adminClient();
  const form = Object.fromEntries([...data].filter(([,value]) => typeof value === "string"));
  let url: URL;
  try { url = new URL(String(form.url)); } catch { return finish("ads", false); }
  if (url.protocol !== "https:" || url.username || url.password || !String(form.reason || "").trim()) return finish("ads",false);
  let image = "";
  const file = data.get("banner");
  if (file instanceof File && file.size) {
    if (file.size>2097152) return finish("ads",false);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const format = imageFormat(bytes);
    if (!format) return finish("ads",false);
    image = crypto.randomUUID()+"."+format[0];
    const { error } = await db.storage.from("campus-ads").upload(image,bytes,{ contentType:format[1] });
    if (error) return finish("ads",false);
  }
  if (!form.id && !image) return finish("ads",false);
  const { error } = await db.rpc("admin_save_ad", {
    p_data:{ ...form,image,url:url.href,active:form.active==="on" },p_reason:form.reason
  });
  finish("ads",!error);
}
