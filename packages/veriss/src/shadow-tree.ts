import type { HtmlNode } from './layout/types.ts';
// Declarative shadow DOM (#48) on a parse5 tree: each <template shadowrootmode="open|closed"> that the parser attaches
// (HTML §13.2.6.4.7, "in head" for a template start tag: the first one in an element that can host a shadow root) is
// that element's shadow root. The tree is rewritten in place to the flat tree the browser renders (CSS Scoping 1 §2.2):
// the host's children are its shadow root's, and each <slot> holds the host's children assigned to it (DOM §4.2.2.3:
// the first slot in tree order with the same name; text goes to the unnamed one), or keeps its own content when none
// is. Each element gets the tree scope it belongs to ($scope: 0 the document, n the nth shadow root), a host its
// shadow root's ($shadowScope), a slotted element its index among the host's element children ($slotIndex) and a host
// the count of them ($lightElements), so selectors can be matched in the DOM's own tree. A <style> in a shadow tree is
// returned as that tree's stylesheet.

// The elements that can host a shadow root (DOM §4.2.14, attachShadow), and autonomous custom elements.
const hosts = new Set(['article', 'aside', 'blockquote', 'body', 'div', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'main', 'nav', 'p', 'section', 'span']);
const html = 'http://www.w3.org/1999/xhtml';
const attribute = (node: HtmlNode, name: string) => node.attrs?.find((a: { name: string; value: string }) => a.name === name)?.value;
const canHost = (node: HtmlNode) => node.namespaceURI === html && (hosts.has(node.tagName!) || /^[a-z][a-z0-9._]*-[a-z0-9._-]*$/.test(node.tagName!));
const modeOf = (node: HtmlNode) => node.tagName === 'template' && node.namespaceURI === html ? String(attribute(node, 'shadowrootmode') ?? '').trim().toLowerCase() : '';
const unknown = (node: HtmlNode, message: string) => (node.adapterUnknowns ??= []).push({ code: 'U_LAYOUT_HTML', message });

/** Rewrites the tree under root to the flat tree; returns the shadow trees' stylesheets ({ css, treeScope, file }). */
export function flattenShadowRoots(root: HtmlNode): { sheets: { css: string; treeScope: number; file: string; }[]; scopes: number; } {
  const sheets: { css: string; treeScope: number; file: string }[] = [];
  let scopes = 0, count = 0;
  // (Within the bounds of the box tree — 64 levels, 2048 elements — past which the conversion refuses the input.)
  const visit = (node: HtmlNode, scope: number, depth = 0) => {
    if (!node.tagName || depth > 64 || ++count > 4096) return;
    node.$scope = scope;
    if (scope && node.tagName === 'style' && node.namespaceURI === html) {
      sheets.push({ css: node.childNodes!.filter((n: HtmlNode) => n.nodeName === '#text').map((n: HtmlNode) => n.value).join(''), treeScope: scope, file: `<shadow:${scope}>` });
      return;
    }
    if (scope && node.tagName === 'link' && /(?:^|\s)stylesheet(?:\s|$)/i.test(attribute(node, 'rel') ?? '')) unknown(node, 'A stylesheet linked from a shadow tree is not modeled');
    const template = canHost(node) ? node.childNodes!.find((c: HtmlNode) => ['open', 'closed'].includes(modeOf(c))) : undefined;
    if (template) {
      const shadow = ++scopes;
      node.$shadowScope = shadow;
      if (template.attrs!.some((a: { name: string; value: string }) => a.name === 'shadowrootdelegatesfocus')) unknown(node, 'shadowrootdelegatesfocus: where focus goes in the shadow root is not modeled');
      const light = node.childNodes!.filter((c: HtmlNode) => c !== template);
      const content = template.content?.childNodes ?? [];
      // The slots of the shadow tree, in tree order (not inside a nested template's content, which is not in the tree).
      const slots = [];
      (function collect(nodes, d) { if (d > 64) return; for (const n of nodes) if (n.tagName) { if (n.tagName === 'slot' && n.namespaceURI === html) slots.push(n); collect(n.childNodes ?? [], d + 1); } })(content, 0);
      const assigned: Map<HtmlNode, HtmlNode[]> = new Map(slots.map(s => [s, []]));
      let index = 0;
      for (const child of light) {
        if (child.tagName) { child.$slotIndex = index++; child.$lightScope = scope; }
        else if (child.nodeName !== '#text') continue;
        const name = child.tagName ? (attribute(child, 'slot') ?? '') : '';
        const slot = slots.find(s => (attribute(s, 'name') ?? '') === name);
        if (slot) assigned.get(slot)!.push(child);
      }
      node.$lightElements = index;
      // (Whitespace text is assigned too: a slot that gets only that does not show its own content.)
      for (const [slot, nodes] of assigned) if (nodes.length) { slot.childNodes = nodes; slot.$assigned = true; }
      node.childNodes = content;
      for (const child of node.childNodes) visit(child, shadow, depth + 1);
      return;
    }
    for (const child of node.childNodes ?? []) visit(child, node.$assigned ? child.$lightScope : scope, depth + 1);
  };
  visit(root, 0);
  return { sheets, scopes };
}
