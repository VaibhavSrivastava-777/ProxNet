import { NextResponse } from "next/server";

/**
 * ProxNet's one service worker: web push, opening notifications, and offline support.
 *
 * A page scope holds a single worker, so push and caching must live in the same script. The address
 * must stay the same: existing push subscriptions belong to the registration made with it.
 */
export async function GET() {
  const config = JSON.stringify({
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "",
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "",
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "",
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "",
  });
  // Development builds reuse file names, so their files must not be cached.
  const cacheFiles = process.env.NODE_ENV === "production";

  const script = `
const CONFIG = ${config};
const CACHE_FILES = ${cacheFiles};
const CACHE = 'proxnet-static-v2';
const MAX_CACHED = 200;
const origin = self.location.origin;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('proxnet-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// ---- Opening a notification ----
// Registered before Firebase, whose own handler only focuses the app without opening the right page.
self.addEventListener('notificationclick', (event) => {
  event.stopImmediatePropagation();
  event.notification.close();
  const data = event.notification.data || {};
  const fcm = data.FCM_MSG || {};
  const raw = (fcm.data && fcm.data.url) || (fcm.fcmOptions && fcm.fcmOptions.link) || data.url || '/';
  let targetUrl = origin + '/';
  try {
    const parsed = new URL(raw, origin);
    if (parsed.origin === origin) targetUrl = parsed.href;
  } catch (err) {}
  event.waitUntil(openTarget(targetUrl));
});

async function openTarget(targetUrl) {
  const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const open = all.filter((c) => c.url.startsWith(origin + '/'));
  let client = open.find((c) => c.focused) || open.find((c) => c.visibilityState === 'visible') || open[0];
  if (client) {
    try {
      client = (await client.focus()) || client;
      // The open app changes page itself, which is instant. Only an older page needs a full load.
      if (await askPageToOpen(client, targetUrl)) return;
      if (await client.navigate(targetUrl)) return;
    } catch (err) {}
  }
  await self.clients.openWindow(targetUrl);
}

function askPageToOpen(client, targetUrl) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(false), 1500);
    channel.port1.onmessage = () => { clearTimeout(timer); resolve(true); };
    client.postMessage({ type: 'proxnet:open', url: targetUrl.slice(origin.length) }, [channel.port2]);
  });
}

// ---- Faster loads and offline ----
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== origin) return;
  if (CACHE_FILES && url.pathname.startsWith('/_next/static/')) {
    // These file names change with their content, so a cached copy is never out of date.
    event.respondWith(fromCache(request));
  } else if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => offlinePage()));
  }
});

async function fromCache(request) {
  const cache = await caches.open(CACHE).catch(() => null);
  const hit = cache && (await cache.match(request));
  if (hit) return hit;
  const response = await fetch(request);
  if (cache && response.ok) {
    const copy = response.clone();
    cache.put(request, copy).then(async () => {
      const keys = await cache.keys();
      await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_CACHED)).map((k) => cache.delete(k)));
    }).catch(() => {});
  }
  return response;
}

function offlinePage() {
  const html = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ProxNet</title>'
    + '<style>body{font:16px/1.5 system-ui,sans-serif;margin:0;min-height:100vh;display:grid;place-items:center;text-align:center;background:#f3f2ef;color:#191919}'
    + 'button{font:600 16px system-ui;border:0;border-radius:24px;padding:12px 28px;background:#0a66c2;color:#fff}'
    + '@media(prefers-color-scheme:dark){body{background:#121212;color:#e8e8e8}}</style>'
    + '<main><h1 style="font-size:20px">You are offline</h1><p>Check your connection, then try again.</p><button onclick="location.reload()">Try again</button></main></html>';
  return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

// ---- Push ----
if (CONFIG.apiKey && CONFIG.messagingSenderId) {
  importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js');
  firebase.initializeApp(CONFIG);

  firebase.messaging().onBackgroundMessage((payload) => {
    // Firebase has already shown any push that has a notification part. Showing it here again was a duplicate.
    if (payload.notification) return;
    const data = payload.data || {};
    if (!data.title && !data.body) return;
    return self.registration.showNotification(data.title || 'ProxNet', {
      body: data.body || '',
      icon: origin + '/logo.png',
      badge: origin + '/icons/icon-96.png',
      ...(data.threadId ? { tag: 'chat-' + data.threadId } : {}),
      data,
    });
  });
}
`;

  return new NextResponse(script, {
    headers: {
      "Content-Type": "application/javascript",
      "Service-Worker-Allowed": "/",
      "Cache-Control": "public, max-age=0, must-revalidate",
    },
  });
}
