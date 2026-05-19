#!/usr/bin/env node
import CDP from 'chrome-remote-interface';
import fs from 'node:fs';

function getArg(name, fallback = undefined) {
  const prefix = `--${name}=`;
  const found = process.argv.find((item) => item.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

const cookieFile = getArg('cookies', process.env.FACEBOOK_COOKIES_FILE || 'facebook-cookies.json');
const cdpUrl = new URL(getArg('cdp', process.env.CHROME_CDP_URL || 'http://127.0.0.1:9222'));

if (!fs.existsSync(cookieFile)) {
  console.error(`Cookie file not found: ${cookieFile}`);
  process.exit(1);
}

function normalizeSameSite(value) {
  if (!value) return undefined;
  const text = String(value).toLowerCase();
  if (text.includes('strict')) return 'Strict';
  if (text.includes('lax')) return 'Lax';
  if (text.includes('none') || text.includes('no_restriction')) return 'None';
  return undefined;
}

function normalizeCookie(cookie) {
  const domain = cookie.domain || '.facebook.com';
  const normalized = {
    name: cookie.name,
    value: String(cookie.value ?? ''),
    domain,
    path: cookie.path || '/',
    secure: Boolean(cookie.secure ?? true),
    httpOnly: Boolean(cookie.httpOnly ?? cookie.httpOnly),
  };

  const expires = cookie.expires ?? cookie.expirationDate ?? cookie.expiry;
  if (expires && Number(expires) > 0) normalized.expires = Number(expires);

  const sameSite = normalizeSameSite(cookie.sameSite);
  if (sameSite) normalized.sameSite = sameSite;

  return normalized;
}

const raw = JSON.parse(fs.readFileSync(cookieFile, 'utf8'));
const cookies = Array.isArray(raw) ? raw : raw.cookies;

if (!Array.isArray(cookies) || cookies.length === 0) {
  console.error('Cookie JSON must be an array or an object with a cookies array');
  process.exit(1);
}

const requiredNames = new Set(['c_user', 'xs']);
const foundNames = new Set(cookies.map((cookie) => cookie.name));
const missing = [...requiredNames].filter((name) => !foundNames.has(name));

if (missing.length) {
  console.error(`Cookie file is missing important Facebook login cookies: ${missing.join(', ')}`);
  console.error('Import may still run, but Facebook probably will not be logged in.');
}

const client = await CDP({ host: cdpUrl.hostname, port: Number(cdpUrl.port || 9222) });

try {
  const { Network, Page, Runtime } = client;
  await Promise.all([Network.enable(), Page.enable(), Runtime.enable()]);

  await Page.navigate({ url: 'https://www.facebook.com/' });
  await Page.loadEventFired().catch(() => undefined);

  const normalizedCookies = cookies
    .filter((cookie) => cookie.name && cookie.value !== undefined)
    .map(normalizeCookie);

  await Network.setCookies({ cookies: normalizedCookies });
  await Page.navigate({ url: 'https://www.facebook.com/me' });
  await Page.loadEventFired().catch(() => undefined);

  await new Promise((resolve) => setTimeout(resolve, 5000));
  const result = await Runtime.evaluate({
    expression: `document.body ? document.body.innerText : ''`,
    returnByValue: true,
  });

  const body = result.result.value || '';
  const loggedOutSignals = ['Log into Facebook', 'Log in to Facebook', 'Forgot password', 'Create new account'];
  const hasLogoutSignal = loggedOutSignals.some((signal) => body.includes(signal));
  const hasLoggedInSignal = ["What's on your mind", 'Friends', 'Photo/video', 'Stories', 'Reels'].some((signal) => body.includes(signal));

  if (hasLoggedInSignal && !hasLogoutSignal) {
    console.log('FACEBOOK_COOKIES_IMPORTED_LOGGED_IN');
  } else {
    console.log('FACEBOOK_COOKIES_IMPORTED_BUT_LOGIN_UNVERIFIED');
    console.log('If Facebook shows checkpoint/2FA/CAPTCHA, finish it manually in the same browser profile.');
  }
} catch (error) {
  console.error(`FAILED_IMPORT_COOKIES: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.close();
}
