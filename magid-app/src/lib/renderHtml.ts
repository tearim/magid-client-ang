import { RendererStyleFlags2, type Renderer2 } from '@angular/core';
import { parseMagidCss, VOID_TAGS, type HtmlNode } from '@magiden/client-core';

// What a text is drawn as: rct's renderHtml.tsx builds React elements, this builds a small tree of the same shape, and
// `patchChildren` makes an element's children match it, through Angular's Renderer2 (never innerHTML).
// A string is a text node; a VHost is a node built elsewhere (an Angular component's host: a detached element, a
// stream), which is kept and moved, never rebuilt, so a field inside it keeps its focus and its text.
export type VNode = string | VElement | VHost;

export interface VElement {
  tag: string;
  attributes?: Record<string, string>;
  style?: Record<string, string>;
  children?: VNode[];
}

export interface VHost {
  host: Node;
}

export function isVHost(node: VNode): node is VHost {
  return typeof node === 'object' && 'host' in node;
}

// Turns the core's sanitized HTML tree (see the core's html.ts) into VNodes.
// `renderText` renders each text node; `isLast` marks the last one, where a typewriter's reveal edge is.
// `renderAnchor` renders what belongs at an anchor (a detached element); without it, anchors render nothing.
// `renderStream` renders a streamed text (components/StreamText); without it, streams render nothing.
export function renderHtml(
  nodes: HtmlNode[],
  renderText: (text: string, isLast: boolean) => VNode[],
  renderAnchor?: (anchor: string) => VNode | null | undefined,
  renderStream?: (id: string) => VNode | null | undefined,
): VNode[] {
  let textNodesLeft = countTextNodes(nodes);
  const render = (list: HtmlNode[]): VNode[] =>
    list.flatMap((node): VNode[] => {
      if (node.type === 'text') {
        textNodesLeft--;
        return renderText(node.text, textNodesLeft === 0);
      }
      if (node.type === 'anchor') return orNothing(renderAnchor?.(node.anchor));
      if (node.type === 'stream') return orNothing(renderStream?.(node.id));
      const attributes: Record<string, string> = {};
      let style: Record<string, string> | undefined;
      for (const [name, value] of Object.entries(node.attributes)) {
        if (name === 'style') style = parseMagidCss(value);
        else attributes[name] = value;
      }
      return [{ tag: node.tag, attributes, style, children: VOID_TAGS.includes(node.tag) ? [] : render(node.children) }];
    });
  return render(nodes);
}

function orNothing(node: VNode | null | undefined): VNode[] {
  return node === null || node === undefined ? [] : [node];
}

function countTextNodes(nodes: HtmlNode[]): number {
  let n = 0;
  for (const node of nodes) n += node.type === 'text' ? 1 : node.type === 'element' ? countTextNodes(node.children) : 0;
  return n;
}

// The attributes and style each built element was given, so that a patch changes only what differs.
interface Built {
  attributes: Record<string, string>;
  style: Record<string, string>;
}

const built = new WeakMap<Node, Built>();

// Makes `parent`'s children (from `start` on: what comes before is someone else's) match `vnodes`, position by
// position, as React reconciles keyed-by-index children: a text node or an element of the same tag is updated in
// place, anything else is built anew; hosts are moved where they belong. Nodes left over are removed.
export function patchChildren(renderer: Renderer2, parent: Node, vnodes: VNode[], start = 0): void {
  let index = start;
  for (const vnode of vnodes) {
    // as React does, an empty string makes no node
    if (vnode === '') continue;
    const existing: Node | null = parent.childNodes[index] ?? null;
    if (isVHost(vnode)) {
      if (existing !== vnode.host) renderer.insertBefore(parent, vnode.host, existing);
    } else if (typeof vnode === 'string') {
      if (existing && existing.nodeType === 3 && !built.has(existing)) {
        if (existing.nodeValue !== vnode) renderer.setValue(existing, vnode);
      } else {
        place(renderer, parent, renderer.createText(vnode), existing);
      }
    } else if (existing && built.has(existing) && (existing as Element).localName === vnode.tag) {
      update(renderer, existing as Element, vnode);
    } else {
      const element = renderer.createElement(vnode.tag) as Element;
      built.set(element, { attributes: {}, style: {} });
      update(renderer, element, vnode);
      place(renderer, parent, element, existing);
    }
    index++;
  }
  while (parent.childNodes.length > index) renderer.removeChild(parent, parent.childNodes[index]);
}

// A node that is no host is replaced; a host is kept (it may belong further on) and the new node goes before it.
function place(renderer: Renderer2, parent: Node, node: Node, existing: Node | null): void {
  if (existing && (built.has(existing) || existing.nodeType === 3)) {
    renderer.insertBefore(parent, node, existing);
    renderer.removeChild(parent, existing);
  } else {
    renderer.insertBefore(parent, node, existing);
  }
}

function update(renderer: Renderer2, element: Element, vnode: VElement): void {
  const was = built.get(element)!;
  const attributes = vnode.attributes ?? {};
  for (const name of Object.keys(was.attributes)) {
    if (!(name in attributes)) renderer.removeAttribute(element, name);
  }
  for (const [name, value] of Object.entries(attributes)) {
    if (was.attributes[name] !== value) renderer.setAttribute(element, name, value);
  }
  const style = vnode.style ?? {};
  for (const name of Object.keys(was.style)) {
    if (!(name in style)) renderer.removeStyle(element, name, flagsOf(name));
  }
  for (const [name, value] of Object.entries(style)) {
    if (was.style[name] !== value) renderer.setStyle(element, name, value, flagsOf(name));
  }
  built.set(element, { attributes: { ...attributes }, style: { ...style } });
  patchChildren(renderer, element, vnode.children ?? []);
}

function flagsOf(name: string): RendererStyleFlags2 | undefined {
  return name.startsWith('--') ? RendererStyleFlags2.DashCase : undefined;
}
