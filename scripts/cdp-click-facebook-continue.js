#!/usr/bin/env node
import CDP from 'chrome-remote-interface';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const client = await CDP({ host: '127.0.0.1', port: 9222 });

try {
  const { Runtime, Page, Input } = client;
  await Promise.all([Runtime.enable(), Page.enable()]);

  await Page.navigate({ url: 'https://www.facebook.com/' });
  await Page.loadEventFired().catch(() => undefined);
  await sleep(3000);

  const rectResult = await Runtime.evaluate({
    expression: `(() => {
      const nodes = [...document.querySelectorAll('div[role="button"], button, a')];
      const el = nodes.find((node) =>
        ((node.innerText || node.textContent || '').trim() === 'Continue') ||
        ((node.getAttribute('aria-label') || '').trim().startsWith('Continue'))
      );
      if (!el) return null;
      el.scrollIntoView({block:'center', inline:'center'});
      const r = el.getBoundingClientRect();
      return {x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height};
    })()`,
    returnByValue: true,
  });

  const rect = rectResult.result.value;
  if (!rect) {
    console.log('CONTINUE_BUTTON_NOT_FOUND');
    process.exit(2);
  }

  await Input.dispatchMouseEvent({ type: 'mouseMoved', x: rect.x, y: rect.y });
  await Input.dispatchMouseEvent({ type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  await Input.dispatchMouseEvent({ type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
  console.log(`CDP_CLICK_SENT x=${rect.x} y=${rect.y}`);

  await sleep(10000);

  const url = await Runtime.evaluate({ expression: 'location.href', returnByValue: true });
  const text = await Runtime.evaluate({ expression: 'document.body ? document.body.innerText.slice(0,2000) : ""', returnByValue: true });
  console.log('URL=' + url.result.value);
  console.log('TEXT_START=');
  console.log(text.result.value);
} finally {
  await client.close();
}
