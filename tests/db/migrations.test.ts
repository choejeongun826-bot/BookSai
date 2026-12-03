import { expect, test } from "vitest";
import { openTestDatabase } from "./harness";
test("모든 마이그레이션을 적용하고 공개 스키마 테이블의 RLS를 검사한다", async()=>{
  const db=await openTestDatabase();
  try {
    const {rows}=await db.query<{name:string}>("select relname as name from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity");
    expect(rows).toEqual([]);
    expect((await db.query("select to_regclass('public.book_listings') as t")).rows).toEqual([{t:"book_listings"}]);
  } finally { await db.close(); }
});
