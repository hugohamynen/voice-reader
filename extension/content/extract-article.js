/**
 * extract-article.js — thin wrapper around KR_Readability.
 * Exposed via `self.KR_extractArticle()` so the content script can call it.
 */

(() => {
  if (self.KR_extractArticle) return;

  function extractArticle() {
    const res = self.KR_Readability.extract(document);
    if (!res || !res.paragraphs.length) {
      return {
        ok: false,
        reason: "no-paragraphs",
        title: res?.title || document.title || "",
        paragraphs: [],
      };
    }

    // Cap very long reads so skipping still feels responsive. This is generous
    // (~20k words); the player will still happily chew through a long read.
    const MAX_PARAS = 400;
    const paragraphs = res.paragraphs.slice(0, MAX_PARAS).map((p, idx) => ({
      index: idx,
      text: p.text,
      el: p.el,
    }));

    return {
      ok: true,
      title: res.title,
      byline: res.byline,
      siteName: res.siteName,
      paragraphs,
    };
  }

  self.KR_extractArticle = extractArticle;
})();
