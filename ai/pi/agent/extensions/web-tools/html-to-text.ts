// Block-level elements become paragraph breaks; <br> becomes a line break.
// Everything else (inline tags) is stripped so the page reads like plain text.
const BLOCK_TAGS = [
  "p", "div", "section", "article", "aside", "header", "footer", "nav", "main",
  "h1", "h2", "h3", "h4", "h5", "h6",
  "ul", "ol", "li", "blockquote", "pre", "figure", "figcaption",
  "table", "thead", "tbody", "tfoot", "tr", "dl", "dt", "dd",
  "form", "fieldset", "address", "details", "summary", "hr",
];

// Matches a full opening or closing tag. Quoted attribute values are treated as
// opaque, so a raw '>' inside quotes does not end the tag. Without this, sites
// like Wikipedia embed raw '>' in data-* attributes (e.g. data-mw) and the
// stripper would split the tag mid-attribute, leaking attribute text as content.
const TAG_RE =
  /<\/?[a-zA-Z][^\s/>]*(?:\s+[^\s=<>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>]+))?)*\s*\/?>/g;

const BLOCK_TAG_RE = new RegExp(`^</?(?:${BLOCK_TAGS.join("|")})(?=[\\s/>]|$)`, "i");
const BR_TAG_RE = /^<br(?=[\s/>]|$)/i;

export function htmlToText(html: string): string {
  // drop script/style content entirely
  let text = html.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "");
  text = text.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "");

  // comments and doctype are not content
  text = text.replace(/<!--[\s\S]*?-->/g, "");
  text = text.replace(/<!DOCTYPE[^>]*>/gi, "");

  // <br> becomes a line break, block tags become paragraph breaks,
  // everything else is replaced with a space
  text = text.replace(TAG_RE, (tag) => {
    if (BR_TAG_RE.test(tag)) return "\n";
    if (BLOCK_TAG_RE.test(tag)) return "\n\n";
    return " ";
  });

  // collapse runs of spaces/tabs (incl. non-breaking spaces) within lines, trim line ends
  text = text.replace(/[ \t\xa0]+/g, " ");
  text = text
    .split("\n")
    .map((line) => line.trim())
    .join("\n");

  // collapse runs of blank lines to a single blank line
  text = text.replace(/\n{3,}/g, "\n\n");

  return text.trim();
}
