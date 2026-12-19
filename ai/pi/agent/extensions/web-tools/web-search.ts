import { mkdir, readFile, writeFile } from "node:fs/promises";
import { request } from "node:https";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { decodeHtmlEntities } from "./common.ts";

// weighted-random user agent data cached for 1 week
const USER_AGENTS_URL = "https://useragents.me/api";
const USER_AGENTS_CACHE_PATH = join(
  homedir(),
  ".cache",
  "pi",
  "web-tools",
  "user-agents.json",
);
const USER_AGENTS_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 1 week
const FALLBACK_USER_AGENT = "Mozilla/5.0 (compatible)";

type DesktopUserAgent = {
  useragent: string;
  frequency: number;
  os: string | null;
  browser: string | null;
};
type UserAgentCache = { fetchedAt: number; userAgents: DesktopUserAgent[] };

const readUserAgentCache = async (): Promise<UserAgentCache | undefined> => {
  try {
    const cache = JSON.parse(await readFile(USER_AGENTS_CACHE_PATH, "utf8"));
    if (typeof cache.fetchedAt === "number" && Array.isArray(cache.userAgents))
      return cache;
  } catch {
    // no cache to use
  }
  return undefined;
};

const refreshUserAgentCache = async (): Promise<UserAgentCache> => {
  const res = await fetch(USER_AGENTS_URL, {
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  const json = await res.json();
  const cache = {
    fetchedAt: Date.now(),
    userAgents: json.response.common.desktop.data as DesktopUserAgent[],
  };

  await mkdir(dirname(USER_AGENTS_CACHE_PATH), { recursive: true });
  await writeFile(USER_AGENTS_CACHE_PATH, JSON.stringify(cache, null, 2));

  return cache;
};

// ignore old operating systems and null browser entries
const isUsableUserAgent = (ua: DesktopUserAgent) =>
  ua.browser !== null && ua.os !== "Windows XP" && ua.os !== "Windows 7";

const pickUserAgent = async () => {
  let cache = await readUserAgentCache();
  if (!cache || Date.now() - cache.fetchedAt > USER_AGENTS_MAX_AGE_MS) {
    try {
      cache = await refreshUserAgentCache();
    } catch {
      // keep using the stale cache if there is one, otherwise use FALLBACK_USER_AGENT
    }
  }
  const candidates = (cache?.userAgents ?? []).filter(isUsableUserAgent);
  const totalFrequency = candidates.reduce((sum, ua) => sum + ua.frequency, 0);
  if (totalFrequency <= 0) return FALLBACK_USER_AGENT;
  let roll = Math.random() * totalFrequency;
  for (const ua of candidates) {
    roll -= ua.frequency;
    if (roll < 0) return ua.useragent;
  }
  return candidates[candidates.length - 1].useragent;
};

const searchHeaders = (userAgent: string) => ({
  "User-Agent": userAgent,
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Sec-Fetch-Site": "same-origin",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-User": "?1",
  "Sec-Fetch-Dest": "document",
  Referer: "https://html.duckduckgo.com/",
  "Accept-Encoding": "gzip, deflate, br",
  "Accept-Language": "en-US,en;q=0.9",
});

type SearchResponse = {
  status: number;
  statusText: string;
  ok: boolean;
  body: string;
};

const MAX_REDIRECTS = 5;

const decodeBody = (buffer: Buffer, encoding: string | undefined) => {
  switch (encoding) {
    case "gzip":
      return gunzipSync(buffer);
    case "deflate":
      return inflateSync(buffer);
    case "br":
      return brotliDecompressSync(buffer);
    default:
      return buffer;
  }
};

const searchRequest = (
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal,
  redirectsLeft = MAX_REDIRECTS,
): Promise<SearchResponse> =>
  new Promise((resolve, reject) => {
    const req = request(url, { headers, signal }, (res) => {
      const status = res.statusCode ?? 0;
      const location = res.headers.location;

      if (status >= 300 && status < 400 && location) {
        res.resume();

        if (redirectsLeft === 0) return reject(new Error("Too many redirects"));

        return resolve(
          searchRequest(
            new URL(location, url).href,
            headers,
            signal,
            redirectsLeft - 1,
          ),
        );
      }

      const chunks: Buffer[] = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("error", reject);
      res.on("end", () => {
        try {
          const body = decodeBody(
            Buffer.concat(chunks),
            res.headers["content-encoding"],
          ).toString("utf8");
          resolve({
            status,
            statusText: res.statusMessage ?? "",
            ok: status >= 200 && status < 300,
            body,
          });
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on("error", reject);
    req.end();
  });

// cache DDG's pagination token (vqd) + the corresponding userAgent to avoid making multiple requests for pages > 1
const PAGINATION_TOKEN_TTL_MS = 5 * 60 * 1000;
const paginationTokens = new Map<
  string,
  { vqd: string; kl: string; userAgent: string; expiresAt: number }
>();

const isBotChallenge = (res: SearchResponse, html: string) =>
  res.status === 202 || html.includes('id="challenge-form"');

const rateLimitError = (userAgent: string) => ({
  content: [
    {
      type: "text" as const,
      text: `Error: DuckDuckGo is rate limiting requests (it returned a bot challenge). Wait a while before searching again. User-Agent used: ${userAgent}`,
    },
  ],
  details: {},
  isError: true,
});

const pruneExpiredPaginationTokens = () => {
  const now = Date.now();
  for (const [query, token] of paginationTokens) {
    if (token.expiresAt <= now) paginationTokens.delete(query);
  }
};

const rememberPaginationToken = (
  query: string,
  html: string,
  userAgent: string,
) => {
  const vqd = html.match(/name="vqd" value="([^"]+)"/i)?.[1];
  if (!vqd) return undefined;

  const kl = html.match(/name="kl" value="([^"]+)"/i)?.[1] ?? "wt-wt";
  const token = {
    vqd,
    kl,
    userAgent,
    expiresAt: Date.now() + PAGINATION_TOKEN_TTL_MS,
  };
  paginationTokens.set(query, token);
  return token;
};

const MIN_SEARCH_INTERVAL_MS = 2_000;
const SEARCH_JITTER_RANGE_MS = 1_500;
let nextAllowedSearchAt = 0;

export const throttleSearch = async (): Promise<void> => {
  const waitMs = nextAllowedSearchAt - Date.now();
  if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
  nextAllowedSearchAt =
    Date.now() +
    MIN_SEARCH_INTERVAL_MS +
    Math.random() * SEARCH_JITTER_RANGE_MS;
};

export const webSearch = async (query: string, page?: number) => {
  await throttleSearch();
  pruneExpiredPaginationTokens();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const base = "https://html.duckduckgo.com/html/";
    const pageNumber = typeof page === "number" && page >= 1 ? page : 1;

    let res: SearchResponse;
    let userAgent: string;
    if (pageNumber <= 1) {
      userAgent = await pickUserAgent();
      res = await searchRequest(
        `${base}?q=${encodeURIComponent(query)}`,
        searchHeaders(userAgent),
        controller.signal,
      );
    } else {
      let token = paginationTokens.get(query);
      if (!token || token.expiresAt <= Date.now()) {
        const tokenUserAgent = await pickUserAgent();
        const tokenRes = await searchRequest(
          `${base}?q=${encodeURIComponent(query)}`,
          searchHeaders(tokenUserAgent),
          controller.signal,
        );
        if (!tokenRes.ok) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Error: HTTP ${tokenRes.status} ${tokenRes.statusText}`,
              },
            ],
            details: {},
            isError: true,
          };
        }

        token = rememberPaginationToken(query, tokenRes.body, tokenUserAgent);
        if (!token) {
          if (isBotChallenge(tokenRes, tokenRes.body))
            return rateLimitError(tokenUserAgent);

          return {
            content: [
              {
                type: "text" as const,
                text: "Error: DuckDuckGo did not return a pagination token.",
              },
            ],
            details: {},
            isError: true,
          };
        }
        await throttleSearch();
      }
      const { vqd, kl } = token;
      userAgent = token.userAgent;
      const offset = (pageNumber - 1) * 10;
      res = await searchRequest(
        `${base}?q=${encodeURIComponent(query)}&s=${offset}&dc=${offset + 1}&v=l&o=json&api=d.js&vqd=${encodeURIComponent(vqd)}&kl=${encodeURIComponent(kl)}&nextParams=`,
        searchHeaders(userAgent),
        controller.signal,
      );
    }

    if (!res.ok) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Error: HTTP ${res.status} ${res.statusText}`,
          },
        ],
        details: {},
        isError: true,
      };
    }
    const body = res.body;
    if (pageNumber <= 1) rememberPaginationToken(query, body, userAgent);
    const titleRe =
      /class="result__title"[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
    const snippetRe = /class="result__snippet"[^>]*>([\s\S]*?)<\/div>/;
    const titles: Array<{ link: string; title: string; snippet: string }> = [];
    let m: RegExpExecArray | null;
    while ((m = titleRe.exec(body)) && titles.length < 10) {
      let link = m[1];
      let finalLink = link;
      try {
        const url = new URL(link, "https://html.duckduckgo.com/");
        if (url.searchParams.has("uddg")) {
          finalLink = decodeURIComponent(url.searchParams.get("uddg") || link);
        } else {
          finalLink = url.href;
        }
      } catch (e) {
        // fallback to link if URL parsing fails
      }
      // Look for the excerpt/snippet within this result's block
      const nextTitleIndex = body.indexOf('class="result__title"', m.index + 1);
      const block = body.slice(
        m.index,
        nextTitleIndex === -1 ? body.length : nextTitleIndex,
      );
      const snippetMatch = snippetRe.exec(block);
      titles.push({
        link: finalLink,
        title: decodeHtmlEntities(m[2].replace(/<[^>]+>/g, "").trim()),
        snippet: snippetMatch
          ? decodeHtmlEntities(snippetMatch[1].replace(/<[^>]+>/g, "").trim())
          : "",
      });
    }
    if (titles.length === 0) {
      if (isBotChallenge(res, body)) return rateLimitError(userAgent);
      return {
        content: [{ type: "text" as const, text: "No results found" }],
        details: {},
      };
    }
    const results = titles.map((t) => ({
      title: t.title,
      sourceUrl: t.link,
      excerpt: t.snippet,
    }));
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            {
              results: results,
              reminder:
                "IMPORTANT: Use web_fetch on the most relevant sourceUrls to verify evidence.",
            },
            null,
            2,
          ),
        },
      ],
      details: {},
    };
  } catch (e) {
    return {
      content: [
        { type: "text" as const, text: `Error: ${(e as Error).message}` },
      ],
      details: {},
      isError: true,
    };
  } finally {
    clearTimeout(timer);
  }
};
