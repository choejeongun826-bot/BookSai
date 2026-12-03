import { createHash, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import * as webpush from "web-push";

export const dynamic="force-dynamic";
export const maxDuration=60;
type Delivery={notification_id:string;subscription_id:string;endpoint:string;auth_key:string;p256dh:string};
export async function GET(request: Request){
 const secret=process.env.CRON_SECRET, value=request.headers.get("authorization")||"";
 const digest=(s:string)=>createHash("sha256").update(s).digest();
 if(!secret || !timingSafeEqual(digest(value),digest("Bearer "+secret))) return new Response("Unauthorized",{status:401});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)return new Response("Service unavailable",{status:503});
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:created,error}=await db.rpc("generate_reminders");
 if(error)return new Response("Reminder job failed",{status:500});
 const publicKey=process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,privateKey=process.env.VAPID_PRIVATE_KEY,subject=process.env.VAPID_SUBJECT;
 let delivered=0, failures=0;
 if(publicKey&&privateKey&&subject){
   const batch=await db.rpc("claim_push_batch");
   if(batch.error)return new Response("Push queue unavailable",{status:500});
   const rows=batch.data as Delivery[];
   for(let i=0;i<rows.length;i+=12)await Promise.all(rows.slice(i,i+12).map(async(row)=>{
     try{
       await webpush.sendNotification({endpoint:row.endpoint,keys:{auth:row.auth_key,p256dh:row.p256dh}},JSON.stringify({id:row.notification_id}),{TTL:86400,timeout:6500,vapidDetails:{subject,publicKey,privateKey}});
       const {error}=await db.from("push_deliveries").delete().eq("subscription_id",row.subscription_id).eq("notification_id",row.notification_id);
       if(error)failures++;else delivered++;
     }catch(err){
       if(err instanceof webpush.WebPushError && (err.statusCode===410||err.statusCode===404))await db.from("push_subscriptions").delete().eq("id",row.subscription_id);
       else failures++;
     }
   }));
 }
 return Response.json({created,delivered,failures},{headers:{"Cache-Control":"no-store"}});
}
