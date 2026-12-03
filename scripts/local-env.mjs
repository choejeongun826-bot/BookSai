// Map the CLI's ephemeral localhost credentials to the Next.js environment without printing them.
import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";

const status=JSON.parse(execFileSync("supabase",["status","--output","json"],{encoding:"utf8",stdio:["ignore","pipe","inherit"]}));
const url=new URL(status.API_URL);
if(!["127.0.0.1","localhost"].includes(url.hostname)||url.port!=="55321"||url.protocol!=="http:")throw Error("책사이 로컬 스택 주소를 확인하세요.");
const values={
  NEXT_PUBLIC_SUPABASE_URL:url.origin,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:status.PUBLISHABLE_KEY || status.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY:status.SERVICE_ROLE_KEY || status.SECRET_KEY,
  NEXT_PUBLIC_SITE_URL:"http://127.0.0.1:3000",
  CRON_SECRET:randomBytes(24).toString("hex")
};
if(Object.values(values).some(v=>!v || /[\r\n]/.test(v)))throw Error("로컬 Supabase 키를 찾지 못했습니다.");
await writeFile(".env.local",Object.entries(values).map(([k,v])=>k+"="+v).join("\n")+"\n",{flag:"wx",mode:0o600});
console.log("책사이 전용 로컬 연결 설정을 .env.local에 저장했습니다.");
