#!/usr/bin/env node
import CDP from 'chrome-remote-interface';
import fs from 'node:fs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getArg(name, fallback = undefined) {
  const prefix = `--${name}=`;
  const found = process.argv.find((item) => item.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

function readText() {
  const direct = getArg('text', process.env.FACEBOOK_POST_TEXT || '');
  const file = getArg('text-file', process.env.FACEBOOK_POST_TEXT_FILE || '');
  if (direct.trim()) return direct.trim();
  if (file.trim()) return fs.readFileSync(file.trim(), 'utf8').trim();
  return '';
}

const text = readText();
const cdpUrl = new URL(getArg('cdp', process.env.CHROME_CDP_URL || 'http://127.0.0.1:9222'));
const profileUrl = getArg('profile-url', process.env.FACEBOOK_PROFILE_URL || 'https://www.facebook.com/me');
const dryRun = String(getArg('dry-run', process.env.DRY_RUN || 'false')).toLowerCase() === 'true';

if (!text) {
  console.error('Missing post text. Use --text="..." or --text-file=out/next-post.txt');
  process.exit(1);
}

async function evalJs(Runtime, expression) {
  const result = await Runtime.evaluate({
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || 'Runtime.evaluate failed');
  }
  return result.result.value;
}

async function navigate(Page, url, waitMs = 5000) {
  await Page.navigate({ url });
  await Page.loadEventFired().catch(() => undefined);
  await sleep(waitMs);
}

async function pageText(Runtime) {
  return evalJs(Runtime, `document.body ? document.body.innerText : ''`);
}

async function clickCenter(Runtime, selector) {
  return evalJs(Runtime, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    for (const type of ['mouseover', 'mousedown', 'mouseup', 'click']) {
      el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y }));
    }
    return true;
  })()`);
}

async function clickByText(Runtime, textOptions) {
  const options = Array.isArray(textOptions) ? textOptions : [textOptions];
  return evalJs(Runtime, `(() => {
    const wanted = ${JSON.stringify(options.map((x) => x.toLowerCase()))};
    const nodes = [...document.querySelectorAll('div[role="button"], span, button, a')];
    const el = nodes.find((node) => {
      const value = ((node.innerText || node.textContent || node.ariaLabel || '') + '').trim().toLowerCase();
      return wanted.some((text) => value === text || value.includes(text));
    });
    if (!el) return false;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const clickable = el.closest('div[role="button"], button, a') || el;
    clickable.click();
    return true;
  })()`);
}

async function verifyLoggedIn(Runtime) {
  const textContent = await pageText(Runtime);
  const loggedOutSignals = [
    'Log into Facebook',
    'Log in to Facebook',
    'Forgotten password',
    'Forgot password',
    'Create new account',
    'Facebook helps you connect',
  ];
  const hasLogoutSignal = loggedOutSignals.some((signal) => textContent.includes(signal));
  const hasLoggedInSignal = ['What\'s on your mind', 'Photo/video', 'Friends', 'Reels', 'Stories'].some((signal) => textContent.includes(signal));
  return { ok: hasLoggedInSignal && !hasLogoutSignal, hasLoggedInSignal, hasLogoutSignal };
}

async function fillComposer(Runtime, message) {
  return evalJs(Runtime, `(() => {
    const message = ${JSON.stringify(message)};
    const boxes = [...document.querySelectorAll('[contenteditable="true"], textarea')];
    const box = boxes.find((node) => {
      const label = node.getAttribute('aria-label') || '';
      const text = node.innerText || node.value || '';
      return label.toLowerCase().includes('what') || label.toLowerCase().includes('mind') || text.length === 0;
    }) || boxes[0];
    if (!box) return false;
    box.focus();
    if (box.isContentEditable) {
      document.execCommand('selectAll', false, null);
      document.execCommand('insertText', false, message);
    } else {
      box.value = message;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return true;
  })()`);
}

async function openComposer(Runtime) {
  const selectors = [
    `div[aria-label*="What's on your mind"]`,
    'div[role="button"][aria-label*="mind"]',
    'div[role="button"]',
  ];
  for (const selector of selectors) {
    const clicked = await clickCenter(Runtime, selector).catch(() => false);
    if (clicked) {
      await sleep(2500);
      const body = await pageText(Runtime);
      if (body.includes('Create post') || body.includes('Post') || body.includes("What's on your mind")) return true;
    }
  }
  return clickByText(Runtime, ["What's on your mind", 'Create post']);
}

async function publish(Runtime, message) {
  const opened = await openComposer(Runtime);
  if (!opened) throw new Error('Could not open Facebook composer');
  await sleep(2500);

  const filled = await fillComposer(Runtime, message);
  if (!filled) throw new Error('Could not fill Facebook composer');
  await sleep(1500);

  if (dryRun) {
    console.log('DRY_RUN=true, composer filled but not posted.');
    return;
  }

  const posted = await clickByText(Runtime, ['Post']);
  if (!posted) throw new Error('Could not click Post button');
  await sleep(8000);
}

async function verifyPost(Page, Runtime, profileUrl, message) {
  await navigate(Page, profileUrl, 6000);
  const body = await pageText(Runtime);
  return body.includes(message.slice(0, Math.min(message.length, 120)));
}

const client = await CDP({ host: cdpUrl.hostname, port: Number(cdpUrl.port || 9222) });

try {
  const { Page, Runtime, DOM } = client;
  await Promise.all([Page.enable(), Runtime.enable(), DOM.enable()]);

  await navigate(Page, profileUrl, 6500);
  const login = await verifyLoggedIn(Runtime);
  if (!login.ok) {
    throw new Error(`Facebook session is not logged in or not ready. loggedInSignal=${login.hasLoggedInSignal} logoutSignal=${login.hasLogoutSignal}`);
  }

  await publish(Runtime, text);

  if (dryRun) {
    console.log('DRAFT_FILLED_NOT_POSTED');
    console.log(text);
  } else {
    const verified = await verifyPost(Page, Runtime, profileUrl, text);
    if (!verified) {
      console.error('UNVERIFIED: post action completed, but profile did not show expected text');
      process.exitCode = 2;
    } else {
      console.log('VERIFIED_POSTED_FACEBOOK_PERSONAL');
      console.log(text);
    }
  }
} catch (error) {
  console.error(`FAILED: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.close();
}
