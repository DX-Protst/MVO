import type { Locale } from "../types";
import { translateUiText } from "./i18n";

let textSources = new WeakMap<Text, string>();
let attributeSources = new WeakMap<Element, Map<string, string>>();
const TRANSLATED_ATTRIBUTES = ["aria-label", "title", "placeholder", "alt", "aria-description", "aria-valuetext"];
const translatedSelector = TRANSLATED_ATTRIBUTES.map(name => "[" + name + "]").join(",");
const SKIP_TEXT_SELECTOR =
    "script, style, noscript, textarea, code, [data-no-translate], .tag-pill-name, .tag-row-name, .tag-picker-option-name, .mini-tag span, .asset-card-name, .asset-list-title, .inspector-title h3, .overview-path, .overview-intro h3, .detail-path-row code, .timeline-clip-name, .timeline-photo-preview-meta strong, .timeline-remote-preview-name, .timeline-remote-preview-description p, .topbar-project-copy h1, .topbar-project-copy p, .recent-card h3, .recent-card p, .ai-result-title strong, .ai-tag-choice > span, .ai-error-panel li > span:first-child";

let currentLocale: Locale = "zh-CN";
let observer: MutationObserver | null = null;
let switchingLocale = false;

function processText(node: Text) {
  if (node.parentElement?.closest(SKIP_TEXT_SELECTOR)) return;
  const current = node.nodeValue ?? "";
  let source = textSources.get(node);
  if (source === undefined) {
    source = current;
    textSources.set(node, source);
  } else if (!switchingLocale && current !== translateUiText(source, currentLocale)) {
    // React replaced the rendered value. The new string is the fresh source,
    // even when it is only a number or symbol (for example a changing count).
    source = current;
    textSources.set(node, source);
  }
  const next = translateUiText(source, currentLocale);
  if (next !== current) node.nodeValue = next;
}

function processAttribute(element: Element, name: string, value: string) {
  // Editable content is user data. Accessible labels, placeholders and
  // tooltips still belong to the interface.
  if (element.closest("[data-no-translate], code") && name !== "placeholder") return;
  let map = attributeSources.get(element);
  if (!map) {
    map = new Map();
    attributeSources.set(element, map);
  }
  let source = map.get(name);
  if (source === undefined) {
    source = value;
    map.set(name, source);
  } else if (!switchingLocale && value !== translateUiText(source, currentLocale)) {
    source = value;
    map.set(name, source);
  }
  const next = translateUiText(source, currentLocale);
  if (next !== value) element.setAttribute(name, next);
}

function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    processText(root as Text);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
  const scope = root as ParentNode;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    processText(node as Text);
    node = walker.nextNode();
  }
  const elements = root.nodeType === Node.ELEMENT_NODE
    ? [root as Element, ...(root as Element).querySelectorAll(translatedSelector)]
    : [...scope.querySelectorAll(translatedSelector)];
  for (const element of elements) {
    for (const name of TRANSLATED_ATTRIBUTES) {
      const value = element.getAttribute(name);
      if (value) processAttribute(element, name, value);
    }
  }
}

/**
 * Lightweight presentation-layer localization. Source strings stay in Chinese
 * in the components, while a DOM pass mirrors static interface copy into the
 * chosen locale and restores it when the language switches back.
 */
export function startDomTranslation(locale: Locale): () => void {
  switchingLocale = currentLocale !== locale;
  currentLocale = locale;
  if (observer) observer.disconnect();
  // Chinese is the source of the UI. Restore translated nodes once, then
  // let React own future updates without scanning every new card and SVG.
  if (switchingLocale || locale !== "zh-CN") walk(document.body);
  switchingLocale = false;
  if (locale === "zh-CN") {
    textSources = new WeakMap();
    attributeSources = new WeakMap();
    observer = null;
    return () => {};
  }
  observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "childList") {
        for (const added of record.addedNodes) walk(added);
      } else if (record.type === "characterData") {
        processText(record.target as Text);
      } else if (record.type === "attributes" && record.attributeName) {
        const value = (record.target as Element).getAttribute(record.attributeName);
        if (value) processAttribute(record.target as Element, record.attributeName, value);
      }
    }
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: TRANSLATED_ATTRIBUTES,
  });
  return () => {
    observer?.disconnect();
    observer = null;
  };
}
