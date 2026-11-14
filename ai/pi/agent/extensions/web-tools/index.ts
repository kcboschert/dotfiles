// original source: https://github.com/itayinbarr/little-coder/blob/main/.pi/extensions/extra-tools/index.ts
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "@sinclair/typebox";
import { htmlToText } from "./html-to-text.ts";

const decodeHtmlEntities = (str: string) => {
  const entities: Record<string, string> = {
    '&quot;': '"',
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&apos;': "'",
    '&#39;': "'",
    '&#x27;': "'",
    '&nbsp;': ' ',
  };
  return str.replace(/&[a-z0-9]+;|&#[0-9]+;|&#x[0-9a-f]+;/gi, (match) => {
    if (entities[match]) return entities[match];
    if (match.startsWith('&#x')) {
      const code = parseInt(match.slice(3, -1), 16);
      return isNaN(code) || code > 0x10FFFF ? match : String.fromCodePoint(code);
    }
    if (match.startsWith('&#')) {
      const code = parseInt(match.slice(2, -1), 10);
      return isNaN(code) || code > 0x10FFFF ? match : String.fromCodePoint(code);
    }
    return match;
  });
};

// cache DDG's pagination token (vqd) to avoid making multiple requests for pages > 1
const PAGINATION_TOKEN_TTL_MS = 5 * 60 * 1000;
const paginationTokens = new Map<string, { vqd: string; kl: string; expiresAt: number }>();

const isBotChallenge = (res: Response, html: string) =>
  res.status === 202 || html.includes('id="challenge-form"');

const rateLimitError = () => ({
  content: [{ type: "text" as const, text: "Error: DuckDuckGo is rate limiting requests (it returned a bot challenge). Wait a while before searching again." }],
  details: {},
  isError: true,
});

const pruneExpiredPaginationTokens = () => {
  const now = Date.now();
  for (const [query, token] of paginationTokens) {
    if (token.expiresAt <= now) paginationTokens.delete(query);
  }
};

