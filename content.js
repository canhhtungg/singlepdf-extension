(() => {
  const STYLE_ID = "__singlepdf_override__";
  const PAGINATION_ATTRS = [
    "data-singlepdf-unclip",
    "data-singlepdf-unflex",
    "data-singlepdf-untable",
    "data-singlepdf-unfloat",
    "data-singlepdf-unmonolith",
    "data-singlepdf-unsticky",
    "data-singlepdf-keep-intact",
    "data-singlepdf-keep-next",
    "data-singlepdf-hidden-iframe",
    "data-singlepdf-xorigin-id",
  ];
  const SKIP_TAGS = new Set([
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "LINK",
    "META",
    "HEAD",
    "BR",
    "HR",
    "OPTION",
  ]);
  const MEDIA_OR_ATOMIC_TAGS = new Set([
    "IMG",
    "SVG",
    "CANVAS",
    "VIDEO",
    "AUDIO",
    "IFRAME",
    "TABLE",
    "PRE",
    "CODE",
  ]);
  const SHORT_TEXT_TAGS = new Set(["P", "LI", "DT", "DD", "FIGCAPTION"]);
  const BLOCK_CHILD_TAGS = new Set([
    "DIV",
    "P",
    "SECTION",
    "ARTICLE",
    "MAIN",
    "HEADER",
    "FOOTER",
    "ASIDE",
    "UL",
    "OL",
    "LI",
    "TABLE",
    "FIGURE",
    "BLOCKQUOTE",
    "PRE",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
  ]);
  const DIAGRAM_WRAPPER_TAGS = new Set(["DIV", "FIGURE", "SECTION", "ARTICLE"]);

  const state = {
    savedScrollX: 0,
    savedScrollY: 0,
    savedScrollBehavior: null,
    taggedElements: [],
    inlineOverrides: [],
    injectedStyleNodes: [],
    iframeProxies: [],
    prepared: false,
  };

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function isPlaceholderSrc(src) {
    if (!src) return true;
    const trimmed = src.trim();
    if (!trimmed) return true;
    return (
      trimmed.startsWith("data:image/svg+xml") ||
      trimmed.startsWith("data:image/gif;base64,R0lGOD") ||
      trimmed === "about:blank"
    );
  }

  function isSingleColumnGrid(gridTemplateColumns) {
    if (!gridTemplateColumns || gridTemplateColumns === "none") return true;
    const tracks = gridTemplateColumns.trim().split(/\s+/).filter(Boolean);
    return tracks.length <= 1;
  }

  function isLeafTextBlock(el) {
    if (el.tagName !== "DIV") return false;
    const text = el.textContent ? el.textContent.trim() : "";
    if (text.length < 20) return false;
    for (const child of el.children) {
      if (BLOCK_CHILD_TAGS.has(child.tagName)) {
        return false;
      }
    }
    return true;
  }

  function resolveUrlSafe(raw, baseURI) {
    if (!raw || !baseURI) return raw;
    const trimmed = raw.trim();
    if (
      !trimmed ||
      trimmed.startsWith("data:") ||
      trimmed.startsWith("blob:") ||
      trimmed.startsWith("javascript:") ||
      trimmed.startsWith("#")
    ) {
      return raw;
    }
    try {
      return new URL(trimmed, baseURI).href;
    } catch {
      return raw;
    }
  }

  function resolveUrlsInSubtree(root, baseURI) {
    if (!baseURI) return;
    const withSrc = root.querySelectorAll("[src]");
    for (const el of withSrc) {
      const val = el.getAttribute("src");
      const resolved = resolveUrlSafe(val, baseURI);
      if (resolved && resolved !== val) {
        el.setAttribute("src", resolved);
      }
    }
    const withHref = root.querySelectorAll("a[href], link[href]");
    for (const el of withHref) {
      const val = el.getAttribute("href");
      const resolved = resolveUrlSafe(val, baseURI);
      if (resolved && resolved !== val) {
        el.setAttribute("href", resolved);
      }
    }
    const withSrcset = root.querySelectorAll("[srcset]");
    for (const el of withSrcset) {
      const srcset = el.getAttribute("srcset");
      if (!srcset) continue;
      const rewritten = srcset
        .split(",")
        .map((entry) => {
          const parts = entry.trim().split(/\s+/);
          if (parts.length === 0) return entry;
          parts[0] = resolveUrlSafe(parts[0], baseURI);
          return parts.join(" ");
        })
        .join(", ");
      el.setAttribute("srcset", rewritten);
    }
  }

  function tagElement(el, attr, value = "1") {
    if (!el.hasAttribute(attr)) {
      el.setAttribute(attr, value);
      state.taggedElements.push({ el, attr });
    }
  }

  function clearInjectedStyles() {
    for (const node of state.injectedStyleNodes) {
      try {
        node.remove();
      } catch {
        // Ignore detached nodes.
      }
    }
    state.injectedStyleNodes = [];

    const existing = document.getElementById(STYLE_ID);
    if (existing) existing.remove();
  }

  function clearIframeProxies() {
    for (const { proxy } of state.iframeProxies) {
      try {
        proxy.remove();
      } catch {
        // Ignore already removed proxies.
      }
    }
    state.iframeProxies = [];

    const leftovers = document.querySelectorAll("[data-singlepdf-iframe-proxy]");
    for (const el of leftovers) {
      el.remove();
    }
  }

  function setInlineImportant(el, prop, value) {
    const prevValue = el.style.getPropertyValue(prop);
    const prevPriority = el.style.getPropertyPriority(prop);
    if (prevValue === value && prevPriority === "important") return false;
    state.inlineOverrides.push({ el, prop, prevValue, prevPriority });
    el.style.setProperty(prop, value, "important");
    return true;
  }

  function clearInlineOverrides() {
    for (let i = state.inlineOverrides.length - 1; i >= 0; i--) {
      const { el, prop, prevValue, prevPriority } = state.inlineOverrides[i];
      try {
        if (prevValue) {
          el.style.setProperty(prop, prevValue, prevPriority || "");
        } else {
          el.style.removeProperty(prop);
        }
      } catch {
        // Element may have been detached.
      }
    }
    state.inlineOverrides = [];
  }

  function clearPaginationTags() {
    clearInlineOverrides();
    for (const { el, attr } of state.taggedElements) {
      try {
        el.removeAttribute(attr);
      } catch {
        // Element may have been detached.
      }
    }
    state.taggedElements = [];

    for (const attr of PAGINATION_ATTRS) {
      const leftovers = document.querySelectorAll(`[${attr}]`);
      for (const el of leftovers) {
        el.removeAttribute(attr);
      }
    }
  }

  function createProxyFromDocument(iframe, iframeRect, doc) {
    const proxy = document.createElement("div");
    proxy.setAttribute("data-singlepdf-iframe-proxy", "1");

    const bodyStyle = doc.defaultView
      ? doc.defaultView.getComputedStyle(doc.body)
      : null;

    proxy.style.width = `${Math.round(iframeRect.width)}px`;
    proxy.style.maxWidth = "100%";
    proxy.style.boxSizing = "border-box";
    proxy.style.display = "block";
    if (bodyStyle) {
      proxy.style.fontFamily = bodyStyle.fontFamily;
      proxy.style.fontSize = bodyStyle.fontSize;
      proxy.style.lineHeight = bodyStyle.lineHeight;
      proxy.style.color = bodyStyle.color;
      if (
        bodyStyle.backgroundColor &&
        bodyStyle.backgroundColor !== "rgba(0, 0, 0, 0)" &&
        bodyStyle.backgroundColor !== "transparent"
      ) {
        proxy.style.backgroundColor = bodyStyle.backgroundColor;
      }
      proxy.style.padding = bodyStyle.padding;
    }

    const baseURI = doc.baseURI || iframe.src || document.baseURI;

    // Copy iframe stylesheets so inner formatting stays intact
    if (doc.head) {
      const styleNodes = doc.head.querySelectorAll('style, link[rel="stylesheet"]');
      for (const node of styleNodes) {
        const clone = document.importNode(node, true);
        if (clone.tagName === "LINK") {
          const href = clone.getAttribute("href");
          const resolved = resolveUrlSafe(href, baseURI);
          if (resolved) clone.setAttribute("href", resolved);
        }
        proxy.appendChild(clone);
      }
    }

    // Clone body children (excluding scripts)
    for (const child of Array.from(doc.body.childNodes)) {
      if (child.nodeType === Node.ELEMENT_NODE && child.tagName === "SCRIPT") {
        continue;
      }
      const imported = document.importNode(child, true);
      proxy.appendChild(imported);
    }

    // Strip any nested script tags inside cloned subtrees
    const nestedScripts = proxy.querySelectorAll("script");
    for (const s of nestedScripts) s.remove();

    resolveUrlsInSubtree(proxy, baseURI);

    // Replace canvas elements inside iframe with PNG snapshots
    const origCanvases = doc.body.querySelectorAll("canvas");
    const clonedCanvases = proxy.querySelectorAll("canvas");
    for (let i = 0; i < Math.min(origCanvases.length, clonedCanvases.length); i++) {
      try {
        const dataUrl = origCanvases[i].toDataURL("image/png");
        const img = document.createElement("img");
        img.src = dataUrl;
        img.style.maxWidth = "100%";
        img.style.height = "auto";
        clonedCanvases[i].replaceWith(img);
      } catch {
        // Ignore tainted canvas.
      }
    }

    return proxy;
  }

  function flattenAccessibleIframes() {
    clearIframeProxies();
    const iframes = Array.from(document.querySelectorAll("iframe"));
    const blockedCrossOrigin = [];
    let flattenedCount = 0;

    for (let idx = 0; idx < iframes.length; idx++) {
      const iframe = iframes[idx];
      let rect;
      let style;
      try {
        style = window.getComputedStyle(iframe);
        rect = iframe.getBoundingClientRect();
      } catch {
        continue;
      }

      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        rect.width < 180 ||
        rect.height < 140
      ) {
        continue;
      }

      let doc = null;
      let crossOrigin = false;
      try {
        doc = iframe.contentDocument;
        if (doc && doc.body) {
          // Verify actual read access
          void doc.body.childNodes.length;
        }
      } catch {
        crossOrigin = true;
      }

      if (crossOrigin || !doc || !doc.body) {
        if (iframe.src && /^https?:/i.test(iframe.src)) {
          const xoId = `xo-${idx}`;
          tagElement(iframe, "data-singlepdf-xorigin-id", xoId);
          blockedCrossOrigin.push({
            id: xoId,
            src: iframe.src,
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          });
        }
        continue;
      }

      const innerHeight = Math.max(
        doc.documentElement ? doc.documentElement.scrollHeight : 0,
        doc.body.scrollHeight || 0
      );
      const hasContent =
        (doc.body.innerText && doc.body.innerText.trim().length > 30) ||
        Boolean(doc.body.querySelector("img, svg, canvas, table"));

      if (innerHeight < 140 || !hasContent) {
        continue;
      }

      try {
        const proxy = createProxyFromDocument(iframe, rect, doc);
        iframe.parentNode.insertBefore(proxy, iframe.nextSibling);
        tagElement(iframe, "data-singlepdf-hidden-iframe");
        state.iframeProxies.push({ iframe, proxy });
        flattenedCount += 1;
      } catch {
        // Keep original iframe if cloning fails.
      }
    }

    return { flattenedCount, blockedCrossOrigin };
  }

  function mountCrossOriginProxy(xoId, payload) {
    const iframe = document.querySelector(`[data-singlepdf-xorigin-id="${xoId}"]`);
    if (!iframe || !iframe.parentNode || !payload || !payload.bodyHtml) {
      return false;
    }

    const rect = iframe.getBoundingClientRect();
    const proxy = document.createElement("div");
    proxy.setAttribute("data-singlepdf-iframe-proxy", "1");
    proxy.style.width = `${Math.round(rect.width)}px`;
    proxy.style.maxWidth = "100%";
    proxy.style.boxSizing = "border-box";
    proxy.style.display = "block";

    if (payload.bodyStyle) {
      if (payload.bodyStyle.fontFamily) proxy.style.fontFamily = payload.bodyStyle.fontFamily;
      if (payload.bodyStyle.fontSize) proxy.style.fontSize = payload.bodyStyle.fontSize;
      if (payload.bodyStyle.lineHeight) proxy.style.lineHeight = payload.bodyStyle.lineHeight;
      if (payload.bodyStyle.color) proxy.style.color = payload.bodyStyle.color;
      if (payload.bodyStyle.padding) proxy.style.padding = payload.bodyStyle.padding;
      if (
        payload.bodyStyle.backgroundColor &&
        payload.bodyStyle.backgroundColor !== "rgba(0, 0, 0, 0)" &&
        payload.bodyStyle.backgroundColor !== "transparent"
      ) {
        proxy.style.backgroundColor = payload.bodyStyle.backgroundColor;
      }
    }

    if (Array.isArray(payload.stylesheets)) {
      for (const sheet of payload.stylesheets) {
        if (sheet.type === "style" && sheet.text) {
          const st = document.createElement("style");
          st.textContent = sheet.text;
          proxy.appendChild(st);
        } else if (sheet.type === "link" && sheet.href) {
          const link = document.createElement("link");
          link.rel = "stylesheet";
          link.href = sheet.href;
          proxy.appendChild(link);
        }
      }
    }

    const bodyContainer = document.createElement("div");
    bodyContainer.innerHTML = payload.bodyHtml;
    const scripts = bodyContainer.querySelectorAll("script");
    for (const s of scripts) s.remove();
    resolveUrlsInSubtree(bodyContainer, payload.baseURI || iframe.src);
    proxy.appendChild(bodyContainer);

    iframe.parentNode.insertBefore(proxy, iframe.nextSibling);
    tagElement(iframe, "data-singlepdf-hidden-iframe");
    state.iframeProxies.push({ iframe, proxy });
    return true;
  }

  function collectElementsAndShadows(maxNodes = 15000) {
    const elements = [];
    const shadowRoots = [];

    if (document.documentElement) elements.push(document.documentElement);
    if (document.body) elements.push(document.body);

    const queue = document.body ? [document.body] : [];
    while (queue.length > 0 && elements.length < maxNodes) {
      const root = queue.shift();
      const children = root.children;
      if (!children) continue;

      for (let i = 0; i < children.length && elements.length < maxNodes; i++) {
        const el = children[i];
        if (SKIP_TAGS.has(el.tagName)) continue;
        elements.push(el);
        queue.push(el);
        if (el.shadowRoot) {
          shadowRoots.push(el.shadowRoot);
          queue.push(el.shadowRoot);
        }
      }
    }

    return { elements, shadowRoots };
  }

  function tagElementsForSmartPagination(usableHeightPx, usableWidthPx, { reset = true } = {}) {
    if (reset) {
      clearInlineOverrides();
      // Preserve iframe hiding/xorigin tags across pagination passes
      for (let i = state.taggedElements.length - 1; i >= 0; i--) {
        const entry = state.taggedElements[i];
        if (
          entry.attr === "data-singlepdf-hidden-iframe" ||
          entry.attr === "data-singlepdf-xorigin-id"
        ) {
          continue;
        }
        try {
          entry.el.removeAttribute(entry.attr);
        } catch {}
        state.taggedElements.splice(i, 1);
      }
    }
    if (!document.body || !usableHeightPx) {
      return { adjustedCount: 0, shadowRoots: [] };
    }

    const paragraphKeepMax = Math.floor(usableHeightPx * 0.42);
    const diagramMax = Math.floor(usableHeightPx * 0.85);
    const rowKeepMax = Math.floor(usableHeightPx * 0.6);
    const wideBlockMin = Math.max(180, Math.floor((usableWidthPx || 700) * 0.35));

    const { elements, shadowRoots } = collectElementsAndShadows(15000);
    // Also guarantee all ancestors of text paragraphs and media are included even on huge DOMs
    const seen = new Set(elements);
    const anchors = document.querySelectorAll("p, img, svg, canvas, figure, article, main");
    for (let i = 0; i < Math.min(anchors.length, 400); i++) {
      for (let node = anchors[i]; node && node.nodeType === Node.ELEMENT_NODE; node = node.parentElement) {
        if (!seen.has(node) && !SKIP_TAGS.has(node.tagName)) {
          seen.add(node);
          elements.push(node);
        }
      }
    }
    let adjustedCount = 0;

    for (const el of elements) {
      if (!el || SKIP_TAGS.has(el.tagName)) continue;

      let style;
      let rect;
      try {
        style = window.getComputedStyle(el);
        rect = el.getBoundingClientRect();
      } catch {
        continue;
      }

      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        rect.width < 10 ||
        rect.height < 10
      ) {
        continue;
      }

      if (style.position === "sticky") {
        tagElement(el, "data-singlepdf-unsticky");
        if (setInlineImportant(el, "position", "static")) adjustedCount += 1;
      }

      if (el.tagName === "TR") {
        if (rect.height <= rowKeepMax) {
          tagElement(el, "data-singlepdf-keep-intact");
          if (setInlineImportant(el, "break-inside", "avoid")) adjustedCount += 1;
        }
        continue;
      }

      if (
        (SHORT_TEXT_TAGS.has(el.tagName) || isLeafTextBlock(el)) &&
        rect.height <= paragraphKeepMax
      ) {
        tagElement(el, "data-singlepdf-keep-intact");
        if (setInlineImportant(el, "break-inside", "avoid")) adjustedCount += 1;

        // Keep bold/italic CKEditor-style subheadings glued to the paragraph below them
        if (
          el.tagName === "P" &&
          rect.height <= 64 &&
          el.querySelector("strong, b") &&
          (el.textContent || "").trim().length > 0 &&
          (el.textContent || "").trim().length <= 120
        ) {
          tagElement(el, "data-singlepdf-keep-next");
          setInlineImportant(el, "break-after", "avoid");
        }
      } else if (
        DIAGRAM_WRAPPER_TAGS.has(el.tagName) &&
        rect.height >= 40 &&
        rect.height <= diagramMax &&
        el.querySelector("img, svg, canvas") &&
        el.children.length <= 6
      ) {
        tagElement(el, "data-singlepdf-keep-intact");
        if (setInlineImportant(el, "break-inside", "avoid")) adjustedCount += 1;
      }

      if (MEDIA_OR_ATOMIC_TAGS.has(el.tagName)) continue;

      const isWideTextWrapper = rect.width >= wideBlockMin && rect.height >= 48;
      const isMediumOrTallWrapper = rect.width >= 160 && rect.height >= 120;
      const isScrollBox =
        rect.height >= 120 &&
        rect.width >= 160 &&
        el.scrollHeight > el.clientHeight + 20 &&
        (style.overflowY === "auto" || style.overflowY === "scroll");

      if (
        isWideTextWrapper &&
        (style.display === "inline-block" ||
          style.display === "inline-flex" ||
          style.display === "inline-grid")
      ) {
        tagElement(el, "data-singlepdf-unflex");
        if (setInlineImportant(el, "display", "block")) adjustedCount += 1;
      } else if (isWideTextWrapper && style.display === "inline-table") {
        tagElement(el, "data-singlepdf-untable");
        if (setInlineImportant(el, "display", "table")) adjustedCount += 1;
      }

      if (
        isMediumOrTallWrapper &&
        ((style.display === "flex" && style.flexDirection === "column") ||
          (style.display === "grid" && isSingleColumnGrid(style.gridTemplateColumns)))
      ) {
        tagElement(el, "data-singlepdf-unflex");
        if (setInlineImportant(el, "display", "block")) adjustedCount += 1;
      }

      if (
        style.float !== "none" &&
        rect.width >= wideBlockMin &&
        rect.height >= 120
      ) {
        tagElement(el, "data-singlepdf-unfloat");
        if (setInlineImportant(el, "float", "none")) adjustedCount += 1;
      }

      if (
        (isMediumOrTallWrapper || isScrollBox) &&
        (style.overflow !== "visible" ||
          style.overflowY !== "visible" ||
          isScrollBox)
      ) {
        tagElement(el, "data-singlepdf-unclip");
        if (setInlineImportant(el, "overflow", "visible")) adjustedCount += 1;
        setInlineImportant(el, "overflow-x", "visible");
        setInlineImportant(el, "overflow-y", "visible");
        setInlineImportant(el, "height", "auto");
        setInlineImportant(el, "max-height", "none");
      }

      if (
        isMediumOrTallWrapper &&
        ((style.contain && style.contain !== "none") ||
          (style.transform && style.transform !== "none") ||
          (style.filter && style.filter !== "none") ||
          (style.backdropFilter && style.backdropFilter !== "none"))
      ) {
        tagElement(el, "data-singlepdf-unmonolith");
        if (setInlineImportant(el, "contain", "none")) adjustedCount += 1;
        setInlineImportant(el, "transform", "none");
        setInlineImportant(el, "will-change", "auto");
        setInlineImportant(el, "filter", "none");
        setInlineImportant(el, "backdrop-filter", "none");
      }
    }

    return { adjustedCount, shadowRoots };
  }

  function buildOverrideCss({
    unlockCopy,
    printBackground,
    avoidPageBreakSplit,
    usableHeightPx,
  }) {
    const rules = [];
    if (unlockCopy) {
      rules.push(`
        *, *::before, *::after {
          -webkit-user-select: text !important;
          user-select: text !important;
        }
      `);
    }
    if (printBackground) {
      rules.push(`
        *, *::before, *::after {
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
      `);
    }
    if (avoidPageBreakSplit && usableHeightPx > 0) {
      const maxMediaHeight = Math.max(300, Math.floor(usableHeightPx * 0.92));
      rules.push(`
        html, body {
          height: auto !important;
          min-height: 0 !important;
          max-height: none !important;
          overflow: visible !important;
        }

        [data-singlepdf-hidden-iframe="1"] {
          display: none !important;
        }

        [data-singlepdf-unclip="1"] {
          overflow: visible !important;
          overflow-x: visible !important;
          overflow-y: visible !important;
          height: auto !important;
          max-height: none !important;
        }

        [data-singlepdf-unflex="1"] {
          display: block !important;
        }

        [data-singlepdf-untable="1"] {
          display: table !important;
        }

        [data-singlepdf-unfloat="1"] {
          float: none !important;
        }

        [data-singlepdf-unmonolith="1"] {
          contain: none !important;
          transform: none !important;
          will-change: auto !important;
          filter: none !important;
          backdrop-filter: none !important;
        }

        [data-singlepdf-unsticky="1"] {
          position: static !important;
        }

        [data-singlepdf-keep-intact="1"],
        img, svg, canvas, video, figure, picture, pre, blockquote,
        .katex-display, mjx-container {
          break-inside: avoid !important;
          page-break-inside: avoid !important;
        }

        img, video {
          max-height: ${maxMediaHeight}px !important;
          max-width: 100% !important;
          object-fit: contain !important;
        }

        svg, canvas {
          max-height: ${maxMediaHeight}px !important;
          max-width: 100% !important;
        }

        [data-singlepdf-keep-next="1"],
        h1, h2, h3, h4, h5, h6 {
          break-after: avoid !important;
          page-break-after: avoid !important;
          break-inside: avoid !important;
          page-break-inside: avoid !important;
        }

        p, li, dd, dt {
          orphans: 3 !important;
          widows: 3 !important;
        }
      `);
    }

    return rules.join("\n");
  }

  function injectOverrideStyle(options, shadowRoots = []) {
    clearInjectedStyles();
    const cssText = buildOverrideCss(options);
    if (!cssText) return;

    const mainStyle = document.createElement("style");
    mainStyle.id = STYLE_ID;
    mainStyle.textContent = cssText;
    (document.head || document.documentElement).appendChild(mainStyle);
    state.injectedStyleNodes.push(mainStyle);

    for (const root of shadowRoots) {
      try {
        const shadowStyle = document.createElement("style");
        shadowStyle.setAttribute("data-singlepdf-shadow-style", "1");
        shadowStyle.textContent = cssText;
        root.appendChild(shadowStyle);
        state.injectedStyleNodes.push(shadowStyle);
      } catch {
        // Ignore closed or immutable shadow roots.
      }
    }
  }

  function runMultiPassPagination(options) {
    let paginationAdjusted = 0;
    let shadowRoots = [];
    for (let pass = 0; pass < 3; pass++) {
      const reset = pass === 0;
      const prevCount = reset
        ? 0
        : state.taggedElements.length + state.inlineOverrides.length;
      const res = tagElementsForSmartPagination(
        options.usableHeightPx,
        options.usableWidthPx || 0,
        { reset }
      );
      shadowRoots = res.shadowRoots;
      injectOverrideStyle(
        {
          unlockCopy: Boolean(options.unlockCopy),
          printBackground: Boolean(options.printBackground),
          avoidPageBreakSplit: true,
          usableHeightPx: options.usableHeightPx || 0,
        },
        shadowRoots
      );
      const added =
        state.taggedElements.length + state.inlineOverrides.length - prevCount;
      paginationAdjusted += Math.max(0, added);
      if (added <= 0) break;
      void document.documentElement.offsetHeight;
    }
    return paginationAdjusted;
  }

  function hydrateLazyAttributes() {
    let hydratedCount = 0;
    const images = document.querySelectorAll("img");
    for (const img of images) {
      if (img.loading === "lazy") {
        img.loading = "eager";
      }

      const dataSrc =
        img.getAttribute("data-src") ||
        img.getAttribute("data-lazy-src") ||
        img.getAttribute("data-original") ||
        img.getAttribute("data-url");

      if (dataSrc && (isPlaceholderSrc(img.getAttribute("src")) || img.naturalWidth === 0)) {
        img.setAttribute("src", dataSrc);
        hydratedCount += 1;
      }

      const dataSrcset =
        img.getAttribute("data-srcset") || img.getAttribute("data-lazy-srcset");
      if (dataSrcset && !img.getAttribute("srcset")) {
        img.setAttribute("srcset", dataSrcset);
        hydratedCount += 1;
      }
    }

    const sources = document.querySelectorAll("picture source[data-srcset]");
    for (const source of sources) {
      if (!source.getAttribute("srcset")) {
        source.setAttribute("srcset", source.getAttribute("data-srcset"));
      }
    }

    return hydratedCount;
  }

  async function sweepScrollForLazyContent() {
    if (window.self !== window.top) return;

    const docEl = document.documentElement;
    const viewportHeight = Math.max(window.innerHeight || 800, 400);
    const maxHeight = Math.max(
      docEl.scrollHeight,
      document.body ? document.body.scrollHeight : 0
    );

    if (maxHeight <= viewportHeight * 1.15) {
      return;
    }

    const maxSteps = 22;
    const step = Math.max(Math.floor(viewportHeight * 0.85), Math.ceil(maxHeight / maxSteps));

    for (let y = 0; y < maxHeight; y += step) {
      window.scrollTo(0, y);
      await sleep(75);
    }
    window.scrollTo(0, maxHeight);
    await sleep(90);
    window.scrollTo(state.savedScrollX, state.savedScrollY);
  }

  async function waitForPendingImages(timeoutMs = 1800) {
    const pending = Array.from(document.querySelectorAll("img"))
      .filter((img) => img.currentSrc && !img.complete)
      .slice(0, 60);

    if (pending.length === 0) return;

    const waiters = pending.map(
      (img) =>
        new Promise((resolve) => {
          const finish = () => resolve();
          img.addEventListener("load", finish, { once: true });
          img.addEventListener("error", finish, { once: true });
        })
    );

    await Promise.race([Promise.all(waiters), sleep(timeoutMs)]);
  }

  function measurePage() {
    const docEl = document.documentElement;
    const body = document.body;
    const width = Math.max(
      docEl ? docEl.scrollWidth : 0,
      body ? body.scrollWidth : 0,
      window.innerWidth || 0
    );
    const height = Math.max(
      docEl ? docEl.scrollHeight : 0,
      body ? body.scrollHeight : 0,
      window.innerHeight || 0
    );
    return { width, height };
  }

  window.__singlePdfAgent = {
    async prepare(options = {}) {
      state.savedScrollX = window.scrollX || 0;
      state.savedScrollY = window.scrollY || 0;
      state.savedScrollBehavior = document.documentElement.style.scrollBehavior;
      state.prepared = true;

      document.documentElement.style.scrollBehavior = "auto";

      let hydratedCount = 0;
      if (options.loadLazyImages) {
        hydratedCount = hydrateLazyAttributes();
        await sweepScrollForLazyContent();
        hydrateLazyAttributes();
        await waitForPendingImages(1800);
      }

      const useSmartPagination =
        Boolean(options.avoidPageBreakSplit) &&
        Number.isFinite(options.usableHeightPx) &&
        options.usableHeightPx > 0;

      let flattenedIframes = 0;
      let blockedCrossOriginIframes = [];
      let paginationAdjusted = 0;

      if (useSmartPagination) {
        const iframeRes = flattenAccessibleIframes();
        flattenedIframes = iframeRes.flattenedCount;
        blockedCrossOriginIframes = iframeRes.blockedCrossOrigin;
        if (flattenedIframes > 0) {
          await waitForPendingImages(1200);
        }
        paginationAdjusted = runMultiPassPagination(options);
      } else {
        injectOverrideStyle(
          {
            unlockCopy: Boolean(options.unlockCopy),
            printBackground: Boolean(options.printBackground),
            avoidPageBreakSplit: false,
            usableHeightPx: 0,
          },
          []
        );
      }

      await new Promise((resolve) => requestAnimationFrame(() => resolve()));
      const metrics = measurePage();
      return {
        isTopFrame: window.self === window.top,
        width: metrics.width,
        height: metrics.height,
        hydratedCount,
        flattenedIframes,
        blockedCrossOriginIframes,
        paginationAdjusted,
      };
    },

    async rescanPagination(options = {}) {
      if (!options.avoidPageBreakSplit || !(options.usableHeightPx > 0)) {
        return 0;
      }
      const adjusted = runMultiPassPagination(options);
      await new Promise((resolve) => requestAnimationFrame(() => resolve()));
      return adjusted;
    },

    async mountCrossOriginProxies(proxies, options = {}) {
      let mounted = 0;
      for (const item of proxies || []) {
        if (mountCrossOriginProxy(item.id, item.payload)) {
          mounted += 1;
        }
      }
      if (mounted > 0) {
        await waitForPendingImages(1500);
        if (options.avoidPageBreakSplit && options.usableHeightPx > 0) {
          runMultiPassPagination(options);
        }
        await new Promise((resolve) => requestAnimationFrame(() => resolve()));
      }
      return mounted;
    },

    cleanup() {
      clearInjectedStyles();
      clearIframeProxies();
      clearPaginationTags();

      if (state.prepared) {
        if (state.savedScrollBehavior !== null) {
          document.documentElement.style.scrollBehavior = state.savedScrollBehavior;
        }
        window.scrollTo(state.savedScrollX, state.savedScrollY);
        state.prepared = false;
      }
      return true;
    },
  };
})();
