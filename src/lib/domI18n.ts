import type { Locale } from "../types";
import { hasHan, translateUiText } from "./i18n";

const textSources = new WeakMap<Text, string>();
const attributeSources = new WeakMap<Element, Map<string, string>>();
const TRANSLATED_ATTRIBUTES = ["aria-label", "title", "placeholder", "alt"];
const SKIP_TEXT_SELECTOR =
    "script, style, noscript, textarea, code, [data-no-translate], .tag-pill-name, .tag-row-name, .tag-group-heading h3, .tag-picker-option-name, .tag-picker-group-name, .mini-tag span, .asset-card-name, .asset-list-title, .filter-chip-text, .inspector-title h3, .inspector-title p, .overview-path, .overview-intro h3, .detail-path-row code, .timeline-clip-name, .timeline-photo-preview-meta strong, .timeline-remote-preview-name, .timeline-remote-preview-description p, .topbar-project-copy h1, .topbar-project-copy p, .recent-card h3, .recent-card p, .ai-result-title strong, .ai-suggestion-group-name span, .ai-tag-choice > span, .ai-error-panel li > span:first-child";

let currentLocale: Locale = "zh-CN";
let observer: MutationObserver | null = null;
let switchingLocale = false;

function translateExactOnly(value: string): string {
  if (currentLocale === "zh-CN" || !hasHan(value)) return value;
  const trimmed = value.trim();
  const translated = translateUiText(trimmed, currentLocale);
  if (translated === trimmed && hasHan(value)) return value;
  return value.replace(trimmed, translated);
}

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
  // `<textarea>` contents are user data and must never be translated, but its
  // placeholder is interface copy. Allow just that one attribute through.
  const isTextareaPlaceholder = name === "placeholder" && element.tagName === "TEXTAREA";
  if (element.closest(SKIP_TEXT_SELECTOR) && !isTextareaPlaceholder) return;
  let map = attributeSources.get(element);
  if (!map) {
    map = new Map();
    attributeSources.set(element, map);
  }
  let source = map.get(name);
  if (source === undefined) {
    source = value;
    map.set(name, source);
  } else if (!switchingLocale && value !== translateExactOnly(source)) {
    source = value;
    map.set(name, source);
  }
  const next = translateExactOnly(source);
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
    ? [root as Element, ...(root as Element).querySelectorAll("*")]
    : [...scope.querySelectorAll("*")];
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
  walk(document.body);
  switchingLocale = false;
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
