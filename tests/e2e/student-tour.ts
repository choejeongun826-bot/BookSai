import type { Page } from '@playwright/test';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const scenes: Record<string, string> = {
  'campus-home': '캠퍼스 홈', 'listing-form': '교재 등록', 'listing-detail': '교재 상세',
  'rental-request': '대여 신청', 'trade-detail': '거래 상세', 'return': '반납 확인',
};
const output = '.tmp/student-tour';
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

export async function exportStudentScene(page: Page, name: string) {
  if (!Object.hasOwn(scenes, name) || process.env.BOOKSAI_LIVE_E2E !== '1') return;
  const backend = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
  if (!localHosts.has(backend.hostname) || !localHosts.has(new URL(page.url()).hostname)) {
    throw new Error('시연 화면은 로컬 테스트 계정에서만 저장합니다.');
  }

  const sources = await page.locator('#content img').evaluateAll(images =>
    [...new Set(images.map(image => (image as HTMLImageElement).currentSrc))]);
  const covers: Record<string, string> = {};
  for (const source of sources) {
    if (!source) continue;
    const url = new URL(source);
    if (url.origin !== backend.origin || !url.pathname.startsWith('/storage/v1/object/sign/book-photos/')) continue;
    const response = await page.request.get(source, { maxRedirects: 0 });
    const mime = response.headers()['content-type']?.split(';')[0];
    if (!response.ok() || !['image/jpeg','image/png','image/webp'].includes(mime)) throw new Error('교재 표지 저장 실패');
    covers[source] = 'data:' + mime + ';base64,' + (await response.body()).toString('base64');
    await response.dispose();
  }

  const { body, css } = await page.evaluate(({ covers, scenes, name }) => {
    const allowed = new Set(('div section header main nav footer aside article a span p h1 h2 h3 h4 ul ol li strong b small i em br dl dt dd ' +
      'img form button fieldset legend label input select option textarea details summary time table thead tbody tr th td ' +
      'svg path line rect circle polyline polygon ellipse g').split(' '));
    const attributes = new Set('class id aria-label aria-hidden aria-current alt width height viewBox fill stroke stroke-width stroke-linecap stroke-linejoin d x y x1 x2 y1 y2 cx cy r rx ry points'.split(' '));

    // Construct fresh markup from visible presentation elements. Framework payloads, form actions,
    // hidden inputs, cookies, storage addresses and event handlers have no representation here.
    function snapshot(node: Node): Node | null {
      if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent || '');
      if (!(node instanceof Element) || !allowed.has(node.localName) || node.matches('[hidden], input[type=hidden], input[type=password]')) return null;
      const target = document.createElementNS(node.namespaceURI, node.localName === 'form' ? 'div' : node.localName);
      for (const attr of node.attributes) if (attributes.has(attr.name)) target.setAttribute(attr.name, attr.value);
      if (node instanceof HTMLImageElement && covers[node.currentSrc]) target.setAttribute('src', covers[node.currentSrc]);
      if (node instanceof HTMLAnchorElement) {
        const path = new URL(node.href).pathname;
        let scene = '';
        if (path === '/') scene = 'campus-home';
        if (path === '/books/new') scene = 'listing-form';
        if (path === '/trades/new') scene = 'rental-request';
        if (path.startsWith('/books/') && node.textContent?.includes('캠퍼스 생물학 실습')) scene = 'listing-detail';
        if (scene) target.setAttribute('href', scene + '.html');
      }
      if (node.matches('button,input,select,textarea')) target.setAttribute('disabled','');
      if (node instanceof HTMLInputElement) {
        target.setAttribute('type',node.type);
        if (node.type !== 'file') target.setAttribute('value',node.value);
        if (node.checked) target.setAttribute('checked','');
        target.setAttribute('placeholder',node.placeholder);
      }
      if (node instanceof HTMLOptionElement && node.selected) target.setAttribute('selected','');
      if (node instanceof HTMLTextAreaElement) target.textContent = node.value;
      else for (const child of node.childNodes) {
        const copy = snapshot(child);
        if (copy) target.append(copy);
      }
      return target;
    }
    const wrapper = document.createElement('div');
    const nav = document.createElement('nav');
    nav.className = 'tour-scenes';
    nav.setAttribute('aria-label','학생 시연 장면');
    const title = document.createElement('strong');
    title.textContent = '학생 시연 · 읽기 전용';
    nav.append(title);
    for (const [id, label] of Object.entries(scenes)) {
      const link = document.createElement('a');
      link.href = id + '.html';
      link.textContent = label;
      if (id === name) link.setAttribute('aria-current','page');
      nav.append(link);
    }
    wrapper.append(nav);
    for (const el of document.querySelectorAll('header.top, nav.mobile-nav, #content')) {
      const copy = snapshot(el);
      if (copy) wrapper.append(copy);
    }
    const css = Array.from(document.styleSheets)
      .filter(sheet => !sheet.href || new URL(sheet.href).origin === location.origin)
      .flatMap(sheet => Array.from(sheet.cssRules, rule => rule.cssText))
      .filter(rule => !/url\s*\(|@import|@font-face/i.test(rule)).join('\n');
    return { body: wrapper.innerHTML, css };
  }, { covers, scenes, name });

  await mkdir(join(output,'fonts'), {recursive:true});
  for (const weight of ['Regular','Bold']) {
    const filename = 'Pretendard-' + weight + '.woff2';
    await copyFile(join('node_modules/pretendard/dist/web/static/woff2',filename),join(output,'fonts',filename));
  }
  await copyFile('node_modules/pretendard/dist/LICENSE.txt',join(output,'fonts','LICENSE.txt'));
  const tourCss = [
    "@font-face{font-family:Pretendard;src:url('fonts/Pretendard-Regular.woff2')}@font-face{font-family:Pretendard;src:url('fonts/Pretendard-Bold.woff2');font-weight:700}",
    '.tour-scenes{display:flex;align-items:center;gap:14px;overflow-x:auto;padding:7px 4%;background:#193b60;color:white;white-space:nowrap;font-size:14px}',
    '.tour-scenes a{padding:5px 2px;color:inherit}.tour-scenes a[aria-current]{text-decoration:underline;text-underline-offset:4px}.tour-scenes strong{margin-right:8px}',
  ].join('\n');
  const policy = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'self'; form-action 'none'; base-uri 'none'";
  const doc = '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="' + policy + '"><title>' + scenes[name] + ' · 책사이 학생 시연</title><style>' + css + '\n' + tourCss + '</style><body>' + body + '</body></html>';
  await writeFile(join(output,name + '.html'),doc);
}
