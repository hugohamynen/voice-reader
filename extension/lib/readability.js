/**
 * lib/readability.js — a Readability-style content extractor.
 *
 * We score block-level DOM nodes, keeping nodes with high text density
 * and penalising chrome (nav, aside, comments, share, footer, ads).
 *
 * This is a hand-rolled minimal port rather than bundling the full
 * @mozilla/readability because:
 *   - The full library is ~60KB minified and would bloat the content
 *     script on every page load, including non-article pages.
 *   - We only need paragraph text + preserved order, not Readability's
 *     full HTML sanitization + serialization pipeline.
 *   - Our player never re-inserts HTML, so there is no XSS surface from
 *     attribute preservation.
 *
 * Public API:
 *   window.KR_Readability.extract(doc) -> { title, paragraphs: [{ text, el }], byline, siteName }
 *
 * `paragraphs[i].el` is a reference to the live DOM node for the paragraph
 * so the highlighter can glow it in place without re-querying.
 */

(() => {
  if (self.KR_Readability) return;

  const NEGATIVE_CLASS_RE = /(^|[\s\-_])(comment|share|social|related|sidebar|promo|subscribe|newsletter|signup|paywall|popup|modal|cookie|banner|ad-|advert|footer|masthead|nav|breadcrumb|pagination|disqus|tools|share-|sharing|byline|author-info|meta|tags|taxonomy|read-more|metadata|hidden|skip)([\s\-_]|$)/i;
  const POSITIVE_CLASS_RE = /(^|[\s\-_])(article|post|story|content|entry|body|main|markdown|prose|text|page)([\s\-_]|$)/i;
  const BAD_TAGS = new Set(["NAV","ASIDE","FOOTER","HEADER","FORM","BUTTON","IFRAME","NOSCRIPT","SCRIPT","STYLE","SVG","VIDEO","AUDIO","OBJECT","EMBED","FIGURE","FIGCAPTION"]);
  const OK_TAGS  = new Set(["P","LI","BLOCKQUOTE","H2","H3","H4","DT","DD","PRE"]);

  const MIN_CHARS = 40;
  const MIN_WORDS = 8;

  /**
   * @param {Document} doc
   */
  function extract(doc) {
    if (!doc || !doc.body) return emptyResult();

    // 1. Pick a candidate container by scoring common patterns.
    const candidates = collectCandidates(doc);
    const best = pickBestCandidate(candidates, doc.body);

    // 2. Extract paragraph-level text nodes from the chosen container.
    const paragraphs = extractParagraphs(best);

    // 3. Title + byline.
    const title = pickTitle(doc);
    const byline = pickByline(doc);
    const siteName = pickSiteName(doc);

    return {
      title,
      byline,
      siteName,
      paragraphs,
      root: best,
    };
  }

  function emptyResult() {
    return { title: "", byline: "", siteName: "", paragraphs: [], root: null };
  }

  function collectCandidates(doc) {
    /** @type {Array<{ el: Element, score: number }>} */
    const out = [];
    const selectors = [
      "article",
      "main",
      '[role="main"]',
      '[itemprop="articleBody"]',
      ".post-content",
      ".entry-content",
      ".article-body",
      ".story-body",
      ".markdown-body",
      ".mw-parser-output",        // Wikipedia
      ".ltx_page_main",           // arXiv HTML
      ".available_content",       // Substack
      ".post-content .body",
      "#content",
      "#main"
    ];
    const seen = new Set();
    for (const sel of selectors) {
      let list;
      try { list = doc.querySelectorAll(sel); } catch { continue; }
      for (const el of list) {
        if (seen.has(el)) continue;
        seen.add(el);
        out.push({ el, score: scoreContainer(el) });
      }
    }
    return out;
  }

  /** @param {Element} el */
  function scoreContainer(el) {
    let score = 0;
    const cls = (el.className || "") + " " + (el.id || "");
    if (POSITIVE_CLASS_RE.test(cls)) score += 25;
    if (NEGATIVE_CLASS_RE.test(cls)) score -= 40;

    const ps = el.querySelectorAll("p");
    let chars = 0;
    for (const p of ps) chars += textLength(p);
    score += Math.min(120, Math.sqrt(chars));

    // Penalise if the element is mostly links (nav / related).
    const allText = (el.textContent || "").trim().length || 1;
    const linkText = [...el.querySelectorAll("a")].reduce((n, a) => n + (a.textContent?.length || 0), 0);
    const linkDensity = linkText / allText;
    if (linkDensity > 0.5) score -= 30;

    // Penalise very small containers unless they look promising.
    if (chars < 300 && !POSITIVE_CLASS_RE.test(cls)) score -= 20;
    return score;
  }

  /** @param {Array<{el: Element, score: number}>} cands */
  function pickBestCandidate(cands, fallback) {
    if (!cands.length) return fallback;
    cands.sort((a, b) => b.score - a.score);
    const top = cands[0];
    if (top.score <= 0) return fallback;
    return top.el;
  }

  /** Return char length, trimmed */
  function textLength(el) {
    return (el.textContent || "").trim().length;
  }

  function wordCount(t) {
    return (t.trim().match(/\S+/g) || []).length;
  }

  /**
   * Walk the chosen container and collect paragraph-shaped text blocks
   * in DOM order, filtering out chrome and tiny fragments.
   * @param {Element|null} root
   */
  function extractParagraphs(root) {
    if (!root) return [];
    /** @type {{ text: string, el: Element }[]} */
    const out = [];
    const seen = new Set();

    // Walk depth-first. For each block-ish element, decide if it's "readable".
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (node) => {
        if (!(node instanceof Element)) return NodeFilter.FILTER_SKIP;
        if (isChrome(node)) return NodeFilter.FILTER_REJECT;
        if (!OK_TAGS.has(node.tagName)) return NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    let cur = walker.nextNode();
    while (cur) {
      if (seen.has(cur)) { cur = walker.nextNode(); continue; }

      if (hasChromeAncestor(cur, root)) { cur = walker.nextNode(); continue; }

      // For LI inside a list: only include if the parent list is text-heavy,
      // otherwise it's likely nav/menu.
      if (cur.tagName === "LI") {
        const parent = cur.parentElement;
        if (parent && isListlikeNav(parent)) { cur = walker.nextNode(); continue; }
      }

      const text = normalize(cur.textContent || "");
      if (text.length < MIN_CHARS || wordCount(text) < MIN_WORDS) {
        cur = walker.nextNode();
        continue;
      }
      if (looksLikeBoilerplate(text)) { cur = walker.nextNode(); continue; }

      out.push({ text, el: cur });
      seen.add(cur);
      cur = walker.nextNode();
    }

    // If we got nothing but the container had text, fall back: split on <br>
    // within the container, or use the container itself.
    if (!out.length) {
      const rawParas = (root.innerText || "").split(/\n{2,}/).map(normalize).filter(t => t.length >= MIN_CHARS);
      for (const t of rawParas) out.push({ text: t, el: root });
    }

    return out;
  }

  /**
   * Walk up to `root` checking for chrome-ish ancestors.
   * @param {Element} el
   * @param {Element} root
   */
  function hasChromeAncestor(el, root) {
    let p = el.parentElement;
    while (p && p !== root) {
      if (isChrome(p)) return true;
      p = p.parentElement;
    }
    return false;
  }

  /** @param {Element} el */
  function isChrome(el) {
    if (BAD_TAGS.has(el.tagName)) return true;
    const cls = (el.className?.baseVal /* for SVG */ || el.className || "") + " " + (el.id || "");
    if (typeof cls !== "string") return false;
    if (NEGATIVE_CLASS_RE.test(cls)) return true;
    const role = el.getAttribute?.("role");
    if (role && /(navigation|banner|complementary|contentinfo|search)/i.test(role)) return true;
    if (el.getAttribute?.("aria-hidden") === "true") return true;
    return false;
  }

  /** @param {Element} parent */
  function isListlikeNav(parent) {
    const kids = [...parent.children].filter(c => c.tagName === "LI");
    if (!kids.length) return false;
    const linkHeavy = kids.filter(li => {
      const text = (li.textContent || "").trim();
      const links = li.querySelectorAll("a");
      if (!links.length) return false;
      const linkText = [...links].reduce((n, a) => n + (a.textContent?.length || 0), 0);
      return text.length < 80 || linkText / Math.max(1, text.length) > 0.7;
    });
    return linkHeavy.length / kids.length > 0.6;
  }

  function looksLikeBoilerplate(text) {
    return /^(share this|click here|subscribe|sign up|related articles?|read more|advertisement|comments? \(|table of contents)\b/i.test(text);
  }

  function normalize(t) {
    return t.replace(/\u00a0/g, " ").replace(/[\t ]+/g, " ").replace(/\s*\n\s*/g, " ").trim();
  }

  function pickTitle(doc) {
    const og = doc.querySelector('meta[property="og:title"]')?.getAttribute("content");
    if (og) return og.trim();
    const h1 = doc.querySelector("article h1, main h1, h1");
    if (h1?.textContent) return h1.textContent.trim();
    return (doc.title || "").trim();
  }

  function pickByline(doc) {
    const metaAuthor = doc.querySelector('meta[name="author"]')?.getAttribute("content");
    if (metaAuthor) return metaAuthor.trim();
    const rel = doc.querySelector('[rel="author"], .byline, .author, [itemprop="author"]');
    return rel?.textContent?.trim() || "";
  }

  function pickSiteName(doc) {
    const og = doc.querySelector('meta[property="og:site_name"]')?.getAttribute("content");
    if (og) return og.trim();
    try { return new URL(doc.location?.href || location.href).hostname.replace(/^www\./, ""); }
    catch { return ""; }
  }

  self.KR_Readability = { extract };
})();
