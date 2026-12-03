"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
export async function disputeAction(form:FormData){
 const id=z.uuid().parse(form.get("trade")); const db=await createClient();
 const body=String(form.get("details")??"").trim(),action=form.get("act");
 let error:{message:string}|null=null, path=id;
 if(action==="file")({error}=await db.rpc("file_report",{p_trade:id,p_kind:form.get("kind"),p_details:body}));
 else if(action==="resolve")({error}=await db.rpc("decide_report",{p_report:z.uuid().parse(form.get("report")),p_resolution:form.get("resolution"),p_reason:body}));
 else if(action==="appeal")({error}=await db.rpc("appeal_report",{p_report:z.uuid().parse(form.get("report")),p_reason:body}));
 else if(action==="reply")({error}=await db.rpc("reply_appeal",{p_appeal:z.uuid().parse(form.get("appeal")),p_reply:body}));
 else if(action==="offer"||action==="accept"){
   const response=await db.rpc("rerental_offer",{p_trade:id,p_action:action,p_at:form.get("at")?String(form.get("at"))+":00+09:00":null,p_location:form.get("location")});
   error=response.error;if(!error)path=z.uuid().parse(response.data);
 }else error={message:"처리 방법을 확인해 주세요."};
 redirect("/trades/"+path+(error?"?error="+encodeURIComponent(error.message):""));
}
