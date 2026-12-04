import { expect, test, type Page } from '@playwright/test';
import { live, login } from './live-helpers';

test.skip(!live, '로컬 Supabase 시드와 인증 계정이 필요합니다.');

const isbn = '9799990000015';
// EAN-13 symbol for the first seeded book, including its start, center and end guards.
const symbol = [
  '101', '0111011', '0010111', '0010111', '0001011', '0010111', '0001101',
  '01010', '1110010', '1110010', '1110010', '1110010', '1100110', '1001110', '101',
].join('');

async function makePhoto(page: Page, bars: string) {
  return page.evaluate(pattern => {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 240;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'black';
    for (let i = 0; i < pattern.length; i++) {
      if (pattern[i] === '1') ctx.fillRect(50 + i * 4, 30, 4, 180);
    }
    return canvas.toDataURL('image/png');
  }, bars);
}

async function openForm(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'BarcodeDetector', { configurable: true, value: undefined });
  });
  await page.goto('/books/new');
  await expect(page.locator('input[name=isbn]')).toBeVisible();
}

test('기본 바코드 인식기 없이 사진 속 ISBN을 조회하고 빈 사진은 다시 선택할 수 있다', async ({ browser, baseURL }) => {
  const page = await login(browser, baseURL!, 'owner', 390);
  try {
    await openForm(page);
    const photo = page.getByLabel('바코드 사진 선택', { exact: true });
    const upload = async (bars: string) => {
      const data = await makePhoto(page, bars);
      await photo.setInputFiles({
        name: 'book-back.png', mimeType: 'image/png', buffer: Buffer.from(data.split(',')[1], 'base64'),
      });
    };
    await upload('');
    await expect(page.getByText(/ISBN을 찾지 못했습니다/)).toBeVisible();
    await expect(page.locator('input[name=isbn]')).toHaveValue('');
    await upload(symbol);
    await expect(page.locator('input[name=isbn]')).toHaveValue(isbn);
    await expect(page.getByLabel('교재명', { exact: true })).toHaveValue('경제학의 이해');
  } finally {
    await page.context().close();
  }
});

test('카메라 영상에서 ISBN을 인식해 조회한 뒤 촬영을 종료한다', async ({ browser, baseURL }) => {
  const page = await login(browser, baseURL!, 'owner', 390);
  try {
    await openForm(page);
    const image = await makePhoto(page, symbol);
    const track = await page.evaluateHandle(async imageURL => {
      const frame = new Image();
      frame.src = imageURL;
      await frame.decode();
      const canvas = document.createElement('canvas');
      canvas.width = frame.width;
      canvas.height = frame.height;
      const ctx = canvas.getContext('2d')!;
      const stream = canvas.captureStream(10);
      const videoTrack = stream.getVideoTracks()[0];
      const timer = window.setInterval(() => {
        if (videoTrack.readyState === 'ended') window.clearInterval(timer);
        else ctx.drawImage(frame, 0, 0);
      }, 100);
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => stream });
      return videoTrack;
    }, image);
    await page.getByRole('button', { name: '바코드 스캔', exact: true }).click();
    await expect(page.locator('input[name=isbn]')).toHaveValue(isbn, { timeout: 15000 });
    await expect(page.getByLabel('교재명', { exact: true })).toHaveValue('경제학의 이해');
    await expect.poll(() => track.evaluate(value => value.readyState)).toBe('ended');
  } finally {
    await page.context().close();
  }
});
