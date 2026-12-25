// The story on screen as plain data, for comparing two clients (rct and this one): tags, classes, attributes and text
// of everything under `main`, in order. Left out, because they are each client's own and not the story's: comments,
// Angular's selector attributes (magid…="") and ng-version, React/Vite CSS-module classes (_name_hash), generated ids
// and the attributes that name them (`for`, `aria-controls`), CR/LF in attribute values (the sources' line ends), whitespace at
// the edges of an element's text (a template's layout; the screenshots show what it changes), the session's file-request-token, the order of style declarations, whitespace-only text, and the split of a text into adjacent text nodes.
export async function snapshot(page, selector = 'main') {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel) ?? document.querySelector('.magid-app-root')?.shadowRoot?.querySelector(sel);
    if (!root) return null;
    const isModuleClass = (c) => /^_[A-Za-z]+_[a-z0-9]{5}_\d+$/.test(c);
    const walk = (node) => {
      const out = [];
      let text = '';
      const flush = () => { if (text.trim()) out.push(text.replace(/\s+/g, ' ')); text = ''; };
      for (const child of node.childNodes) {
        if (child.nodeType === 3) { text += child.nodeValue; continue; }
        if (child.nodeType !== 1) continue;
        flush();
        const attrs = {};
        for (const a of child.attributes) {
          if (a.name === 'ng-version' || (a.name.startsWith('magid') && a.value === '')) continue;
          if (a.name === 'id' || a.name === 'for' || a.name === 'aria-controls') continue;
          if (a.name === 'class') {
            const classes = a.value.split(/\s+/).filter((c) => c && !isModuleClass(c));
            if (classes.length) attrs.class = classes.join(' ');
            continue;
          }
          // the order of style declarations means nothing
          if (a.name === 'style') { attrs.style = a.value.split(';').map((d) => d.trim()).filter(Boolean).sort().join('; '); continue; }
          // each session has its own token
          attrs[a.name] = a.value.replace(/\r\n/g, '\n').replace(/file-request-token=[0-9a-f-]+/g, 'file-request-token=…');
        }
        if (child.localName === 'input' || child.localName === 'textarea') attrs['(value)'] = child.type === 'checkbox' ? String(child.checked) : child.value;
        out.push({ tag: child.localName, attrs, children: walk(child) });
      }
      flush();
      if (typeof out[0] === 'string') out[0] = out[0].trimStart();
      if (typeof out[out.length - 1] === 'string') out[out.length - 1] = out[out.length - 1].trimEnd();
      return out.filter((item) => item !== '');
    };
    return walk(root);
  }, selector);
}

// Differences between two snapshots, as readable paths.
export function diff(a, b, path = 'main', out = []) {
  const max = Math.max(a?.length ?? 0, b?.length ?? 0);
  for (let i = 0; i < max; i++) {
    const x = a?.[i], y = b?.[i];
    const here = `${path}/${i}`;
    if (x === undefined || y === undefined) { out.push(`${here}: only in ${x === undefined ? 'second' : 'first'}: ${JSON.stringify(x ?? y).slice(0, 160)}`); continue; }
    if (typeof x === 'string' || typeof y === 'string') {
      if (x !== y) out.push(`${here}: text ${JSON.stringify(x).slice(0, 120)} ≠ ${JSON.stringify(y).slice(0, 120)}`);
      continue;
    }
    const at = `${here}<${x.tag}${x.attrs.class ? '.' + x.attrs.class.replace(/ /g, '.') : ''}>`;
    if (x.tag !== y.tag) { out.push(`${at}: tag ${x.tag} ≠ ${y.tag}`); continue; }
    const keys = new Set([...Object.keys(x.attrs), ...Object.keys(y.attrs)]);
    for (const k of keys) if (x.attrs[k] !== y.attrs[k]) out.push(`${at}: ${k} ${JSON.stringify(x.attrs[k])} ≠ ${JSON.stringify(y.attrs[k])}`);
    diff(x.children, y.children, at, out);
  }
  return out;
}
