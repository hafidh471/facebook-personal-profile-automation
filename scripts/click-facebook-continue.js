#!/usr/bin/env node
import CDP from 'chrome-remote-interface';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const client = await CDP({ host: '127.0.0.1', port: 9222 });

async function evalJs(Runtime, expression) {
  const result = await Runtime.evaluate({ expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text || 'Runtime error');
  return result.result.value;
}

try {
  const { Runtime, Page } = client;
  await Promise.all([Runtime.enable(), Page.enable()]);

  await Page.navigate({ url: 'https://www.facebook.com/' });
  await Page.loadEventFired().catch(() => undefined);
  await sleep(3000);

  const clicked = await evalJs(Runtime, `(() => {
    const nodes = [...document.querySelectorAll('div[role="button"], button, a, span')];
    const el = nodes.find((node) => ((node.innerText || node.textContent || '').trim() === 'Continue'));
    if (!el) return false;
    const target = el.closest('div[role="button"], button, a') || el;
    target.scrollIntoView({block:'center', inline:'center'});
    target.click();
    return true;
  })()`);

  console.log(`CONTINUE_CLICKED=${clicked}`);
  await sleep(8000);

  const url = await evalJs(Runtime, 'location.href');
  const text = await evalJs(Runtime, 'document.body ? document.body.innerText.slice(0,1500) : ""');
  console.log('URL=' + url);
  console.log('TEXT_START=');
  console.log(text);
} finally {
  await client.close();
}
