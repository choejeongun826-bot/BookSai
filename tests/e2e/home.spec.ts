import {test,expect} from "@playwright/test";
import { mkdir } from "node:fs/promises";
for(const [name,width,height] of [["mobile",390,844],["desktop",1440,1000]] as const){
 test("홈과 검색 · "+name,async({page})=>{
    await page.setViewportSize({width,height});await page.goto("/");
    await expect(page.getByRole("heading",{level:1})).toBeVisible();
    await expect(page.getByRole("navigation",{name:name==="mobile"?"모바일 메뉴":"주 메뉴"})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await mkdir("docs/screens",{recursive:true});await page.screenshot({path:"docs/screens/home-"+name+".png"});
    await page.getByRole("textbox",{name:"교재 검색"}).fill("생물학");await page.getByRole("button",{name:"검색",exact:true}).click();
    await expect(page).toHaveURL(/\/auth(?:\?|$)/);
 });
}
