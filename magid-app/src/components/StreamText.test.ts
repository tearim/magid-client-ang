import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { streamPlaceholder, type MenuResponse, type NarrationResponse, type ParsedElement } from '@magiden/client-core';
import { MagidRoot } from './MagidRoot';
import { MenuScene } from './MenuScene';
import { magidTestInstance, withMagid, type Rendered } from '../test/magidTestInstance';

const ID = 'str-1';
const narration = (text: string): ParsedElement => ({ type: 'narration', data: { narration: text } as NarrationResponse });

describe('streamed texts', () => {
  let magid: ReturnType<typeof magidTestInstance>;
  let rendered: Rendered<object>;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    magid = magidTestInstance();
  });

  afterEach(() => {
    magid.dispose();
    magid.host.root.remove();
    vi.useRealTimers();
  });

  // rct renders the NarrationText on its own; here it is placed by MagidRoot (the text is the pane's).
  const renderNarration = (text: string) => {
    rendered = withMagid(magid, '<div magidRoot [elements]="ctx().elements"></div>', [MagidRoot], { elements: [narration(text)] });
  };
  const text = () => rendered.element.querySelector('.magid-default-narration')?.textContent ?? rendered.element.textContent;
  const delta = (no: number, value: string) => {
    magid.client.applyStreamMessage({ 'stream-id': ID, no, delta: value });
    rendered.tick();
  };
  const done = (value: string, status: string) => {
    magid.client.applyStreamMessage({ 'stream-id': ID, done: true, status, value });
    rendered.tick();
  };
  const streamSpan = () => rendered.element.querySelector('.magid-stream');

  it('shows nothing in place of a stream nothing has arrived of', () => {
    renderNarration(`He says: ${streamPlaceholder(ID)}`);
    expect(text()).toBe('He says: ');
  });

  it('shows a stream text in a narration', () => {
    renderNarration(`He says: ${streamPlaceholder(ID)}`);
    delta(1, 'Good evening');
    expect(text()).toBe('He says: Good evening');
  });

  it('keeps a stream text current', () => {
    renderNarration(`He says: ${streamPlaceholder(ID)}`);
    delta(1, 'Good ');
    delta(2, 'evening');
    expect(text()).toBe('He says: Good evening');
  });

  it('marks a stream nothing has arrived of as warming up', () => {
    renderNarration(streamPlaceholder(ID));
    expect(streamSpan()?.className).toBe('magid-stream magid-stream-warming-up');
  });

  it('shows a warm-up message as warming up', () => {
    renderNarration(streamPlaceholder(ID));
    magid.client.applyStreamMessage({ 'stream-id': ID, no: 0, snapshot: 'The wizard ponders…', 'warm-up': true });
    rendered.tick();
    expect([streamSpan()?.className, text()])
      .toEqual(['magid-stream magid-stream-warming-up', 'The wizard ponders…']);
  });

  it('marks a stream as receiving once its text arrives', () => {
    renderNarration(streamPlaceholder(ID));
    delta(1, 'Good ');
    expect(streamSpan()?.className).toBe('magid-stream magid-stream-receiving');
  });

  it('marks an ended stream as finished, with its status', () => {
    renderNarration(streamPlaceholder(ID));
    done('The butler says nothing.', 'failed');
    expect([streamSpan()?.className, text()])
      .toEqual(['magid-stream magid-stream-finished magid-stream-failed', 'The butler says nothing.']);
  });

  it('inserts a stream text as text, never as markup', () => {
    renderNarration(streamPlaceholder(ID));
    delta(1, '<b>bold</b>');
    expect([rendered.element.querySelector('b'), text()]).toEqual([null, '<b>bold</b>']);
  });

  it('shows a stream text in a menu description', () => {
    const menu = { 'menu-name': 'hall', 'menu-description': `A voice: ${streamPlaceholder(ID)}`, 'menu-options': [] } as MenuResponse;
    rendered = withMagid(magid, '<div magidMenuScene [data]="ctx().data"></div>', [MenuScene], { data: menu });
    delta(1, 'Welcome.');
    expect(rendered.element.querySelector('.magid-menu-description')?.textContent).toBe('A voice: Welcome.');
  });
});
