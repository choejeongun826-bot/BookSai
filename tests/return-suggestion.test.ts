import {test,expect} from "vitest";
import {suggestedReturnTime} from "@/lib/return-suggestion";
test("반납기한을 넘지 않는 가장 늦은 동일 한국 요일·시간을 제안한다",()=>{
 expect(suggestedReturnTime("2026-03-01T15:30:00Z","2026-06-17",Date.parse("2026-05-01"))).toBe("2026-06-15T00:30");
 expect(suggestedReturnTime("2026-03-01T15:30:00Z","2026-06-15",Date.parse("2026-06-14T16:00Z"))).toBe("");
});
