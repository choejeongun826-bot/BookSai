import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
export type PaymentAttempt={trade:string; purpose:"rental"|"buyout"; result:"success"|"failed"|"cancelled"; requestKey:string};
export interface PaymentProvider { confirm(client:SupabaseClient, attempt:PaymentAttempt):Promise<string|null>; }
export const mockPaymentProvider:PaymentProvider={
  async confirm(client,{trade,purpose,result,requestKey}){
    const {error}=await client.rpc("mock_trade_payment",{p_trade:trade,p_purpose:purpose,p_result:result,p_key:requestKey});
    return error?.message ?? null;
  }
};
