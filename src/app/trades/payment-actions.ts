"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { mockPaymentProvider } from "@/lib/trade-payment-provider";
function finish(trade:string,error?:string|null):never{
 redirect("/trades/"+trade+(error?"?error="+encodeURIComponent(error):""));
}
export async function payment(form:FormData){
 const trade=z.uuid().parse(form.get("trade"));
 const attempt=z.object({purpose:z.enum(["rental","buyout"]),result:z.enum(["success","failed","cancelled"]),requestKey:z.uuid()}).safeParse(Object.fromEntries(form));
 if(!attempt.success)finish(trade,"결제 선택을 확인해 주세요.");
 const db=await createClient();
 finish(trade,await mockPaymentProvider.confirm(db,{trade,...attempt.data}));
}
export async function progress(form:FormData){
 const trade=z.uuid().parse(form.get("trade")), action=form.get("action");
 const db=await createClient();
 if(action==="handover"||action==="return"){
   const {error}=await db.rpc("confirm_trade",{p_trade:trade,p_kind:action,p_version:z.coerce.number().int().positive().parse(form.get("version"))});
   finish(trade,error?.message);
 }
 if(action==="cancel"||action==="settle"){
   const {error}=await db.rpc(action==="cancel"?"consent_cancel":"settle_mock_trade",{p_trade:trade});finish(trade,error?.message);
 }
 const choice=z.enum(["request","approve","decline"]).safeParse(action);
 if(!choice.success)finish(trade,"인수 조건을 확인해 주세요.");
 const amount=choice.data==="request"?z.coerce.number().int().min(0).max(10000000).parse(form.get("amount")):null;
 const {error}=await db.rpc("trade_buyout",{p_trade:trade,p_action:choice.data,p_amount:amount,p_terms:form.get("terms")});
 finish(trade,error?.message);
}
export async function relist(form:FormData){
 const trade=z.uuid().parse(form.get("trade"));
 const db=await createClient();
 const {error}=await db.rpc("relist_returned_book",{p_trade:trade,p_at:String(form.get("available"))+":00+09:00",p_due:form.get("due"),p_location:form.get("location")});finish(trade,error?.message);
}
