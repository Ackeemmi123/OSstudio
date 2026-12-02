/**
 * What the art-director review reads from a rendered page, run inside the page by
 * proof/art-review.render.ts. It is one function with no imports, sent as text, so no
 * bundler helper leaks into the page. It returns numbers and boxes; it judges nothing
 * (src/lib/design-review/judge.ts does). Boxes are in page coordinates, for crops.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function measurePage(opts) {
  document.documentElement.style.scrollBehavior = "auto";
  scrollTo(0, 0);
  const vw = innerWidth;
  const vh = innerHeight;
  const IGNORE = ".test-note, .skip, noscript, script, style, template, [hidden]";
  const px = (value) => parseFloat(value) || 0;
  const clean = (text) => (text ?? "").replace(/­/g, "").replace(/\s+/g, " ").trim();
  const textOf = (el) => clean(el.innerText ?? el.textContent);
  const wordCount = (text) => text.split(" ").filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
  const box = (el) => {
    const b = el.getBoundingClientRect();
    return { x: Math.round(b.left + scrollX), y: Math.round(b.top + scrollY), w: Math.round(b.width), h: Math.round(b.height) };
  };
  const shown = (el) => {
    const s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden" || s.visibility === "collapse") return false;
    const b = el.getBoundingClientRect();
    return b.width > 1 && b.height > 1;
  };
  const effectiveOpacity = (el) => {
    let o = 1;
    for (let at = el; at && at !== document.documentElement; at = at.parentElement) o *= Number(getComputedStyle(at).opacity);
    return o;
  };
  const name = (el) => {
    const cls = typeof el.className === "string" && el.className.trim() ? `.${el.className.trim().split(/\s+/)[0]}` : "";
    return `${el.tagName.toLowerCase()}${cls}`;
  };
  /** rgb(a) or color(srgb …) as 0–255 channels and alpha; null for anything else. */
  const rgba = (value) => {
    let m = /^rgba?\(([^)]+)\)$/.exec(value);
    if (m) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    }
    m = /^color\(srgb ([^)]+)\)$/.exec(value);
    if (m) {
      const p = m[1].split(/[\s/]+/).filter(Boolean).map(Number);
      return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p.length > 3 ? p[3] : 1 };
    }
    return null;
  };
  const hsl = ({ r, g, b }) => {
    const [R, G, B] = [r / 255, g / 255, b / 255];
    const max = Math.max(R, G, B);
    const min = Math.min(R, G, B);
    const l = (max + min) / 2;
    const d = max - min;
    if (d === 0) return { h: 0, s: 0, l, chroma: 0 };
    const s = d / (1 - Math.abs(2 * l - 1));
    let h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
    h = (h * 60 + 360) % 360;
    return { h, s, l, chroma: d };
  };
  const radiusOf = (s, w, h) => {
    const corner = (value) => {
      const first = value.split(" ")[0];
      return first.endsWith("%") ? (px(first) / 100) * Math.min(w, h) : px(first);
    };
    return [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].map(corner);
  };
  const rotated = (s) => {
    if (s.rotate && s.rotate !== "none" && px(s.rotate) !== 0) return true;
    const m = /^matrix\(([^)]+)\)$/.exec(s.transform);
    if (!m) return false;
    const [, b, c] = m[1].split(",").map(Number);
    return Math.abs(b) > 0.008 || Math.abs(c) > 0.008;
  };
  const linesOf = (el) => {
    const middles = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      for (const b of range.getClientRects()) {
        if (b.width < 1 || b.height < 1) continue;
        const middle = (b.top + b.bottom) / 2;
        if (!middles.some((line) => Math.abs(line - middle) < b.height / 2)) middles.push(middle);
      }
    }
    return middles.length;
  };

  const all = [...document.body.querySelectorAll("*")].filter((el) => !el.closest(IGNORE));
  const visibleEls = all.filter(shown);
  // Elements that draw words of their own.
  const textEls = visibleEls.filter((el) => [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim()) && effectiveOpacity(el) > 0.05 && el.getBoundingClientRect().width > 1);
  const main = document.querySelector("main") ?? document.body;
  const h1 = document.querySelector("h1");
  const hero = (h1 && (h1.closest("main > *") ?? h1.closest("section") ?? h1.parentElement)) ?? main.firstElementChild;
  const inFirstScreen = (el) => {
    const b = el.getBoundingClientRect();
    return b.top < vh && b.bottom > 0 && b.left < vw && b.right > 0;
  };
  const fixedOrSticky = (el) => {
    for (let at = el; at && at !== document.body; at = at.parentElement) {
      const position = getComputedStyle(at).position;
      if (position === "fixed" || position === "sticky") return true;
    }
    return false;
  };

  // Headline.
  const headlineText = h1 ? textOf(h1) : "";
  const headline = h1 ? { text: headlineText, words: wordCount(headlineText), characters: Array.from(headlineText).length, lines: linesOf(h1), box: box(h1) } : null;

  // Italic endings on h1–h3: the style of the last word drawn.
  const headings = [...document.querySelectorAll("h1, h2, h3")].filter((el) => shown(el) && !el.closest(IGNORE));
  const lastWordParent = (el) => {
    let last = null;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) if (walker.currentNode.textContent.trim()) last = walker.currentNode;
    return last?.parentElement ?? null;
  };
  const italicEndings = headings
    .filter((el) => {
      const parent = lastWordParent(el);
      if (!parent) return false;
      const s = getComputedStyle(parent);
      return /italic|oblique/.test(s.fontStyle) || /"(ital|slnt)" -?[1-9]/.test(s.fontVariationSettings);
    })
    .map((el) => ({ tag: el.tagName.toLowerCase(), text: textOf(el).slice(-50), box: box(el) }));

  // Buttons: a background, or a border with padding.
  const looksLikeButton = (el) => {
    const s = getComputedStyle(el);
    const bg = rgba(s.backgroundColor);
    const border = px(s.borderTopWidth) >= 1 && rgba(s.borderTopColor)?.a > 0.3 && px(s.paddingLeft) >= 8;
    return (bg && bg.a > 0.3) || border;
  };
  const filled = (el) => (rgba(getComputedStyle(el).backgroundColor)?.a ?? 0) > 0.5;
  const actions = visibleEls.filter((el) => el.matches("a[href], button, input[type=submit]"));
  const heroButtons = hero ? actions.filter((el) => hero.contains(el) && looksLikeButton(el)).map((el) => ({ text: textOf(el).slice(0, 40), filled: filled(el), box: box(el) })) : [];

  // The main action: a filled button on the first screen, or a phone link there.
  const firstAction = actions.find((el) => inFirstScreen(el) && textOf(el) && ((looksLikeButton(el) && filled(el)) || el.matches('a[href^="tel:"]')));
  const mainAction = firstAction ? { text: textOf(firstAction).slice(0, 40), box: box(firstAction) } : null;
  const reachableAt = (share) => {
    scrollTo(0, Math.round((document.documentElement.scrollHeight - vh) * share));
    const found = actions.find((el) => fixedOrSticky(el) && inFirstScreen(el) && shown(el) && (looksLikeButton(el) || el.matches('a[href^="tel:"]')));
    return found ? textOf(found).slice(0, 40) : null;
  };
  const reachable = { half: reachableAt(0.5), end: reachableAt(0.9) };
  scrollTo(0, 0);

  // Photos.
  const photoKey = (img) => {
    try {
      const url = new URL(img.currentSrc || img.src, location.href);
      return url.host + url.pathname;
    } catch {
      return img.getAttribute("src") ?? "";
    }
  };
  const imgs = [...document.images].filter((img) => !img.closest(IGNORE));
  const photos = imgs
    .filter((img) => !img.closest("header, footer") && (Number(img.getAttribute("width")) || img.naturalWidth || 0) >= 200)
    .map((img) => {
      const b = img.getBoundingClientRect();
      const container = img.closest("figure, li, article");
      const caption = container ? clean((container.querySelector("figcaption") ?? container).textContent) : "";
      const frames = [img];
      for (let at = img.parentElement; at && frames.length < 4; at = at.parentElement) {
        const a = at.getBoundingClientRect();
        if (a.width * a.height > b.width * b.height * 1.4 + 1) break;
        frames.push(at);
      }
      let shape = null;
      for (const frame of frames) {
        const s = getComputedStyle(frame);
        const f = frame.getBoundingClientRect();
        if (Math.max(...radiusOf(s, f.width, f.height)) > 2) shape = `rounded corners on ${name(frame)}`;
        else if (s.clipPath !== "none") shape = `clip-path ${s.clipPath.slice(0, 40)} on ${name(frame)}`;
        else if ((s.maskImage ?? s.webkitMaskImage ?? "none") !== "none") shape = `a mask on ${name(frame)}`;
        else if (rotated(s)) shape = `rotation on ${name(frame)}`;
        if (shape) break;
      }
      const viewShare = (() => {
        if (!shown(img)) return 0;
        const w = Math.max(0, Math.min(b.right, vw) - Math.max(b.left, 0));
        const h = Math.max(0, Math.min(b.bottom, vh) - Math.max(b.top, 0));
        return (w * h) / (vw * vh);
      })();
      return {
        key: photoKey(img),
        host: (() => { try { return new URL(img.currentSrc || img.src, location.href).host; } catch { return ""; } })(),
        alt: img.getAttribute("alt"),
        hiddenFromReaders: img.getAttribute("aria-hidden") === "true" || img.getAttribute("role") === "presentation",
        inHero: Boolean(hero?.contains(img)),
        caption: caption.slice(0, 80),
        shape,
        visible: shown(img),
        firstScreenShare: Number(viewShare.toFixed(3)),
        box: box(img),
      };
    });
  const altMissing = imgs.filter((img) => !(img.getAttribute("alt") ?? "").trim() && img.getAttribute("aria-hidden") !== "true" && img.getAttribute("role") !== "presentation").map((img) => ({ src: img.getAttribute("src")?.slice(0, 80) ?? "", box: box(img) }));

  // Type.
  const families = [...new Set(textEls.map((el) => getComputedStyle(el).fontFamily.split(",")[0].replace(/["']/g, "").trim().toLowerCase()))];
  const smallText = textEls
    .filter((el) => px(getComputedStyle(el).fontSize) < 14)
    .map((el) => ({ text: textOf(el).slice(0, 40), size: px(getComputedStyle(el).fontSize), box: box(el) }));
  // Body text: paragraphs of 80+ characters, not display text (pull quotes over 22 px are display).
  const paragraphs = [...main.querySelectorAll("p, li, dd, blockquote")].filter((el) => shown(el) && !el.closest(`header, footer, nav, form, small, ${IGNORE}`) && !el.querySelector("p, li, dd") && textOf(el).length >= 80 && px(getComputedStyle(el).fontSize) <= 22);
  const bodyText = paragraphs.map((el) => {
    const text = textOf(el);
    const lines = linesOf(el);
    return { text: text.slice(0, 40), size: px(getComputedStyle(el).fontSize), lines, perLine: lines >= 3 ? Math.round(Array.from(text).length / (lines - 0.5)) : null, box: box(el) };
  });
  const headingWeights = headings.filter((el) => wordCount(textOf(el)) > 4).map((el) => ({ tag: el.tagName.toLowerCase(), text: textOf(el).slice(0, 50), weight: Number(getComputedStyle(el).fontWeight), box: box(el) }));
  const thinGiant = textEls.filter((el) => px(getComputedStyle(el).fontSize) >= 40 && Number(getComputedStyle(el).fontWeight) < 400).map((el) => ({ text: textOf(el).slice(0, 40), size: px(getComputedStyle(el).fontSize), weight: Number(getComputedStyle(el).fontWeight), box: box(el) }));

  // Colour: saturated colours by hue, weighted by how much of the page they paint.
  const paints = [];
  const addPaint = (value, weight, where) => {
    const c = rgba(value);
    if (!c || c.a < 0.5 || weight <= 0) return;
    const { h, s, l, chroma } = hsl(c);
    if (s < 0.3 || l < 0.12 || l > 0.88 || chroma < 0.16) return;
    paints.push({ h, weight, where, rgb: `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})` });
  };
  for (const el of visibleEls) {
    if (el.closest("img, picture, video")) continue;
    const s = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    addPaint(s.backgroundColor, Math.min(b.width * b.height, vw * vh) / 100, name(el));
    if (textEls.includes(el)) addPaint(s.color, Array.from(textOf(el)).length * 2, name(el));
    if (px(s.borderTopWidth) >= 1) addPaint(s.borderTopColor, (b.width + b.height) * px(s.borderTopWidth) / 50, name(el));
    if (el instanceof SVGElement && !(el instanceof SVGSVGElement)) {
      addPaint(s.fill, (b.width * b.height) / 100, name(el));
      addPaint(s.stroke, (b.width + b.height) / 10, name(el));
    }
  }
  const groups = [];
  for (const paint of [...paints].sort((a, b) => b.weight - a.weight)) {
    const group = groups.find((g) => Math.min(Math.abs(g.h - paint.h), 360 - Math.abs(g.h - paint.h)) <= 25);
    if (group) {
      group.weight += paint.weight;
      if (!group.where.includes(paint.where) && group.where.length < 4) group.where.push(paint.where);
    } else groups.push({ h: Math.round(paint.h), weight: paint.weight, rgb: paint.rgb, where: [paint.where] });
  }
  const totalPaint = groups.reduce((sum, g) => sum + g.weight, 0) || 1;
  const hueGroups = groups.map((g) => ({ ...g, share: Number((g.weight / totalPaint).toFixed(3)) })).filter((g) => g.share >= 0.05);
  const actionEl = firstAction && looksLikeButton(firstAction) ? firstAction : actions.find((el) => looksLikeButton(el) && filled(el));
  const actionColour = actionEl ? (() => {
    const c = rgba(getComputedStyle(actionEl).backgroundColor);
    if (!c) return null;
    const { h, s, l, chroma } = hsl(c);
    return { rgb: getComputedStyle(actionEl).backgroundColor, h: Math.round(h), saturated: s >= 0.3 && l >= 0.12 && l <= 0.88 && chroma >= 0.16 };
  })() : null;

  // Shapes that carry no content.
  const shapes = [];
  const hasContent = (el) => Boolean(textOf(el)) || Boolean(el.querySelector("img, video, picture, svg[role=img], canvas, input, textarea, select"));
  const shapeReason = (s, w, h) => {
    const radii = radiusOf(s, w, h);
    const round = Math.max(...radii) >= 0.4 * Math.min(w, h) && Math.min(w, h) >= 12;
    const painted = (rgba(s.backgroundColor)?.a ?? 0) > 0.1 || s.backgroundImage !== "none";
    const ringed = px(s.borderTopWidth) >= 1 && (rgba(s.borderTopColor)?.a ?? 0) > 0.1;
    if (s.clipPath !== "none" && (painted || ringed)) return "a clipped shape";
    if (round && ringed && !painted) return "a ring";
    if (round && painted) return radii[0] > radii[2] + 4 ? "an arch" : "a round shape";
    if (rotated(s) && (painted || ringed)) return "a tilted shape";
    return null;
  };
  for (const el of visibleEls) {
    if (shapes.length >= 12) break;
    if (el.closest("a, button, summary, label, input, select, textarea, img, picture, video")) continue;
    const b = el.getBoundingClientRect();
    if (b.width * b.height >= 400 && !hasContent(el)) {
      const why = shapeReason(getComputedStyle(el), b.width, b.height);
      if (why) shapes.push({ what: `${why} (${name(el)})`, box: box(el) });
    }
    for (const pseudo of ["::before", "::after"]) {
      const s = getComputedStyle(el, pseudo);
      if (s.content === "none" || s.content === "normal" || s.display === "none") continue;
      const w = px(s.width);
      const h = px(s.height);
      if (w * h < 400 || /[\p{L}\p{N}]/u.test(s.content.replace(/^"|"$/g, ""))) continue;
      const why = shapeReason(s, w, h);
      if (why) shapes.push({ what: `${why} (${name(el)}${pseudo})`, box: box(el) });
    }
    if (hasContent(el) && rotated(getComputedStyle(el)) && b.width * b.height >= 2000) shapes.push({ what: `a tilted card (${name(el)})`, box: box(el) });
  }
  for (const el of textEls) {
    const s = getComputedStyle(el);
    const text = textOf(el);
    if (px(s.fontSize) >= 96 && /^\W*\d{1,4}\W*$/.test(text)) shapes.push({ what: `a giant number "${text}" (${name(el)})`, box: box(el) });
    const b = el.getBoundingClientRect();
    if (!el.closest("a, button, summary, label") && b.height <= 48 && text.length <= 30 && Math.min(...radiusOf(s, b.width, b.height)) >= b.height / 2 - 1 && (rgba(s.backgroundColor)?.a ?? 0) + (px(s.borderTopWidth) ? 1 : 0) > 0.1) shapes.push({ what: `a pill "${text}" (${name(el)})`, box: box(el) });
  }
  for (const svg of document.querySelectorAll('svg[aria-hidden="true"]')) {
    if (!shown(svg) || svg.closest(`a, button, summary, ${IGNORE}`)) continue;
    const b = svg.getBoundingClientRect();
    if (b.width >= 64 && b.height >= 64) shapes.push({ what: `a decorative drawing ${Math.round(b.width)}×${Math.round(b.height)} (${name(svg.parentElement ?? svg)})`, box: box(svg) });
  }

  // Trust: fact-like statements in the first two screens; walk-in details on the first; the footer.
  const FACT = /\b(?:1[89]\d{2}|20\d{2})\b|\d+(?:[.,]\d+)?\s?(?:%|€|m²|km|years?|vuo\w*|år|asiakas\w*|kunder|clients?|customers?|projekt\w*|projects?)|authori[sz]ed|certified|licensed|registered|member|jäsen|medlem|auktoris\w*|sertifioi\w*|legitimer\w*|laillistet\w*|KLT|HTM|award|palkit\w*/i;
  const facts = [];
  for (const el of textEls) {
    const b = box(el);
    if (b.y > 2 * vh || el.closest("nav, footer")) continue;
    const text = textOf(el);
    if (FACT.test(text) && !facts.some((f) => f.text === text.slice(0, 80))) facts.push({ text: text.slice(0, 80), box: b });
  }
  const PHONE = /(?:\+358|\b0)\s?\d{1,3}(?:[\s-]?\d{2,4}){2,3}/;
  const ADDRESS = /\b\d{5}\b|\p{L}+(?:katu|tie|kuja|polku|gatan|vägen|väg|gränd|street|road|avenue|bulevardi|esplanadi)\s+\d+/iu;
  const HOURS = /\b\d{1,2}(?:[.:]\d{2})?\s?[–-]\s?\d{1,2}(?:[.:]\d{2})?\b|\bklo\s?\d|\bkl\.?\s?\d|\b(?:open|avoinna|auki|öppet)\b/i;
  const firstScreenEls = textEls.filter((el) => inFirstScreen(el));
  const firstScreenText = firstScreenEls.map(textOf).join(" | ");
  const walkIn = {
    phone: actions.some((el) => el.matches('a[href^="tel:"]') && inFirstScreen(el)) || PHONE.test(firstScreenText),
    address: ADDRESS.test(firstScreenText),
    hours: HOURS.test(firstScreenText),
  };
  const footer = [...document.querySelectorAll("footer")].pop() ?? null;
  const footerText = footer ? `${textOf(footer)} ${[...footer.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")).join(" ")}` : "";
  const footerDetails = {
    found: Boolean(footer),
    phone: /tel:/.test(footerText) || PHONE.test(footerText),
    email: /mailto:|\S+@\S+\.\w{2,}/.test(footerText),
    address: /\b\d{5}\b/.test(footerText),
    businessId: /\b\d{7}-\d\b/.test(footerText),
    membership: /member|jäsen|medlem|förbund|liitto|association|KLT|auktoris|rekisteröi/i.test(footerText),
    box: footer ? box(footer) : null,
  };

  // Popups, loaders, autoplay.
  const popups = [];
  for (const media of document.querySelectorAll("video[autoplay], audio[autoplay]")) popups.push({ what: `autoplay ${media.tagName.toLowerCase()}`, box: box(media) });
  for (const dialog of document.querySelectorAll("dialog[open], [role=dialog], [aria-modal=true]")) if (shown(dialog)) popups.push({ what: `an open dialog (${name(dialog)})`, box: box(dialog) });
  for (const el of visibleEls) {
    const id = `${el.id} ${typeof el.className === "string" ? el.className : ""}`;
    if (/(?:^|[\s_-])(?:loader|loading|spinner|preloader|modal|popup|cookie|overlay)(?:$|[\s_-])/i.test(id)) popups.push({ what: `${name(el)}`, box: box(el) });
    const s = getComputedStyle(el);
    const b = el.getBoundingClientRect();
    if (s.position === "fixed" && (b.width * b.height) / (vw * vh) > 0.25) popups.push({ what: `a fixed layer over ${Math.round(((b.width * b.height) / (vw * vh)) * 100)}% of the first screen (${name(el)})`, box: box(el) });
  }

  // Motion: every duration the page declares, and motion tied to scrolling.
  const seconds = (list) => list.split(",").map((value) => (value.trim().endsWith("ms") ? px(value) / 1000 : px(value)));
  const longMotion = new Map();
  let scrollLinked = 0;
  for (const el of all) {
    for (const pseudo of [null, "::before", "::after"]) {
      const s = getComputedStyle(el, pseudo);
      if (pseudo && (s.content === "none" || s.content === "normal")) continue;
      const transitions = seconds(s.transitionDuration);
      const properties = s.transitionProperty.split(",").map((p) => p.trim());
      transitions.forEach((duration, i) => {
        if (duration > 0.3 && properties[i % properties.length] !== "none") {
          const key = `transition of ${properties[i % properties.length]} ${duration}s`;
          longMotion.set(key, { what: key, on: `${name(el)}${pseudo ?? ""}`, seconds: duration, box: box(el) });
        }
      });
      const timelines = (s.animationTimeline ?? "auto").split(",").map((t) => t.trim());
      if (s.animationName !== "none") {
        seconds(s.animationDuration).forEach((duration, i) => {
          const timeline = timelines[i % timelines.length];
          if (timeline !== "auto") scrollLinked += 1;
          else if (duration > 0.3) {
            const key = `animation ${s.animationName.split(",")[i] ?? s.animationName} ${duration}s`;
            longMotion.set(key, { what: key, on: `${name(el)}${pseudo ?? ""}`, seconds: duration, box: box(el) });
          }
        });
      }
    }
  }
  const faded = textEls.filter((el) => main.contains(el) && effectiveOpacity(el) < 0.9).map((el) => ({ text: textOf(el).slice(0, 40), opacity: Number(effectiveOpacity(el).toFixed(2)), box: box(el) }));

  // Text drawn over photos (the model decides whether it covers a face or the subject).
  const photoBoxes = imgs.filter((img) => shown(img) && photos.some((p) => p.key === photoKey(img))).map((img) => img.getBoundingClientRect());
  const overlaps = [];
  for (const el of textEls) {
    if (overlaps.length >= 6) break;
    const t = el.getBoundingClientRect();
    for (const p of photoBoxes) {
      const w = Math.max(0, Math.min(t.right, p.right) - Math.max(t.left, p.left));
      const h = Math.max(0, Math.min(t.bottom, p.bottom) - Math.max(t.top, p.top));
      if (w * h > 0.3 * t.width * t.height) {
        if (textOf(el)) overlaps.push({ text: textOf(el).slice(0, 40), box: box(el) });
        break;
      }
    }
  }

  const clipped = [...document.querySelectorAll("h1,h2,h3,p,a,button,li,label,summary")]
    .filter((el) => shown(el) && !el.closest(IGNORE) && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && getComputedStyle(el).display !== "inline" && getComputedStyle(el).overflowX !== "visible")
    .slice(0, 5)
    .map((el) => ({ text: textOf(el).slice(0, 40), box: box(el) }));

  return {
    width: vw,
    height: vh,
    pageHeight: document.documentElement.scrollHeight,
    direction: opts.direction,
    headline,
    italicEndings,
    heroButtons,
    mainAction,
    reachable,
    photos,
    altMissing,
    families,
    smallText: smallText.slice(0, 8),
    smallTextCount: smallText.length,
    bodyText,
    headingWeights,
    thinGiant,
    hueGroups,
    actionColour,
    shapes,
    facts: facts.slice(0, 8),
    walkIn,
    footer: footerDetails,
    popups: popups.slice(0, 6),
    longMotion: [...longMotion.values()].sort((a, b) => b.seconds - a.seconds),
    scrollLinked,
    animationsRunning: document.getAnimations().length,
    faded: faded.slice(0, 6),
    overlaps,
    overflow: document.documentElement.scrollWidth - vw,
    offscreen: [...new Set(visibleEls.filter((el) => el.getBoundingClientRect().right > vw + 1 && !el.closest(".menu-narrow, details:not([open])")).map(name))].slice(0, 3),
    clipped,
    textLength: document.body.innerText.replace(/\s+/g, " ").trim().length,
    sections: [...main.children].map((el) => name(el)),
  };
}
