import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { startTour } from './student-tour.mjs';

const server = await startTour();
const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined});
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({viewport:{width,height:900}});
    await page.route(/^https?:/, route => {
      assert.equal(new URL(route.request().url()).origin,origin);
      return route.continue();
    });
    await page.goto(origin);
    await page.getByRole('heading',{name:'최근 등록된 교재'}).waitFor();
    const covers = await page.locator('#content img').evaluateAll(images => images.filter(img => img.complete && img.naturalWidth > 0).length);
    assert.ok(covers > 0,'교재 표지가 있는 인증 학생 홈이어야 합니다.');
    const tour = page.getByRole('navigation',{name:'학생 시연 장면'});
    const scenes = await tour.locator('a').allTextContents();
    assert.equal(scenes.length,6);
    for (const name of scenes) {
      await tour.getByRole('link',{name,exact:true}).click();
      await tour.getByRole('link',{name,exact:true,current:'page'}).waitFor();
      assert.equal(await page.locator('script,iframe,form,input:not(:disabled),button:not(:disabled)').count(),0);
      assert.ok(await page.locator('#content').innerText());
    }
    await page.close();
    console.log('학생 시연 6개 화면 확인 · 너비 ' + width);
  }
} finally {
  await browser.close();
  server.close();
}
