// アプリとしてホーム画面に追加できるようにするためのサービスワーカー。
// データはいつもGASから最新を取るので、ここでは何もためない（通信はそのまま通す）。
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