const rememberPaginationToken = (query: string, html: string) => {
  const vqd = html.match(/name="vqd" value="([^"]+)"/i)?.[1];
  if (!vqd) return undefined;
  const kl = html.match(/name="kl" value="([^"]+)"/i)?.[1] ?? "wt-wt";
  const token = { vqd, kl, expiresAt: Date.now() + PAGINATION_TOKEN_TTL_MS };
  paginationTokens.set(query, token);
  return token;
};

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "web_fetch",
    label: "WebFetch",
    description: "Fetch a URL and return its text content (HTML stripped, paragraph and line breaks kept). Capped at 25K chars.",
    parameters: Type.Object({
      url: Type.String({ description: "URL to fetch" }),
      prompt: Type.Optional(Type.String({ description: "Hint for what to extract (informational)" })),
    }),
    async execute(_id, { url }) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30_000);
        const res = await fetch(url, {
          headers: { "User-Agent": "pi-coding-agent/0.1" },
          redirect: "follow",
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!res.ok) {
          return {
            content: [{ type: "text", text: `Error: HTTP ${res.status} ${res.statusText}` }],
            details: {},
            isError: true,
          };
        }
        const ct = res.headers.get("content-type") || "";
        let text = await res.text();
        let links: Array<{ url: string; text: string }> = [];
        let seenUrls = new Set<string>();
        if (ct.includes("html")) {
          const linkRe = /<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
          let m: RegExpExecArray | null;
          while ((m = linkRe.exec(text)) && links.length < 100) {
            const url = m[1];
            if (!seenUrls.has(url)) {
              seenUrls.add(url);
              links.push({
                url: url,
                text: decodeHtmlEntities(m[2].replace(/<[^>]+>/g, "").trim()),
              });
            }
          }

          text = htmlToText(text);
        }
        if (text.length > 25_000) text = text.slice(0, 25_000);
        text = decodeHtmlEntities(text);
        let linksText = links.length > 0 ? "\n\nLinks found on page:\n" + links.map(l => `- ${l.text} (${l.url})`).join("\n") : "";
        return { content: [{ type: "text", text: text + linksText }], details: { links } };
      } catch (e) {
        return {
          content: [{ type: "text", text: `Error: ${(e as Error).message}` }],
          details: {},
          isError: true,
        };
      }
    },
  });

  pi.registerTool({
    name: "web_search",
    label: "WebSearch",
    description: "Search the web via DuckDuckGo and return results as JSON. Supports an optional page number. ALWAYS call the web_fetch tool on the most relevant excerpts' sourceUrl after calling this tool.",
    parameters: Type.Object({
      query: Type.String({ description: "Search query" }),
      page: Type.Optional(
        Type.Integer({ description: "Page number of results to retrieve (1-based)", default: 1, minimum: 1 })
      ),
    }),
    async execute(_id, { query, page }) {
      pruneExpiredPaginationTokens();
      // The timer stays active until every request and body read is done.
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30_000);
      try {
        const base = "https://html.duckduckgo.com/html/";
        const pageNumber = typeof page === "number" && page >= 1 ? page : 1;

        let res: Response;
        if (pageNumber <= 1) {
          res = await fetch(`${base}?q=${encodeURIComponent(query)}`, {
            headers: { "User-Agent": "Mozilla/5.0 (compatible)" },
            redirect: "follow",
            signal: controller.signal,
          });
        } else {
          let token = paginationTokens.get(query);
          if (!token || token.expiresAt <= Date.now()) {
            const tokenRes = await fetch(`${base}?q=${encodeURIComponent(query)}`, {
              headers: { "User-Agent": "Mozilla/5.0 (compatible)" },
              redirect: "follow",
              signal: controller.signal,
            });
            if(!tokenRes.ok) {
              return {
                content: [{ type: "text", text: `Error: HTTP ${tokenRes.status} ${tokenRes.statusText}`}],
                details: {},
                isError: true,
              };
            }
            const tokenHtml = await tokenRes.text();
            token = rememberPaginationToken(query, tokenHtml);
            if (!token) {
              if (isBotChallenge(tokenRes, tokenHtml)) return rateLimitError();
              return {
                content: [{ type: "text", text: "Error: DuckDuckGo did not return a pagination token."}],
                details: {},
                isError: true,
              };
            }
          }
          const { vqd, kl } = token;
          const offset = (pageNumber - 1) * 10;
          res = await fetch(
            `${base}?q=${encodeURIComponent(query)}&s=${offset}&dc=${offset + 1}&v=l&o=json&api=d.js&vqd=${encodeURIComponent(vqd)}&kl=${encodeURIComponent(kl)}&nextParams=`,
            {
              headers: { "User-Agent": "Mozilla/5.0 (compatible)" },
              redirect: "follow",
              signal: controller.signal,
            },
          );
        }

        if (!res.ok) {
          return {
            content: [{ type: "text", text: `Error: HTTP ${res.status} ${res.statusText}` }],
            details: {},
            isError: true,
          };
        }
        const body = await res.text();
        if (pageNumber <= 1) rememberPaginationToken(query, body);
        const titleRe = /class="result__title"[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
        const snippetRe = /class="result__snippet"[^>]*>([\s\S]*?)<\/div>/;
        const titles: Array<{ link: string; title: string; snippet: string }> = [];
        let m: RegExpExecArray | null;
        while ((m = titleRe.exec(body)) && titles.length < 10) {
          let link = m[1];
          let finalLink = link;
          try {
            const url = new URL(link, "https://html.duckduckgo.com/");
            if (url.searchParams.has('uddg')) {
              finalLink = decodeURIComponent(url.searchParams.get('uddg') || link);
            } else {
              finalLink = url.href;
            }
          } catch (e) {
            // fallback to link if URL parsing fails
          }
          // Look for the excerpt/snippet within this result's block
          const nextTitleIndex = body.indexOf('class="result__title"', m.index + 1);
          const block = body.slice(m.index, nextTitleIndex === -1 ? body.length : nextTitleIndex);
          const snippetMatch = snippetRe.exec(block);
          titles.push({
            link: finalLink,
            title: decodeHtmlEntities(m[2].replace(/<[^>]+>/g, "").trim()),
            snippet: snippetMatch ? decodeHtmlEntities(snippetMatch[1].replace(/<[^>]+>/g, "").trim()) : "",
          });
        }
        if (titles.length === 0) {
          if (isBotChallenge(res, body)) return rateLimitError();
          return {
            content: [{ type: "text", text: "No results found" }],
            details: {},
          };
        }
        const results = titles.map((t) => ({
          title: t.title,
          sourceUrl: t.link,
          excerpt: t.snippet,
        }));
        return { content: [{ type: "text", text: JSON.stringify(results, null, 2) }], details: {} };
      } catch (e) {
        return {
          content: [{ type: "text", text: `Error: ${(e as Error).message}` }],
          details: {},
          isError: true,
        };
      } finally {
        clearTimeout(timer);
      }
    },
  });
}
