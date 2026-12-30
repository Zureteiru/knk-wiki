(function () {
  "use strict";

  const DATA = window.KNK_DATA || {};
  const META = DATA.meta || {};
  const REFS = Array.isArray(DATA.references) ? DATA.references : [];
  const RUBY = Array.isArray(DATA.ruby_index) ? DATA.ruby_index : [];
  const CHRONO = Array.isArray(DATA.chronology) ? DATA.chronology : [];
  const DIFFS = DATA.edition_diffs || {};
  const READING = Array.isArray(DATA.reading_watching_list) ? DATA.reading_watching_list : [];

  const STORAGE_THEME_KEY = "knk_theme_v2";

  const DOMAIN_LABELS = META.domain_labels || {
    philosophy: "Philosophy, Logic & Eastern Cosmology",
    psychology: "Psychology, Psychoanalysis & Neuropharmacology",
    occult: "Occultism, Alchemy, Kabbalah & Runes",
    religion: "Religion, Bible, Mythology & Folklore",
    literature: "Literature, Film, Art, Odes & Editions"
  };

  const DOMAIN_ORDER = ["philosophy", "psychology", "occult", "religion", "literature"];

  const FLAG_META = {
    misunderstanding: {
      label: "Misunderstandings & Inversions",
      short: "Misunderstanding",
      desc: "Terms or philosophical/psychological concepts that the text redefines, misstates, or deliberately inverts relative to their external primary sources."
    },
    distortion: {
      label: "Distortions & Author Adaptations",
      short: "Distortion",
      desc: "Passages where Kinoko Nasu adapts real-world traditions into supernatural or thematic mechanics unique to Kara no Kyoukai."
    },
    translation_loss: {
      label: "Translation Loss & Untranslatable Wordplay",
      short: "Translation loss",
      desc: "References whose double meanings depend on kanji compounds, forced furigana (gikun), or Japanese idioms lost in English translation."
    },
    edition_shift: {
      label: "Doujin vs. Bunko Edition Shifts",
      short: "Edition shift",
      desc: "References whose wording, ruby readings, or epigraphs changed between the 2001/2002 Takebouki doujin printing and the 2007/2008 Kodansha Bunko edition."
    },
    structural: {
      label: "[Structural] Unnamed Parallels",
      short: "Structural",
      desc: "References not explicitly named in the text but sharing concrete mechanics, terminology, or plot structure with external sources."
    }
  };

  const CHAPTER_META = {
    "00_frontmatter": {
      unit_id: "00_frontmatter",
      jp_title: "Frontmatter & Doujin Epigraphs",
      en_subtitle_doujin: "2001/2002 Takebouki Doujin Frontmatter",
      note: "Doujin-only epigraphs and volume frontmatter removed in the 2007/2008 Kodansha Bunko edition."
    },
    "09_backmatter": {
      unit_id: "09_backmatter",
      jp_title: "Backmatter, Revision Notes & Colophons",
      en_subtitle_doujin: "Postscripts & Publication Colophons",
      note: "Postscripts, revision notes, and publication colophons."
    }
  };

  const REF_BY_ID = Object.create(null);
  const REF_INDEX_BY_ID = Object.create(null);
  for (let i = 0; i < REFS.length; i++) {
    REF_BY_ID[REFS[i].id] = REFS[i];
    REF_INDEX_BY_ID[REFS[i].id] = i;
  }

  const CHRONO_BY_PUB = CHRONO.slice().sort(function (a, b) {
    return (a.pub_order || 0) - (b.pub_order || 0);
  });

  const CHRONO_BY_ID = Object.create(null);
  for (let i = 0; i < CHRONO.length; i++) {
    CHRONO_BY_ID[CHRONO[i].unit_id] = CHRONO[i];
  }

  const ALL_CHAPTERS = CHRONO_BY_PUB.concat([
    CHAPTER_META["00_frontmatter"],
    CHAPTER_META["09_backmatter"]
  ]);

  const CHAPTER_INDEX_BY_ID = Object.create(null);
  for (let i = 0; i < ALL_CHAPTERS.length; i++) {
    CHAPTER_INDEX_BY_ID[ALL_CHAPTERS[i].unit_id] = i;
  }

  const REFS_BY_CHAPTER = Object.create(null);
  (function buildChapterRefMap() {
    const seen = Object.create(null);
    function add(unitId, ref) {
      if (!unitId || !ref) return;
      if (!REFS_BY_CHAPTER[unitId]) {
        REFS_BY_CHAPTER[unitId] = [];
        seen[unitId] = Object.create(null);
      }
      if (!seen[unitId][ref.id]) {
        seen[unitId][ref.id] = true;
        REFS_BY_CHAPTER[unitId].push(ref);
      }
    }
    for (let i = 0; i < CHRONO_BY_PUB.length; i++) {
      const ch = CHRONO_BY_PUB[i];
      const ids = Array.isArray(ch.ref_ids) ? ch.ref_ids : [];
      for (let j = 0; j < ids.length; j++) {
        if (REF_BY_ID[ids[j]]) add(ch.unit_id, REF_BY_ID[ids[j]]);
      }
    }
    for (let i = 0; i < REFS.length; i++) {
      const r = REFS[i];
      const chs = Array.isArray(r.chapters) ? r.chapters : [];
      for (let j = 0; j < chs.length; j++) {
        add(chs[j], r);
      }
    }
  })();

  const READING_BY_REF_ID = Object.create(null);
  for (let i = 0; i < READING.length; i++) {
    const item = READING[i];
    const rids = Array.isArray(item.ref_ids) ? item.ref_ids : [];
    for (let j = 0; j < rids.length; j++) {
      const rid = rids[j];
      if (!READING_BY_REF_ID[rid]) READING_BY_REF_ID[rid] = [];
      READING_BY_REF_ID[rid].push(item);
    }
  }

  const state = {
    theme: loadTheme(),
    chronoOrder: "publication",
    readingPriority: "all",
    readingMedium: "all",
    suggestIndex: -1,
    suggestItems: []
  };

  const elNav = document.getElementById("nav-links");
  const elSearch = document.getElementById("wiki-search");
  const elSuggest = document.getElementById("search-suggest");
  const elThemeBtn = document.getElementById("theme-btn");
  const elContent = document.getElementById("content");
  const elFooter = document.getElementById("corpus-meta");

  function loadTheme() {
    try {
      const saved = window.localStorage.getItem(STORAGE_THEME_KEY);
      if (saved === "dark" || saved === "light") return saved;
    } catch (_) {
      // Ignore storage failures on restricted origins.
    }
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
    return "light";
  }

  function applyTheme(theme, persist) {
    state.theme = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", state.theme);
    elThemeBtn.textContent = state.theme === "dark" ? "Light mode" : "Dark mode";
    if (persist) {
      try {
        window.localStorage.setItem(STORAGE_THEME_KEY, state.theme);
      } catch (_) {
        // Ignore storage failures on restricted origins.
      }
    }
  }

  function esc(val) {
    return String(val == null ? "" : val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(url) {
    if (typeof url !== "string") return "";
    const trimmed = url.trim();
    return /^https?:\/\//i.test(trimmed) ? trimmed : "";
  }

  function hostnameOf(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch (_) {
      return "";
    }
  }

  function joinList(val, sep) {
    if (Array.isArray(val)) return val.join(sep);
    return val == null ? "" : String(val);
  }

  function decodePart(s) {
    try {
      return decodeURIComponent(s);
    } catch (_) {
      return s;
    }
  }

  function chapterTitle(slug) {
    if (CHRONO_BY_ID[slug]) return CHRONO_BY_ID[slug].jp_title;
    if (CHAPTER_META[slug]) return CHAPTER_META[slug].jp_title;
    return slug;
  }

  function getRefsForFlag(flag) {
    if (flag === "structural") {
      return REFS.filter(function (r) { return r.tier === "Structural"; });
    }
    return REFS.filter(function (r) {
      return Array.isArray(r.issue_flags) && r.issue_flags.indexOf(flag) !== -1;
    });
  }

  function matchQuery(parts, q) {
    if (!q) return true;
    return parts.join(" \n ").toLowerCase().indexOf(q) !== -1;
  }

  function firstSentence(text, maxLen) {
    if (!text) return "";
    const s = String(text).trim();
    const cut = maxLen || 160;
    if (s.length <= cut) return s;
    return s.slice(0, cut).replace(/\s+\S*$/, "") + "...";
  }

  function setPageTitle(prefix) {
    document.title = prefix ? prefix + " — 空の境界 Wiki" : "空の境界 Wiki";
  }

  function renderQuoteBlock(qt) {
    const speakerBits = [];
    if (qt.speaker) speakerBits.push(qt.speaker);
    if (qt.chapter) speakerBits.push(qt.chapter);
    if (qt.edition) speakerBits.push(qt.edition);
    const speakerHtml = speakerBits.length
      ? '<span class="quote-speaker">' + esc(speakerBits.join(" · ")) + "</span>"
      : "";
    const citLabel = qt.citation || ((qt.file || "") + (Array.isArray(qt.lines) && qt.lines.length ? ":" + qt.lines.join("-") : ""));
    return (
      '<div class="quote">' +
        '<div class="quote-jp" lang="ja">' + (qt.jp_html || esc(qt.jp_inline || "")) + "</div>" +
        '<div class="quote-en">' + speakerHtml + esc(qt.en || "") + "</div>" +
        '<div class="quote-foot">' +
          '<button type="button" class="cit-btn" data-copy="' + esc(citLabel) + '" title="Copy citation">' + esc(citLabel) + "</button>" +
        "</div>" +
      "</div>"
    );
  }

  function renderHome() {
    setPageTitle("Main Page");

    const refTotal = REFS.length;
    const quoteTotal = META.quote_count || REFS.reduce(function (acc, r) {
      return acc + (Array.isArray(r.quotes) ? r.quotes.length : 0);
    }, 0);
    const rubyTotal = RUBY.length;
    const readingTotal = READING.length;

    const flagLinks = [
      "misunderstanding",
      "distortion",
      "translation_loss",
      "edition_shift",
      "structural"
    ].map(function (flag) {
      const fm = FLAG_META[flag];
      const count = getRefsForFlag(flag).length;
      return (
        '<li><a href="#/flag/' + esc(flag) + '">' + esc(fm.label) + "</a> " +
        '<span class="wiki-item-note">(' + count + " articles)</span></li>"
      );
    }).join("");

    const categoriesHtml = DOMAIN_ORDER.map(function (dom) {
      const list = REFS.filter(function (r) { return r.domain === dom; });
      const items = list.map(function (r) {
        const flags = Array.isArray(r.issue_flags) ? r.issue_flags : [];
        const notes = [];
        if (flags.indexOf("misunderstanding") !== -1) notes.push("misunderstanding");
        if (flags.indexOf("translation_loss") !== -1) notes.push("translation loss");
        return (
          "<li>" +
            '<a href="#/article/' + esc(r.id) + '">' + esc(r.title) + "</a>" +
            (r.jp_term ? ' <span class="wiki-item-note" lang="ja">— ' + esc(r.jp_term) + "</span>" : "") +
            (notes.length ? ' <span class="wiki-item-note">(' + esc(notes.join(", ")) + ")</span>" : "") +
          "</li>"
        );
      }).join("");
      return (
        '<h3 class="wiki-h3"><a href="#/category/' + esc(dom) + '">' + esc(DOMAIN_LABELS[dom] || dom) + "</a>" +
        ' <span class="wiki-item-note">(' + list.length + ")</span></h3>" +
        '<ul class="wiki-list wiki-cols">' + items + "</ul>"
      );
    }).join("");

    const chaptersHtml = ALL_CHAPTERS.map(function (ch) {
      const count = (REFS_BY_CHAPTER[ch.unit_id] || []).length;
      const orderTag = ch.pub_order != null ? "Pub #" + ch.pub_order + " / Chr #" + ch.chrono_order : ch.unit_id;
      return (
        "<li>" +
          '<a href="#/chapter/' + esc(ch.unit_id) + '">' +
            '<span lang="ja">' + esc(ch.jp_title) + "</span>" +
          "</a> " +
          '<span class="wiki-item-note">(' + esc(orderTag) + " · " + count + " refs)</span>" +
        "</li>"
      );
    }).join("");

    elContent.innerHTML =
      '<h1 class="wiki-h1" lang="ja">空の境界 — Reference Wiki</h1>' +
      '<p class="lead">Citation-backed reference encyclopedia for Kinoko Nasu’s <em>Kara no Kyoukai</em> across the canonical 2007/2008 Kodansha Bunko edition (3 vols) and the 2001/2002 Takebouki Doujin printing (2 vols). ' +
      "Documents " + refTotal + " external references, " + quoteTotal + " bilingual primary quotes with inline <span lang=\"ja\">ふりがな</span>, " + rubyTotal + " ruby/gikun terms, edition diffs, and " + readingTotal + " companion works.</p>" +

      '<h2 class="wiki-h2">Special Indexes</h2>' +
      '<ul class="wiki-list">' +
        '<li><a href="#/all">All ' + refTotal + ' Articles — Full Side-by-Side Reader</a> <span class="wiki-item-note">(continuous reading view)</span></li>' +
        flagLinks +
      "</ul>" +

      '<h2 class="wiki-h2">Articles by Category</h2>' +
      categoriesHtml +

      '<h2 class="wiki-h2">Chapters &amp; Interludes</h2>' +
      '<ul class="wiki-list wiki-cols">' + chaptersHtml + "</ul>" +

      '<h2 class="wiki-h2">Glossaries &amp; Tables</h2>' +
      '<ul class="wiki-list">' +
        '<li><a href="#/ruby">Ruby &amp; Gikun Glossary</a> <span class="wiki-item-note">(' + rubyTotal + " forced readings and kanji puns)</span></li>" +
        '<li><a href="#/chronology">Publication vs. Chronological Order</a> <span class="wiki-item-note">(' + CHRONO.length + " chapters and interludes)</span></li>" +
        '<li><a href="#/editions">Edition Comparison (Doujin vs. Bunko)</a> <span class="wiki-item-note">(epigraph removals, substantive rewrites, OCR traps)</span></li>' +
        '<li><a href="#/reading">Reading &amp; Watching List</a> <span class="wiki-item-note">(' + readingTotal + " curated external works)</span></li>" +
      "</ul>";
  }

  function getRelatedRefs(ref) {
    const refChapters = Array.isArray(ref.chapters) ? ref.chapters : [];
    const scored = [];
    for (let i = 0; i < REFS.length; i++) {
      const cand = REFS[i];
      if (cand.id === ref.id) continue;
      let sharedChapters = 0;
      const candChs = Array.isArray(cand.chapters) ? cand.chapters : [];
      for (let j = 0; j < candChs.length; j++) {
        if (refChapters.indexOf(candChs[j]) !== -1) sharedChapters++;
      }
      const sameDomain = cand.domain === ref.domain ? 1 : 0;
      const score = sharedChapters * 3 + sameDomain;
      if (score > 0) {
        scored.push({ ref: cand, score: score, shared: sharedChapters });
      }
    }
    scored.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return (REF_INDEX_BY_ID[a.ref.id] || 0) - (REF_INDEX_BY_ID[b.ref.id] || 0);
    });
    return scored.slice(0, 8);
  }

  function renderArticle(id) {
    const ref = REF_BY_ID[id];
    if (!ref) {
      setPageTitle("Article Not Found");
      elContent.innerHTML =
        '<div class="crumb"><a href="#/">Main Page</a></div>' +
        '<h1 class="wiki-h1">Article Not Found</h1>' +
        '<p class="prose">No reference article exists for <span class="mono">' + esc(id) + '</span>. Return to the <a href="#/">Main Page</a> or browse <a href="#/all">All Articles</a>.</p>';
      return;
    }

    setPageTitle(ref.title);
    const domainLabel = DOMAIN_LABELS[ref.domain] || ref.domain || "";
    const chapters = Array.isArray(ref.chapters) ? ref.chapters : [];
    const flags = Array.isArray(ref.issue_flags) ? ref.issue_flags : [];
    const quotes = Array.isArray(ref.quotes) ? ref.quotes : [];
    const relatedReading = READING_BY_REF_ID[ref.id] || [];
    const relatedRefs = getRelatedRefs(ref);
    const validLinks = (Array.isArray(ref.links) ? ref.links : []).filter(function (lk) {
      return safeUrl(lk && lk.url) !== "";
    });

    const chapterLinksHtml = chapters.length
      ? chapters.map(function (slug) {
          return '<a href="#/chapter/' + esc(slug) + '" lang="ja">' + esc(chapterTitle(slug)) + "</a>";
        }).join(" · ")
      : '<span class="muted">—</span>';

    const flagLinksHtml = flags.length
      ? flags.map(function (f) {
          const fm = FLAG_META[f];
          return '<a href="#/flag/' + esc(f) + '">' + esc(fm ? fm.short : f) + "</a>";
        }).join(" · ")
      : '<span class="muted">None flagged</span>';

    const hasWarningFlag = flags.indexOf("misunderstanding") !== -1 || flags.indexOf("distortion") !== -1;
    const adaptHeading = flags.indexOf("misunderstanding") !== -1
      ? "4. Misunderstanding & Distortion"
      : (hasWarningFlag ? "4. Distortion & Author Adaptation" : "4. Author Adaptation");

    const sections = [];
    const tocItems = [];

    if (quotes.length) {
      tocItems.push({ id: "sec-text", label: "1. Primary Text & Translation" });
      sections.push(
        '<h2 class="wiki-h2" id="sec-text">1. Primary Text &amp; Translation</h2>' +
        '<div class="quote-list">' + quotes.map(renderQuoteBlock).join("") + "</div>"
      );
    }

    if (ref.external_source) {
      tocItems.push({ id: "sec-source", label: "2. External Source" });
      sections.push(
        '<h2 class="wiki-h2" id="sec-source">2. External Source</h2>' +
        '<p class="prose">' + esc(ref.external_source) + "</p>"
      );
    }

    if (ref.translation_loss) {
      tocItems.push({ id: "sec-loss", label: "3. Lost in Translation" });
      sections.push(
        '<h2 class="wiki-h2" id="sec-loss">3. Lost in Translation</h2>' +
        '<p class="prose">' + esc(ref.translation_loss) + "</p>"
      );
    }

    if (ref.author_adaptation) {
      tocItems.push({ id: "sec-adapt", label: adaptHeading });
      const cls = hasWarningFlag ? "prose note-flag" : "prose";
      sections.push(
        '<h2 class="wiki-h2" id="sec-adapt">' + esc(adaptHeading) + "</h2>" +
        '<p class="' + cls + '">' + esc(ref.author_adaptation) + "</p>"
      );
    }

    if (relatedReading.length) {
      tocItems.push({ id: "sec-reading", label: "5. Related Reading & Watching" });
      const readList = relatedReading.map(function (item) {
        const u = safeUrl(item.url);
        const titleHtml = u
          ? '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(item.title) + "</a>"
          : esc(item.title);
        return (
          "<li>" +
            titleHtml + " — " + esc(item.creator) +
            (item.year ? " (" + esc(item.year) + ")" : "") +
            ' <span class="wiki-item-note">[' + esc(item.priority) + " · " + esc(item.medium) + "]</span>. " +
            '<span class="prose">' + esc(item.why_it_matters) + "</span>" +
          "</li>"
        );
      }).join("");
      sections.push(
        '<h2 class="wiki-h2" id="sec-reading">5. Related Reading &amp; Watching</h2>' +
        '<ul class="wiki-list">' + readList + "</ul>"
      );
    }

    if (relatedRefs.length) {
      tocItems.push({ id: "sec-see-also", label: "6. See Also" });
      const seeList = relatedRefs.map(function (entry) {
        const cr = entry.ref;
        const why = entry.shared > 0
          ? "shared chapter"
          : (DOMAIN_LABELS[cr.domain] || cr.domain);
        return (
          "<li>" +
            '<a href="#/article/' + esc(cr.id) + '">' + esc(cr.title) + "</a>" +
            (cr.jp_term ? ' <span class="wiki-item-note" lang="ja">— ' + esc(cr.jp_term) + "</span>" : "") +
            ' <span class="wiki-item-note">(' + esc(why) + ")</span>" +
          "</li>"
        );
      }).join("");
      sections.push(
        '<h2 class="wiki-h2" id="sec-see-also">6. See Also</h2>' +
        '<ul class="wiki-list">' + seeList + "</ul>"
      );
    }

    if (validLinks.length) {
      tocItems.push({ id: "sec-links", label: "7. External Links" });
      const extList = validLinks.map(function (lk) {
        const url = safeUrl(lk.url);
        const host = hostnameOf(url);
        return (
          "<li>" +
            '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(lk.label || url) + "</a>" +
            (host ? ' <span class="wiki-item-note">(' + esc(host) + ")</span>" : "") +
          "</li>"
        );
      }).join("");
      sections.push(
        '<h2 class="wiki-h2" id="sec-links">7. External Links</h2>' +
        '<ol class="wiki-ol">' + extList + "</ol>"
      );
    }

    const tocHtml = tocItems.length > 1
      ? '<nav class="toc" aria-label="Contents"><div class="toc-label">Contents</div><ul class="toc-list">' +
          tocItems.map(function (item) {
            return '<li><button type="button" class="toc-btn" data-scroll-id="' + esc(item.id) + '">' + esc(item.label) + "</button></li>";
          }).join("") +
        "</ul></nav>"
      : "";

    const idx = REF_INDEX_BY_ID[ref.id];
    const prevRef = idx > 0 ? REFS[idx - 1] : null;
    const nextRef = idx >= 0 && idx < REFS.length - 1 ? REFS[idx + 1] : null;

    const catLinks = ['<a href="#/category/' + esc(ref.domain) + '">' + esc(domainLabel) + "</a>"];
    for (let i = 0; i < flags.length; i++) {
      const f = flags[i];
      const fm = FLAG_META[f];
      catLinks.push('<a href="#/flag/' + esc(f) + '">' + esc(fm ? fm.label : f) + "</a>");
    }
    if (ref.tier === "Structural") {
      catLinks.push('<a href="#/flag/structural">[Structural]</a>');
    }

    elContent.innerHTML =
      '<div class="crumb">' +
        '<a href="#/">Main Page</a>' +
        '<span class="crumb-sep">/</span>' +
        '<a href="#/category/' + esc(ref.domain) + '">' + esc(domainLabel) + "</a>" +
      "</div>" +
      '<h1 class="wiki-h1">' + esc(ref.title) + "</h1>" +
      (ref.jp_term ? '<div class="article-jp" lang="ja">' + esc(ref.jp_term) + "</div>" : "") +

      '<table class="infobox" aria-label="Article metadata">' +
        "<tbody>" +
          '<tr><th>Category</th><td><a href="#/category/' + esc(ref.domain) + '">' + esc(domainLabel) + "</a></td></tr>" +
          "<tr><th>Evidence</th><td>[" + esc(ref.tier || "") + "]</td></tr>" +
          "<tr><th>Chapters</th><td>" + chapterLinksHtml + "</td></tr>" +
          "<tr><th>Notes</th><td>" + flagLinksHtml + "</td></tr>" +
        "</tbody>" +
      "</table>" +

      tocHtml +
      sections.join("") +

      '<div class="cat-bar">Categories: ' + catLinks.join(' <span aria-hidden="true">·</span> ') + "</div>" +
      '<nav class="pager" aria-label="Article pagination">' +
        "<div>" + (prevRef ? '<a href="#/article/' + esc(prevRef.id) + '">← ' + esc(prevRef.title) + "</a>" : "") + "</div>" +
        "<div>" + (nextRef ? '<a href="#/article/' + esc(nextRef.id) + '">' + esc(nextRef.title) + " →</a>" : "") + "</div>" +
      "</nav>";
  }

  function renderCategory(domain) {
    const label = DOMAIN_LABELS[domain];
    if (!label) {
      setPageTitle("Category Not Found");
      elContent.innerHTML =
        '<div class="crumb"><a href="#/">Main Page</a></div>' +
        '<h1 class="wiki-h1">Category Not Found</h1>' +
        '<p class="prose">Unknown category <span class="mono">' + esc(domain) + '</span>. Return to <a href="#/">Main Page</a>.</p>';
      return;
    }

    setPageTitle(label);
    const list = REFS.filter(function (r) { return r.domain === domain; });
    const rows = list.map(function (r) {
      const chapters = (Array.isArray(r.chapters) ? r.chapters : []).map(function (slug) {
        return '<a href="#/chapter/' + esc(slug) + '" lang="ja">' + esc(chapterTitle(slug)) + "</a>";
      }).join(" · ");
      const flags = (Array.isArray(r.issue_flags) ? r.issue_flags : []).map(function (f) {
        const fm = FLAG_META[f];
        return '<a href="#/flag/' + esc(f) + '">' + esc(fm ? fm.short : f) + "</a>";
      }).join(" · ");
      return (
        "<tr>" +
          "<td>" +
            '<div><strong><a href="#/article/' + esc(r.id) + '">' + esc(r.title) + "</a></strong></div>" +
            (r.jp_term ? '<div class="cell-jp" lang="ja">' + esc(r.jp_term) + "</div>" : "") +
          "</td>" +
          "<td>" +
            "<div>[" + esc(r.tier || "") + "]</div>" +
            (chapters ? '<div class="cell-muted">' + chapters + "</div>" : "") +
            (flags ? '<div class="cell-muted">' + flags + "</div>" : "") +
          "</td>" +
          '<td class="cell-prose">' + esc(firstSentence(r.external_source, 190)) + "</td>" +
        "</tr>"
      );
    }).join("");

    elContent.innerHTML =
      '<div class="crumb"><a href="#/">Main Page</a><span class="crumb-sep">/</span><span>Category</span></div>' +
      '<h1 class="wiki-h1">' + esc(label) + "</h1>" +
      '<p class="lead">' + list.length + " reference articles classified under " + esc(label) + ".</p>" +
      '<div class="table-wrap"><table class="data-table">' +
        "<thead><tr><th>Article</th><th>Evidence, Chapters &amp; Notes</th><th>Source Summary</th></tr></thead>" +
        "<tbody>" + rows + "</tbody>" +
      "</table></div>";
  }

  function renderFlag(flag) {
    const fm = FLAG_META[flag];
    if (!fm) {
      setPageTitle("Index Not Found");
      elContent.innerHTML =
        '<div class="crumb"><a href="#/">Main Page</a></div>' +
        '<h1 class="wiki-h1">Index Not Found</h1>' +
        '<p class="prose">Unknown note flag <span class="mono">' + esc(flag) + '</span>. Return to <a href="#/">Main Page</a>.</p>';
      return;
    }

    setPageTitle(fm.label);
    const list = getRefsForFlag(flag);
    const items = list.map(function (r) {
      let bodyText = r.author_adaptation || r.external_source || "";
      let cls = "prose";
      if (flag === "translation_loss" && r.translation_loss) {
        bodyText = r.translation_loss;
      } else if ((flag === "misunderstanding" || flag === "distortion") && r.author_adaptation) {
        bodyText = r.author_adaptation;
        cls = "prose note-flag";
      } else if (flag === "structural" && r.external_source) {
        bodyText = r.external_source;
      }

      return (
        '<section class="flag-item">' +
          '<div class="flag-item-title"><a href="#/article/' + esc(r.id) + '">' + esc(r.title) + "</a>" +
            (r.jp_term ? ' <span class="wiki-item-note" lang="ja">— ' + esc(r.jp_term) + "</span>" : "") +
          "</div>" +
          '<div class="wiki-item-note" style="margin-bottom:8px;">' + esc(DOMAIN_LABELS[r.domain] || r.domain) + " · [" + esc(r.tier || "") + "]</div>" +
          (bodyText ? '<p class="' + cls + '" style="margin-bottom:0;">' + esc(bodyText) + "</p>" : "") +
        "</section>"
      );
    }).join("");

    elContent.innerHTML =
      '<div class="crumb"><a href="#/">Main Page</a><span class="crumb-sep">/</span><span>Special Index</span></div>' +
      '<h1 class="wiki-h1">' + esc(fm.label) + "</h1>" +
      '<p class="lead">' + esc(fm.desc) + " (" + list.length + " articles.)</p>" +
      items;
  }

  function renderChapter(unitId) {
    const ch = CHRONO_BY_ID[unitId] || CHAPTER_META[unitId];
    if (!ch) {
      setPageTitle("Chapter Not Found");
      elContent.innerHTML =
        '<div class="crumb"><a href="#/">Main Page</a><span class="crumb-sep">/</span><a href="#/chronology">Chapters</a></div>' +
        '<h1 class="wiki-h1">Chapter Not Found</h1>' +
        '<p class="prose">No chapter entry exists for <span class="mono">' + esc(unitId) + '</span>.</p>';
      return;
    }

    setPageTitle(ch.jp_title);
    const refs = REFS_BY_CHAPTER[unitId] || [];
    const idx = CHAPTER_INDEX_BY_ID[unitId];
    const prevCh = idx > 0 ? ALL_CHAPTERS[idx - 1] : null;
    const nextCh = idx >= 0 && idx < ALL_CHAPTERS.length - 1 ? ALL_CHAPTERS[idx + 1] : null;

    let metaRows = "";
    if (CHRONO_BY_ID[unitId]) {
      metaRows =
        "<tr><th>Publication Order</th><td>#" + esc(ch.pub_order) + " (" + esc(ch.orig_release || "") + ")</td></tr>" +
        "<tr><th>In-Universe Order</th><td>#" + esc(ch.chrono_order) + " (" + esc(ch.in_universe_date || "") + ")</td></tr>" +
        "<tr><th>Bunko Volume</th><td>" + esc(ch.bunko_vol || "—") + "</td></tr>" +
        (ch.en_subtitle_doujin ? "<tr><th>Doujin Subtitle</th><td>" + esc(ch.en_subtitle_doujin) + "</td></tr>" : "");
    } else {
      metaRows =
        "<tr><th>Section ID</th><td class=\"mono\">" + esc(ch.unit_id) + "</td></tr>" +
        "<tr><th>Scope</th><td>" + esc(ch.note || "") + "</td></tr>";
    }

    const motifsHtml = ch.key_motifs
      ? '<h2 class="wiki-h2">Key Motifs</h2><p class="prose">' + esc(joinList(ch.key_motifs, ", ")) + "</p>"
      : "";
    const crossHtml = ch.cross_links
      ? '<h2 class="wiki-h2">Internal Cross-Links</h2><p class="prose">' + esc(joinList(ch.cross_links, "; ")) + "</p>"
      : "";

    const refsHtml = refs.length
      ? '<ul class="wiki-list">' +
          refs.map(function (r) {
            return (
              "<li>" +
                '<a href="#/article/' + esc(r.id) + '">' + esc(r.title) + "</a>" +
                (r.jp_term ? ' <span class="wiki-item-note" lang="ja">— ' + esc(r.jp_term) + "</span>" : "") +
                ' <span class="wiki-item-note">(' + esc(DOMAIN_LABELS[r.domain] || r.domain) + ", [" + esc(r.tier || "") + "])</span>" +
              "</li>"
            );
          }).join("") +
        "</ul>"
      : '<p class="prose muted">No reference articles are linked directly to this section.</p>';

    elContent.innerHTML =
      '<div class="crumb"><a href="#/">Main Page</a><span class="crumb-sep">/</span><a href="#/chronology">Chapters</a></div>' +
      '<h1 class="wiki-h1" lang="ja">' + esc(ch.jp_title) + "</h1>" +
      (ch.en_subtitle_doujin ? '<div class="article-jp">' + esc(ch.en_subtitle_doujin) + "</div>" : "") +
      '<table class="infobox"><tbody>' + metaRows + "</tbody></table>" +
      motifsHtml +
      crossHtml +
      '<h2 class="wiki-h2">Referenced Concepts &amp; Allusions (' + refs.length + ")</h2>" +
      refsHtml +
      '<nav class="pager" aria-label="Chapter pagination">' +
        "<div>" + (prevCh ? '<a href="#/chapter/' + esc(prevCh.unit_id) + '" lang="ja">← ' + esc(prevCh.jp_title) + "</a>" : "") + "</div>" +
        "<div>" + (nextCh ? '<a href="#/chapter/' + esc(nextCh.unit_id) + '" lang="ja">' + esc(nextCh.jp_title) + " →</a>" : "") + "</div>" +
      "</nav>";
  }

  function renderAllArticles() {
    setPageTitle("All Articles");

    const tocHtml =
      '<nav class="toc" aria-label="Article index"><div class="toc-label">Articles (' + REFS.length + ")</div>" +
        '<ul class="toc-list">' +
          REFS.map(function (r, idx) {
            return '<li><button type="button" class="toc-btn" data-scroll-id="reader-' + esc(r.id) + '">' + (idx + 1) + ". " + esc(r.title) + "</button></li>";
          }).join("") +
        "</ul>" +
      "</nav>";

    const entriesHtml = REFS.map(function (r) {
      const domainLabel = DOMAIN_LABELS[r.domain] || r.domain || "";
      const flags = Array.isArray(r.issue_flags) ? r.issue_flags : [];
      const flagText = flags.map(function (f) { return FLAG_META[f] ? FLAG_META[f].short : f; });
      const quotes = Array.isArray(r.quotes) ? r.quotes : [];
      const hasWarningFlag = flags.indexOf("misunderstanding") !== -1 || flags.indexOf("distortion") !== -1;
      const adaptLead = flags.indexOf("misunderstanding") !== -1
        ? "Misunderstanding / Distortion."
        : (hasWarningFlag ? "Distortion / Adaptation." : "Adaptation.");
      const validLinks = (Array.isArray(r.links) ? r.links : []).filter(function (lk) {
        return safeUrl(lk && lk.url) !== "";
      });

      const metaBits = [esc(domainLabel), "[" + esc(r.tier || "") + "]"];
      if (flagText.length) metaBits.push(esc(flagText.join(" · ")));

      return (
        '<article class="reader-entry" id="reader-' + esc(r.id) + '">' +
          '<h2 class="wiki-h2" style="margin-top:0;"><a href="#/article/' + esc(r.id) + '">' + esc(r.title) + "</a></h2>" +
          (r.jp_term ? '<div class="article-jp" lang="ja">' + esc(r.jp_term) + "</div>" : "") +
          '<div class="reader-entry-meta">' + metaBits.join(" · ") + "</div>" +
          (quotes.length ? '<div class="quote-list">' + quotes.map(renderQuoteBlock).join("") + "</div>" : "") +
          (r.external_source ? '<p class="prose"><span class="note-lead">Source.</span>' + esc(r.external_source) + "</p>" : "") +
          (r.translation_loss ? '<p class="prose"><span class="note-lead">Lost in translation.</span>' + esc(r.translation_loss) + "</p>" : "") +
          (r.author_adaptation ? '<p class="' + (hasWarningFlag ? "prose note-flag" : "prose") + '"><span class="note-lead">' + esc(adaptLead) + "</span>" + esc(r.author_adaptation) + "</p>" : "") +
          (validLinks.length
            ? '<div class="cat-bar" style="margin-top:16px;border-top:0;padding-top:0;">' +
                validLinks.map(function (lk) {
                  return '<a href="' + esc(safeUrl(lk.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(lk.label || lk.url) + "</a>";
                }).join(' <span aria-hidden="true">·</span> ') +
              "</div>"
            : "") +
        "</article>"
      );
    }).join("");

    elContent.innerHTML =
      '<div class="crumb"><a href="#/">Main Page</a><span class="crumb-sep">/</span><span>All Articles</span></div>' +
      '<h1 class="wiki-h1">All Articles (' + REFS.length + ")</h1>" +
      '<p class="lead">Continuous side-by-side reader of every citation-backed reference article. Select any article heading to open its standalone wiki page.</p>' +
      tocHtml +
      entriesHtml;
  }

  function renderRubyTable(list) {
    const rows = list.map(function (row) {
      const cit = row.citation || "";
      return (
        "<tr>" +
          '<td class="cell-jp" lang="ja"><ruby>' + esc(row.kanji) + "<rt>" + esc(row.ruby) + "</rt></ruby></td>" +
          "<td>" +
            "<div><strong>" + esc(row.literal_kanji) + "</strong></div>" +
            '<div class="cell-muted">Reading: ' + esc(row.forced_reading) + "</div>" +
          "</td>" +
          '<td class="cell-prose">' +
            "<div>" + esc(row.lost_meaning) + "</div>" +
            (row.edition_note ? '<div class="cell-muted">Edition: ' + esc(row.edition_note) + "</div>" : "") +
          "</td>" +
          "<td>" +
            '<button type="button" class="cit-btn" data-copy="' + esc(cit) + '" title="Copy citation">' + esc(cit) + "</button>" +
            (row.edition ? '<div class="cell-muted">' + esc(row.edition) + "</div>" : "") +
          "</td>" +
        "</tr>"
      );
    }).join("");

    return (
      '<div class="table-wrap"><table class="data-table">' +
        "<thead><tr><th>Term &amp; Ruby</th><th>Literal / Forced</th><th>Lost Meaning &amp; Edition</th><th>Citation</th></tr></thead>" +
        "<tbody>" + rows + "</tbody>" +
      "</table></div>"
    );
  }

  function renderRuby() {
    setPageTitle("Ruby & Gikun Glossary");
    elContent.innerHTML =
      '<div class="crumb"><a href="#/">Main Page</a><span class="crumb-sep">/</span><span>Ruby Glossary</span></div>' +
      '<h1 class="wiki-h1">Ruby &amp; Gikun Glossary (' + RUBY.length + ")</h1>" +
      '<p class="lead">Forced furigana (<span lang="ja">当て字・義訓</span>), split kanji readings, and wordplay across Bunko and Doujin editions.</p>' +
      renderRubyTable(RUBY);
  }

  function renderChronology() {
    setPageTitle("Chapters & Chronology");
    const sorted = CHRONO.slice().sort(function (a, b) {
      if (state.chronoOrder === "chronological") {
        return (a.chrono_order || 0) - (b.chrono_order || 0);
      }
      return (a.pub_order || 0) - (b.pub_order || 0);
    });

    const rows = sorted.map(function (row) {
      const refLinks = (Array.isArray(row.ref_ids) ? row.ref_ids : []).map(function (rid) {
        const ref = REF_BY_ID[rid];
        return '<a href="#/article/' + esc(rid) + '">' + esc(ref ? ref.title : rid) + "</a>";
      }).join(" · ");

      return (
        "<tr>" +
          '<td class="cell-mono">Pub #' + esc(row.pub_order) + "<br/>Chr #" + esc(row.chrono_order) + "</td>" +
          "<td>" +
            '<div class="cell-jp" lang="ja"><strong><a href="#/chapter/' + esc(row.unit_id) + '">' + esc(row.jp_title) + "</a></strong></div>" +
            (row.en_subtitle_doujin ? '<div class="cell-muted">' + esc(row.en_subtitle_doujin) + "</div>" : "") +
          "</td>" +
          "<td>" +
            "<div>" + esc(row.in_universe_date) + "</div>" +
            '<div class="cell-muted">' + esc(row.orig_release) + (row.bunko_vol ? " · " + esc(row.bunko_vol) : "") + "</div>" +
          "</td>" +
          '<td class="cell-prose">' +
            (row.key_motifs ? "<div>" + esc(joinList(row.key_motifs, ", ")) + "</div>" : "") +
            (row.cross_links ? '<div class="cell-muted">' + esc(joinList(row.cross_links, "; ")) + "</div>" : "") +
            (refLinks ? '<div class="inline-refs">References: ' + refLinks + "</div>" : "") +
          "</td>" +
        "</tr>"
      );
    }).join("");

    const orderToggle =
      '<div class="filter-bar"><div class="filter-row">' +
        '<span class="filter-label">Order:</span>' +
        '<button type="button" class="filter-btn' + (state.chronoOrder === "publication" ? " active" : "") + '" aria-pressed="' + (state.chronoOrder === "publication") + '" data-chrono-order="publication">Publication order</button>' +
        '<button type="button" class="filter-btn' + (state.chronoOrder === "chronological" ? " active" : "") + '" aria-pressed="' + (state.chronoOrder === "chronological") + '" data-chrono-order="chronological">Chronological order</button>' +
      "</div></div>";

    elContent.innerHTML =
      '<div class="crumb"><a href="#/">Main Page</a><span class="crumb-sep">/</span><span>Chapters</span></div>' +
      '<h1 class="wiki-h1">Chapters &amp; Chronology (' + CHRONO.length + ")</h1>" +
      orderToggle +
      '<div class="table-wrap"><table class="data-table">' +
        "<thead><tr><th>Order</th><th>Chapter</th><th>Dates &amp; Volume</th><th>Motifs &amp; References</th></tr></thead>" +
        "<tbody>" + rows + "</tbody>" +
      "</table></div>";
  }

  function renderEditions() {
    setPageTitle("Editions Comparison");
    const totals = DIFFS.totals || {};
    const epigraphs = Array.isArray(DIFFS.epigraph_removals) ? DIFFS.epigraph_removals : [];
    const revisions = Array.isArray(DIFFS.key_revisions) ? DIFFS.key_revisions : [];
    const ocrTraps = Array.isArray(DIFFS.ocr_traps) ? DIFFS.ocr_traps : [];

    const summaryLine =
      "Doujin " + Number(totals.doujin_chars || 0).toLocaleString() + " chars (" +
      Number(totals.doujin_paras || 0).toLocaleString() + " paras, " +
      Number(totals.doujin_rubies || 0).toLocaleString() + " rubies) vs. Bunko " +
      Number(totals.bunko_chars || 0).toLocaleString() + " chars (" +
      Number(totals.bunko_paras || 0).toLocaleString() + " paras, " +
      Number(totals.bunko_rubies || 0).toLocaleString() + " rubies) — net delta " +
      esc(totals.char_delta) + " chars; " +
      esc(totals.substantive_rewrites) + " substantive rewrites, " +
      esc(totals.bunko_added_paras) + " Bunko additions, " +
      esc(totals.doujin_deleted_paras) + " Doujin deletions, " +
      esc(totals.split_merges) + " split/merges, " +
      esc(totals.minor_ocr_diffs) + " minor OCR diffs.";

    const epRows = epigraphs.map(function (row) {
      return (
        "<tr>" +
          '<td class="cell-mono">' + esc(row.doujin_loc) + "</td>" +
          '<td class="cell-prose">' + esc(row.text) + "</td>" +
          '<td class="cell-muted">' + esc(row.status) + "</td>" +
        "</tr>"
      );
    }).join("");

    const revRows = revisions.map(function (row) {
      return (
        "<tr>" +
          '<td class="cell-mono">' + esc(row.unit) + "</td>" +
          '<td class="cell-jp" lang="ja">' + esc(row.doujin) + "</td>" +
          '<td class="cell-jp" lang="ja">' + esc(row.bunko) + "</td>" +
          '<td class="cell-prose">' + esc(row.note) + "</td>" +
        "</tr>"
      );
    }).join("");

    const ocrRows = ocrTraps.map(function (row) {
      return (
        "<tr>" +
          '<td class="cell-mono">' + esc(row.loc) + "</td>" +
          '<td class="cell-jp" lang="ja">' + esc(row.ocr) + "</td>" +
          '<td class="cell-jp" lang="ja">' + esc(row.actual) + "</td>" +
        "</tr>"
      );
    }).join("");

    elContent.innerHTML =
      '<div class="crumb"><a href="#/">Main Page</a><span class="crumb-sep">/</span><span>Editions</span></div>' +
      '<h1 class="wiki-h1">Edition Comparison (Doujin vs. Bunko)</h1>' +
      '<p class="lead">' + summaryLine + "</p>" +

      '<h2 class="wiki-h2">Removed Doujin Epigraphs &amp; Frontmatter</h2>' +
      '<div class="table-wrap"><table class="data-table">' +
        "<thead><tr><th>Doujin Location</th><th>Text</th><th>Bunko Status</th></tr></thead>" +
        "<tbody>" + epRows + "</tbody>" +
      "</table></div>" +

      '<h2 class="wiki-h2">Key Substantive Revisions (Doujin to Bunko)</h2>' +
      '<div class="table-wrap"><table class="data-table">' +
        "<thead><tr><th>Unit</th><th>Doujin (2001/2002)</th><th>Bunko (2007/2008)</th><th>Significance</th></tr></thead>" +
        "<tbody>" + revRows + "</tbody>" +
      "</table></div>" +

      '<h2 class="wiki-h2">Doujin OCR Scan Traps</h2>' +
      '<div class="table-wrap"><table class="data-table">' +
        "<thead><tr><th>Location</th><th>OCR Artifact</th><th>Actual / Bunko Reading</th></tr></thead>" +
        "<tbody>" + ocrRows + "</tbody>" +
      "</table></div>";
  }

  function renderReading() {
    setPageTitle("Reading & Watching List");

    const mediaList = ["all"];
    const seen = Object.create(null);
    for (let i = 0; i < READING.length; i++) {
      const m = READING[i].medium;
      if (m && !seen[m]) {
        seen[m] = true;
        mediaList.push(m);
      }
    }

    const filtered = READING.filter(function (item) {
      if (state.readingPriority !== "all" && item.priority !== state.readingPriority) return false;
      if (state.readingMedium !== "all" && item.medium !== state.readingMedium) return false;
      return true;
    });

    const pRow = ["all", "Essential", "Core", "Deep-Dive"].map(function (val) {
      const label = val === "all" ? "All" : val;
      const cls = state.readingPriority === val ? "filter-btn active" : "filter-btn";
      return '<button type="button" class="' + cls + '" aria-pressed="' + (state.readingPriority === val) + '" data-reading-priority="' + esc(val) + '">' + esc(label) + "</button>";
    }).join("");

    const mRow = mediaList.map(function (val) {
      const label = val === "all" ? "All" : val;
      const cls = state.readingMedium === val ? "filter-btn active" : "filter-btn";
      return '<button type="button" class="' + cls + '" aria-pressed="' + (state.readingMedium === val) + '" data-reading-medium="' + esc(val) + '">' + esc(label) + "</button>";
    }).join("");

    const rows = filtered.map(function (item) {
      const url = safeUrl(item.url);
      const titleHtml = url
        ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(item.title) + "</a>"
        : esc(item.title);
      const refLinks = (Array.isArray(item.ref_ids) ? item.ref_ids : []).map(function (rid) {
        const ref = REF_BY_ID[rid];
        return '<a href="#/article/' + esc(rid) + '">' + esc(ref ? ref.title : rid) + "</a>";
      }).join(" · ");
      return (
        "<tr>" +
          "<td>" +
            "<div><strong>" + titleHtml + "</strong></div>" +
            '<div class="cell-muted">' + esc(item.creator) + (item.year ? " (" + esc(item.year) + ")" : "") + "</div>" +
          "</td>" +
          "<td>" +
            "<div>" + esc(item.priority) + "</div>" +
            '<div class="cell-muted">' + esc(item.medium) + (item.category ? " · " + esc(item.category) : "") + "</div>" +
          "</td>" +
          '<td class="cell-prose">' +
            "<div>" + esc(item.why_it_matters) + "</div>" +
            (refLinks ? '<div class="inline-refs">Articles: ' + refLinks + "</div>" : "") +
          "</td>" +
        "</tr>"
      );
    }).join("");

    elContent.innerHTML =
      '<div class="crumb"><a href="#/">Main Page</a><span class="crumb-sep">/</span><span>Reading</span></div>' +
      '<h1 class="wiki-h1">Reading &amp; Watching List (' + filtered.length + (filtered.length === READING.length ? "" : " of " + READING.length) + ")</h1>" +
      '<div class="filter-bar">' +
        '<div class="filter-row"><span class="filter-label">Priority:</span>' + pRow + "</div>" +
        '<div class="filter-row"><span class="filter-label">Medium:</span>' + mRow + "</div>" +
      "</div>" +
      '<div class="table-wrap"><table class="data-table">' +
        "<thead><tr><th>Work &amp; Creator</th><th>Priority &amp; Medium</th><th>Relevance &amp; Articles</th></tr></thead>" +
        "<tbody>" + rows + "</tbody>" +
      "</table></div>";
  }

  function renderSearch(query) {
    const clean = String(query || "").trim();
    const q = clean.toLowerCase();
    setPageTitle(clean ? "Search: " + clean : "Search");

    if (!q) {
      elContent.innerHTML =
        '<div class="crumb"><a href="#/">Main Page</a><span class="crumb-sep">/</span><span>Search</span></div>' +
        '<h1 class="wiki-h1">Search Wiki</h1>' +
        '<p class="prose muted">Enter a term, philosopher, kanji compound, furigana reading, or citation in the header search box.</p>';
      return;
    }

    const refMatches = REFS.filter(function (r) {
      const parts = [
        r.id, r.title, r.jp_term, DOMAIN_LABELS[r.domain] || "", r.tier,
        joinList(r.chapters, " "), joinList(r.issue_flags, " "),
        r.external_source, r.translation_loss, r.author_adaptation
      ];
      const qts = Array.isArray(r.quotes) ? r.quotes : [];
      for (let i = 0; i < qts.length; i++) {
        parts.push(qts[i].en, qts[i].jp_inline, qts[i].speaker, qts[i].chapter, qts[i].citation);
      }
      return matchQuery(parts, q);
    });

    const chapterMatches = ALL_CHAPTERS.filter(function (ch) {
      return matchQuery([
        ch.unit_id, ch.jp_title, ch.en_subtitle_doujin, ch.orig_release,
        ch.in_universe_date, joinList(ch.key_motifs, " "), joinList(ch.cross_links, " "), ch.note
      ], q);
    });

    const rubyMatches = RUBY.filter(function (row) {
      return matchQuery([
        row.kanji, row.ruby, row.literal_kanji, row.forced_reading,
        row.lost_meaning, row.edition_note, row.citation, row.context_inline
      ], q);
    });

    const readingMatches = READING.filter(function (item) {
      return matchQuery([
        item.title, item.creator, item.year, item.medium, item.priority,
        item.category, item.why_it_matters, joinList(item.ref_ids, " ")
      ], q);
    });

    const epMatches = (Array.isArray(DIFFS.epigraph_removals) ? DIFFS.epigraph_removals : []).filter(function (row) {
      return matchQuery([row.doujin_loc, row.text, row.status], q);
    });
    const revMatches = (Array.isArray(DIFFS.key_revisions) ? DIFFS.key_revisions : []).filter(function (row) {
      return matchQuery([row.unit, row.doujin, row.bunko, row.note], q);
    });

    const total = refMatches.length + chapterMatches.length + rubyMatches.length + readingMatches.length + epMatches.length + revMatches.length;

    let body = "";

    if (refMatches.length) {
      body +=
        '<h2 class="wiki-h2">Articles (' + refMatches.length + ")</h2>" +
        '<ul class="wiki-list">' +
        refMatches.map(function (r) {
          return (
            "<li>" +
              '<a href="#/article/' + esc(r.id) + '">' + esc(r.title) + "</a>" +
              (r.jp_term ? ' <span class="wiki-item-note" lang="ja">— ' + esc(r.jp_term) + "</span>" : "") +
              ' <span class="wiki-item-note">(' + esc(DOMAIN_LABELS[r.domain] || r.domain) + ")</span>" +
              (r.external_source ? '<div class="wiki-item-note">' + esc(firstSentence(r.external_source, 160)) + "</div>" : "") +
            "</li>"
          );
        }).join("") +
        "</ul>";
    }

    if (chapterMatches.length) {
      body +=
        '<h2 class="wiki-h2">Chapters &amp; Sections (' + chapterMatches.length + ")</h2>" +
        '<ul class="wiki-list">' +
        chapterMatches.map(function (ch) {
          return (
            '<li><a href="#/chapter/' + esc(ch.unit_id) + '" lang="ja">' + esc(ch.jp_title) + "</a>" +
            (ch.in_universe_date ? ' <span class="wiki-item-note">(' + esc(ch.in_universe_date) + ")</span>" : "") +
            "</li>"
          );
        }).join("") +
        "</ul>";
    }

    if (rubyMatches.length) {
      body += '<h2 class="wiki-h2">Ruby Glossary (' + rubyMatches.length + ")</h2>" + renderRubyTable(rubyMatches);
    }

    if (epMatches.length || revMatches.length) {
      body += '<h2 class="wiki-h2">Edition Diffs (' + (epMatches.length + revMatches.length) + ')</h2><ul class="wiki-list">';
      body += epMatches.map(function (row) {
        return '<li><a href="#/editions">' + esc(row.doujin_loc) + "</a> — " + esc(firstSentence(row.text, 160)) + "</li>";
      }).join("");
      body += revMatches.map(function (row) {
        return '<li><a href="#/editions">' + esc(row.unit) + '</a> — <span lang="ja">' + esc(row.doujin) + " → " + esc(row.bunko) + "</span> (" + esc(firstSentence(row.note, 140)) + ")</li>";
      }).join("");
      body += "</ul>";
    }

    if (readingMatches.length) {
      body +=
        '<h2 class="wiki-h2">Reading &amp; Watching (' + readingMatches.length + ')</h2><ul class="wiki-list">' +
        readingMatches.map(function (item) {
          const u = safeUrl(item.url);
          const link = u
            ? '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(item.title) + "</a>"
            : '<a href="#/reading">' + esc(item.title) + "</a>";
          return "<li>" + link + " — " + esc(item.creator) + ' <span class="wiki-item-note">[' + esc(item.priority) + " · " + esc(item.medium) + "]</span></li>";
        }).join("") +
        "</ul>";
    }

    if (!total) {
      body = '<p class="prose muted" style="margin-top:24px;">No pages match “' + esc(clean) + '”.</p>';
    }

    elContent.innerHTML =
      '<div class="crumb"><a href="#/">Main Page</a><span class="crumb-sep">/</span><span>Search</span></div>' +
      '<h1 class="wiki-h1">Search: “' + esc(clean) + '”</h1>' +
      '<p class="lead">' + total + " matching results across articles, chapters, ruby glossary, editions, and reading list.</p>" +
      body;
  }

  function updateNavHighlight(activeRoute) {
    const links = elNav.querySelectorAll("[data-route]");
    for (let i = 0; i < links.length; i++) {
      const a = links[i];
      const match = a.getAttribute("data-route") === activeRoute;
      a.classList.toggle("active", match);
      a.setAttribute("aria-current", match ? "page" : "false");
    }
  }

  function parseRoute() {
    const raw = window.location.hash || "#/";
    const stripped = raw.replace(/^#/, "");
    const qIdx = stripped.indexOf("?");
    const pathPart = qIdx === -1 ? stripped : stripped.slice(0, qIdx);
    const queryPart = qIdx === -1 ? "" : stripped.slice(qIdx + 1);
    const parts = pathPart.replace(/^\/+|\/+$/g, "").split("/").filter(Boolean);

    if (parts.length === 0) return { view: "home" };
    const head = parts[0];
    const arg = parts[1] ? decodePart(parts[1]) : "";

    if (head === "article" && arg) return { view: "article", arg: arg };
    if (head === "category" && arg) return { view: "category", arg: arg };
    if (head === "flag" && arg) return { view: "flag", arg: arg };
    if (head === "chapter" && arg) return { view: "chapter", arg: arg };
    if (head === "all") return { view: "all" };
    if (head === "ruby") return { view: "ruby" };
    if (head === "chronology") return { view: "chronology" };
    if (head === "editions") return { view: "editions" };
    if (head === "reading") return { view: "reading" };
    if (head === "search") {
      const params = new URLSearchParams(queryPart);
      return { view: "search", arg: params.get("q") || "" };
    }
    return { view: "notfound", arg: pathPart };
  }

  function renderRoute() {
    const r = parseRoute();
    hideSuggest();

    if (r.view === "home") {
      updateNavHighlight("home");
      renderHome();
    } else if (r.view === "all") {
      updateNavHighlight("all");
      renderAllArticles();
    } else if (r.view === "chronology" || r.view === "chapter") {
      updateNavHighlight("chronology");
      if (r.view === "chapter") renderChapter(r.arg);
      else renderChronology();
    } else if (r.view === "ruby") {
      updateNavHighlight("ruby");
      renderRuby();
    } else if (r.view === "editions") {
      updateNavHighlight("editions");
      renderEditions();
    } else if (r.view === "reading") {
      updateNavHighlight("reading");
      renderReading();
    } else if (r.view === "article") {
      updateNavHighlight("");
      renderArticle(r.arg);
    } else if (r.view === "category") {
      updateNavHighlight("");
      renderCategory(r.arg);
    } else if (r.view === "flag") {
      updateNavHighlight("");
      renderFlag(r.arg);
    } else if (r.view === "search") {
      updateNavHighlight("");
      elSearch.value = r.arg;
      renderSearch(r.arg);
    } else {
      updateNavHighlight("");
      setPageTitle("Page Not Found");
      elContent.innerHTML =
        '<div class="crumb"><a href="#/">Main Page</a></div>' +
        '<h1 class="wiki-h1">Page Not Found</h1>' +
        '<p class="prose">Unknown wiki path <span class="mono">' + esc(r.arg) + '</span>. Return to <a href="#/">Main Page</a>.</p>';
    }

    window.scrollTo(0, 0);
  }

  function buildSuggestions(rawQuery) {
    const clean = String(rawQuery || "").trim();
    const q = clean.toLowerCase();
    if (!q) return [];

    const results = [];
    for (let i = 0; i < REFS.length && results.length < 5; i++) {
      const r = REFS[i];
      if (matchQuery([r.title, r.jp_term, r.id, DOMAIN_LABELS[r.domain] || ""], q)) {
        results.push({
          href: "#/article/" + r.id,
          title: r.title,
          meta: "Article" + (r.jp_term ? " · " + r.jp_term : "")
        });
      }
    }

    for (let i = 0; i < ALL_CHAPTERS.length && results.length < 7; i++) {
      const ch = ALL_CHAPTERS[i];
      if (matchQuery([ch.jp_title, ch.en_subtitle_doujin || "", ch.unit_id], q)) {
        results.push({
          href: "#/chapter/" + ch.unit_id,
          title: ch.jp_title,
          meta: "Chapter · " + (ch.in_universe_date || ch.unit_id)
        });
      }
    }

    for (let i = 0; i < RUBY.length && results.length < 8; i++) {
      const rb = RUBY[i];
      if (matchQuery([rb.kanji, rb.ruby, rb.literal_kanji, rb.forced_reading], q)) {
        results.push({
          href: "#/search?q=" + encodeURIComponent(rb.kanji),
          title: rb.kanji + " 《" + rb.ruby + "》",
          meta: "Ruby · " + rb.literal_kanji
        });
      }
    }

    results.push({
      href: "#/search?q=" + encodeURIComponent(clean),
      title: "Search all pages for “" + clean + "”",
      meta: "Full-text wiki search"
    });

    return results;
  }

  function renderSuggest() {
    const items = buildSuggestions(elSearch.value);
    state.suggestItems = items;
    state.suggestIndex = -1;

    if (!items.length) {
      hideSuggest();
      return;
    }

    elSuggest.innerHTML = items.map(function (it, idx) {
      return (
        '<a href="' + esc(it.href) + '" class="suggest-item" role="option" data-suggest-idx="' + idx + '">' +
          '<span class="suggest-title">' + esc(it.title) + "</span>" +
          '<span class="suggest-meta">' + esc(it.meta) + "</span>" +
        "</a>"
      );
    }).join("");
    elSuggest.hidden = false;
    elSearch.setAttribute("aria-expanded", "true");
  }

  function hideSuggest() {
    elSuggest.hidden = true;
    elSuggest.innerHTML = "";
    state.suggestItems = [];
    state.suggestIndex = -1;
    elSearch.setAttribute("aria-expanded", "false");
  }

  function updateSuggestActive() {
    const nodes = elSuggest.querySelectorAll(".suggest-item");
    for (let i = 0; i < nodes.length; i++) {
      nodes[i].classList.toggle("is-active", i === state.suggestIndex);
    }
  }

  function renderFooter() {
    const bits = [];
    if (META.work_title) bits.push(META.work_title);
    if (META.author) bits.push(META.author);
    if (META.editions) bits.push(META.editions);
    elFooter.textContent = bits.join(" — ");
  }

  elThemeBtn.addEventListener("click", function () {
    applyTheme(state.theme === "dark" ? "light" : "dark", true);
  });

  if (window.matchMedia) {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    if (mq && typeof mq.addEventListener === "function") {
      mq.addEventListener("change", function (ev) {
        let saved = null;
        try {
          saved = window.localStorage.getItem(STORAGE_THEME_KEY);
        } catch (_) {}
        if (saved !== "dark" && saved !== "light") {
          applyTheme(ev.matches ? "dark" : "light", false);
        }
      });
    }
  }

  elSearch.addEventListener("input", function () {
    renderSuggest();
  });

  elSearch.addEventListener("focus", function () {
    if (elSearch.value.trim()) renderSuggest();
  });

  elSearch.addEventListener("keydown", function (ev) {
    if (ev.key === "ArrowDown" && !elSuggest.hidden && state.suggestItems.length) {
      ev.preventDefault();
      state.suggestIndex = (state.suggestIndex + 1) % state.suggestItems.length;
      updateSuggestActive();
      return;
    }

    if (ev.key === "ArrowUp" && !elSuggest.hidden && state.suggestItems.length) {
      ev.preventDefault();
      state.suggestIndex = state.suggestIndex <= 0 ? state.suggestItems.length - 1 : state.suggestIndex - 1;
      updateSuggestActive();
      return;
    }

    if (ev.key === "Enter") {
      const clean = elSearch.value.trim();
      if (state.suggestIndex >= 0 && state.suggestItems[state.suggestIndex]) {
        ev.preventDefault();
        window.location.hash = state.suggestItems[state.suggestIndex].href;
        hideSuggest();
        elSearch.blur();
      } else if (clean) {
        ev.preventDefault();
        window.location.hash = "#/search?q=" + encodeURIComponent(clean);
        hideSuggest();
        elSearch.blur();
      }
      return;
    }

    if (ev.key === "Escape") {
      if (!elSuggest.hidden) {
        hideSuggest();
      } else if (elSearch.value !== "") {
        elSearch.value = "";
      } else {
        elSearch.blur();
      }
    }
  });

  document.addEventListener("keydown", function (ev) {
    const tag = document.activeElement ? document.activeElement.tagName : "";
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (ev.key === "/" && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      ev.preventDefault();
      elSearch.focus();
      elSearch.select();
    }
  });

  document.addEventListener("click", function (ev) {
    if (!elSuggest.hidden && !ev.target.closest(".search-box")) {
      hideSuggest();
    }
  });

  elContent.addEventListener("click", function (ev) {
    const scrollBtn = ev.target.closest("[data-scroll-id]");
    if (scrollBtn) {
      const target = document.getElementById(scrollBtn.getAttribute("data-scroll-id"));
      if (target) target.scrollIntoView({ block: "start" });
      return;
    }

    const chronoBtn = ev.target.closest("[data-chrono-order]");
    if (chronoBtn) {
      state.chronoOrder = chronoBtn.getAttribute("data-chrono-order") || "publication";
      renderChronology();
      return;
    }

    const pBtn = ev.target.closest("[data-reading-priority]");
    if (pBtn) {
      state.readingPriority = pBtn.getAttribute("data-reading-priority") || "all";
      renderReading();
      return;
    }

    const mBtn = ev.target.closest("[data-reading-medium]");
    if (mBtn) {
      state.readingMedium = mBtn.getAttribute("data-reading-medium") || "all";
      renderReading();
      return;
    }

    const copyBtn = ev.target.closest("[data-copy]");
    if (copyBtn) {
      const text = copyBtn.getAttribute("data-copy") || "";
      if (text && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          copyBtn.textContent = "Copied: " + text;
          window.setTimeout(function () {
            if (copyBtn.isConnected) copyBtn.textContent = text;
          }, 1200);
        }).catch(function () {});
      }
    }
  });

  window.addEventListener("hashchange", renderRoute);

  applyTheme(state.theme, false);
  renderFooter();
  renderRoute();
})();
