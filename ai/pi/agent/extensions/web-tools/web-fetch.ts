import TurndownService from "turndown";
import { gfm } from "@joplin/turndown-plugin-gfm";
import { createDocument } from "@mixmark-io/domino";
import { decodeHtmlEntities } from "./common.ts";
import { writeFile } from "node:fs/promises";

const MAX_CHARS = 25_000;

const CHROME_TAGS = ["script", "style", "noscript", "nav", "aside", "footer", "form", "iframe"];
const TRACKING_PARAM_RE = /^(?:utm_.+|fbclid|gclid|msclkid)$/;

// Converts HTML to Markdown, keeping links in place. `origin` is used to turn
// relative links into absolute ones. Chrome tags (nav, footer, aside, forms,
// etc.) are dropped, links and images that carry no information (e.g. "#",
// "javascript:") lose their markup but keep their text, and tracking params
// (utm_*, fbclid, gclid, msclkid) are stripped from URLs so the output stays
// short for the model.
function createConverter(origin?: string): TurndownService {
  const td = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced" });
  td.use(gfm);
  td.remove(CHROME_TAGS);
  // The GFM tables plugin keeps tables that contain block-level content (lists,
  // headings, code blocks) as raw HTML wrapped in a div, which pollutes the
  // output — layout tables like Wikipedia's main page hit this. Degrade those
  // to the content of their cells instead: each cell becomes its own block.
  // Rules added after the plugin take precedence over both its table rule and
  // its keep() fallback.
  td.addRule("blockTables", {
    filter: (node) =>
      node.nodeName === "TABLE" &&
      node.querySelector("ul, ol, h1, h2, h3, h4, h5, h6, hr, blockquote, pre") !== null,
    replacement: (_content, node) => {
      const cells = node.querySelectorAll("td, th");
      const parts = [...cells]
        .map((cell) => td.turndown(cell.innerHTML).trim())
        .filter((part) => part !== "");
      return `\n\n${parts.join("\n\n")}\n\n`;
    },
  });
  td.addRule("links", {
    filter: (node) => node.nodeName === "A" && node.getAttribute("href") !== null,
    replacement: (content, node) => {
      const href = node.getAttribute("href") || "";
      if (href === "#" || href.startsWith("javascript:")) return content;
      let url: URL | null = null;
      try {
        url = origin ? new URL(href, origin) : null;
      } catch {
        url = null;
      }
      if (url) {
        for (const key of [...url.searchParams.keys()]) {
          if (TRACKING_PARAM_RE.test(key)) url.searchParams.delete(key);
        }
      }
      const finalHref = url ? url.href : href;
      const title = node.getAttribute("title");
      return `[${content}](${finalHref}${title ? ` "${title}"` : ""})`;
    },
  });
  td.addRule("images", {
    filter: "img",
    replacement: (_content, node) => {
      const alt = node.getAttribute("alt") || "";
      const src = node.getAttribute("src") || "";
      if (!alt || !src) return "";
      let finalSrc = src;
      try {
        if (origin) finalSrc = new URL(src, origin).href;
      } catch {
        finalSrc = src;
      }
      return `![${alt}](${finalSrc})`;
    },
  });
  return td;
}

// Keeps only the main content: when the page has a <main> element everything
// outside it is page chrome, so only <main> is converted. The title and meta
// description survive as YAML frontmatter so the model knows which page it is
// looking at. Pages without <main> (or with an empty one) are converted whole
// minus the chrome tags.
export function htmlToText(html: string, origin?: string): string {
  const doc = createDocument(html);
  const title = doc.querySelector("title")?.textContent?.trim();
  const description = doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim();

  const td = createConverter(origin);
  const main = doc.querySelector("main");
  let text = main ? td.turndown(main.outerHTML).trim() : "";
  if (text === "") text = td.turndown(doc.body.outerHTML).trim();

  const frontmatter: string[] = [];
  if (title) frontmatter.push(`title: ${JSON.stringify(title)}`);
  if (description) frontmatter.push(`meta:\n  description: ${JSON.stringify(description)}`);
  const header = frontmatter.length > 0 ? `---\n${frontmatter.join("\n")}\n---\n\n` : "";
  return (header + text).trim();
}

export const webFetch = async (url: string) => {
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
        content: [{ type: "text" as const, text: `Error: HTTP ${res.status} ${res.statusText}` }],
        details: {},
        isError: true,
      };
    }
    const ct = res.headers.get("content-type") || "";
    let text = await res.text();
    if (ct.includes("html")) {
      // res.url is the final URL after redirects, so relative links resolve against the right origin
      text = htmlToText(text, res.url);
    } else {
      text = decodeHtmlEntities(text);
    }

    // Write full content to /tmp if it exceeds MAX_CHARS
    if (text.length > MAX_CHARS) {
      const timestamp = Math.floor(Date.now() / 1000);
      const filename = `webfetch-${timestamp}.md`;
      const filepath = `/tmp/${filename}`;
      await writeFile(filepath, text, "utf8");
      const preview = text.slice(0, MAX_CHARS);
      return {
        content: [
          { type: "text" as const, text: preview },
          { type: "text" as const, text: `\n\n[Full content saved to ${filepath}. Use read tool to access the complete response.]` }
        ],
        details: {}
      };
    }

    return { content: [{ type: "text" as const, text }], details: {} };
  } catch (e) {
    return {
      content: [{ type: "text" as const, text: `Error: ${(e as Error).message}` }],
      details: {},
      isError: true,
    };
  }
};
