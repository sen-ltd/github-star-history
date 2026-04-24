export const STRINGS = {
  en: {
    title: "GitHub Star History",
    subtitle: "Plot star growth for any GitHub repository, right in your browser. No server, no proxy.",
    repoLabel: "Repositories (one per line, or owner/repo)",
    repoPlaceholder: "facebook/react\nvuejs/vue\nsveltejs/svelte",
    tokenLabel: "GitHub PAT (optional, raises rate limit 60→5000/h)",
    tokenPlaceholder: "ghp_…",
    tokenHelp: "Stored in localStorage on this device only. Never sent anywhere except api.github.com.",
    plotBtn: "Plot",
    clearBtn: "Clear",
    cacheBtn: "Clear cache",
    exportBtn: "Export PNG",
    statusIdle: "Ready.",
    statusFetching: (slug) => `Fetching ${slug}…`,
    statusDone: (n) => `Done. Plotted ${n} ${n === 1 ? "repository" : "repositories"}.`,
    statusError: (msg) => `Error: ${msg}`,
    statusSampled: (slug, total) =>
      `${slug}: sampled subset of ${total.toLocaleString()} stars (GitHub API caps at 40,000 reachable stargazers).`,
    statusRate: (when) => `Rate limit hit. Resets at ${when.toLocaleString()}. Add a PAT above to raise the limit.`,
    statusNotFound: (slug) => `${slug}: not found, or private without sufficient token scope.`,
    invalidSlug: (s) => `Could not parse "${s}" as owner/repo or a github.com URL.`,
    legendTotal: (n) => `${n.toLocaleString()} ★`,
    emptyChart: "No data yet. Add a repository above to plot its star history.",
  },
  ja: {
    title: "GitHub Star 履歴",
    subtitle: "任意の GitHub リポジトリの star 成長をブラウザだけでプロット。サーバーもプロキシも経由しません。",
    repoLabel: "リポジトリ（1 行 1 つ、owner/repo 形式）",
    repoPlaceholder: "facebook/react\nvuejs/vue\nsveltejs/svelte",
    tokenLabel: "GitHub PAT（任意。レート制限を 60 → 5000/h に引き上げ）",
    tokenPlaceholder: "ghp_…",
    tokenHelp: "この端末の localStorage にのみ保存します。api.github.com 以外には一切送信しません。",
    plotBtn: "描画",
    clearBtn: "クリア",
    cacheBtn: "キャッシュ削除",
    exportBtn: "PNG 出力",
    statusIdle: "待機中。",
    statusFetching: (slug) => `${slug} を取得中…`,
    statusDone: (n) => `完了。${n} リポジトリを描画しました。`,
    statusError: (msg) => `エラー: ${msg}`,
    statusSampled: (slug, total) =>
      `${slug}: ${total.toLocaleString()} stars のうちサンプリング表示（GitHub API は 40,000 stargazer までしか辿れません）。`,
    statusRate: (when) => `レート制限に達しました。リセット時刻: ${when.toLocaleString()}。PAT を入力すると上限が上がります。`,
    statusNotFound: (slug) => `${slug}: 見つかりません（または PAT のスコープ不足のプライベート repo）。`,
    invalidSlug: (s) => `"${s}" を owner/repo または github.com URL として解釈できませんでした。`,
    legendTotal: (n) => `${n.toLocaleString()} ★`,
    emptyChart: "データがありません。上のフォームにリポジトリを入れて描画してください。",
  },
};

export function detectLang() {
  const url = new URL(globalThis.location?.href ?? "http://x/");
  const fromQuery = url.searchParams.get("lang");
  if (fromQuery === "ja" || fromQuery === "en") return fromQuery;
  const nav = (globalThis.navigator?.language ?? "en").toLowerCase();
  return nav.startsWith("ja") ? "ja" : "en";
}
