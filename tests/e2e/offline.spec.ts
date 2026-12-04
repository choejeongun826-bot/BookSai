import { expect, test, type Page } from '@playwright/test';
import { live, login } from './live-helpers';

async function readyWorker(page: Page) {
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

async function cachedPaths(page: Page) {
  return page.evaluate(async () => {
    const paths: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) paths.push(new URL(request.url).pathname);
    }
    return paths;
  });
}

test('오프라인에서 원래 주소의 가입 화면을 다시 연다', async ({ page, context }) => {
  await page.goto('/auth?mode=signup');
  const signup = page.getByRole('heading', { name: '학교 이메일로 가입' });
  await expect(signup).toBeVisible();
  await readyWorker(page);
  const original = page.url();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: '인터넷 연결을 확인해 주세요' })).toBeVisible();
  const retry = page.getByRole('button', { name: '다시 시도' });
  await retry.click();
  await expect(page.getByRole('status')).toHaveText('아직 인터넷에 연결되지 않았습니다.');
  await context.setOffline(false);
  await retry.click();
  await expect(signup).toBeVisible();
  await expect(page).toHaveURL(original);
  expect(await cachedPaths(page)).toEqual(['/offline.html']);
});

test('인증된 학생의 개인 페이지가 오프라인 캐시에 남지 않는다', async ({ browser, baseURL }) => {
  test.skip(!live, '시드 학생과 로컬 Supabase가 필요합니다.');
  const page = await login(browser, baseURL!, 'borrower', 390);
  try {
    await page.goto('/me');
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText(/님의 마이페이지/);
    const privateHeading = await heading.innerText();
    await readyWorker(page);
    await page.context().setOffline(true);
    await page.reload();
    await expect(heading).toHaveText('인터넷 연결을 확인해 주세요');
    await expect(page.getByText(privateHeading, { exact: true })).toHaveCount(0);
    expect(await cachedPaths(page)).toEqual(['/offline.html']);
    await page.context().setOffline(false);
    await page.getByRole('button', { name: '다시 시도' }).click();
    await expect(heading).toHaveText(privateHeading);
  } finally {
    await page.context().close();
  }
});
