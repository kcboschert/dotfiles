// original source: https://github.com/itayinbarr/little-coder/blob/main/.pi/extensions/extra-tools/index.ts
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "@sinclair/typebox";
import { webFetch } from "./web-fetch.ts";
import { webSearch } from "./web-search.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "web_fetch",
    label: "WebFetch",
    description: "Fetch a URL and return its content. HTML is converted to Markdown with links kept in place. Capped at 25K chars.",
    parameters: Type.Object({
      url: Type.String({ description: "URL to fetch" }),
      prompt: Type.Optional(Type.String({ description: "Hint for what to extract (informational)" })),
    }),
    async execute(_id, { url }) {
      return webFetch(url);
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
      return webSearch(query, page);
    },
  });
}
