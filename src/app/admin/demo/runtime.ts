import "server-only";
export function isLocalDemo(){
 if(process.env.NODE_ENV!=="development")return false;
 return ["http://127.0.0.1:55321","http://localhost:55321","http://[::1]:55321"].includes((process.env.NEXT_PUBLIC_SUPABASE_URL||"").replace(/\/$/,""));
}
