"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export async function requestRental(form: FormData) {
  const id = z.uuid().parse(form.get("listing"));
  const db = await createClient();
  const slot=form.get("slot");
  const choice=slot && slot!=="primary"?z.uuid().safeParse(slot):null;
  if(choice && !choice.success)redirect("/trades/new?listing="+id+"&error="+encodeURIComponent("인계 후보를 확인해 주세요."));
  const { data, error } = await db.rpc("request_rental", { p_listing: id, p_slot: choice?.data||null });
  if (error) redirect(`/trades/new?listing=${id}&error=${encodeURIComponent(error.message)}`);
  redirect(`/trades/${data}`);
}

export async function changeSchedule(form: FormData) {
  const id = z.uuid().parse(form.get("trade"));
  const action = z.enum(["cancel","approve","propose","accept"]).parse(form.get("action"));
  const at = form.get("time");
  const db = await createClient();
  const { error } = await db.rpc("trade_schedule", {
    p_trade:id, p_action:action, p_version:z.coerce.number().int().positive().parse(form.get("version")),
    p_at:at ? `${at}:00+09:00` : null, p_location:form.get("location") || null,
  });
  redirect(`/trades/${id}${error ? "?error="+encodeURIComponent(error.message) : ""}`);
}
