/**
 * Links the type names in the `Signature:` / `签名：` lines of the SDK pages to their pages in the
 * TypeDoc reference. The Markdown source stays plain; the links exist only in the rendered page.
 *
 * TypeDoc runs before VitePress (`prebuild` / `predev`) and writes one file per exported type, so
 * the files on disk say which names have a page. Without them, signatures render unlinked.
 *
 * @module signature-links
 */
import fs from 'node:fs';
import path from 'node:path';

const LABEL = /^\s*(?:Signature|签名)\s*[:：]\s*$/;
// String literals are matched first, so that a word inside one is never taken for a type.
const NAME = /'[^']*'|"[^"]*"|\b[A-Z][\w$]*/g;

/**
 * Pages of the SDK entry's exported types, by type name.
 * @param {string} referenceDir the TypeDoc output directory
 * @returns {Map<string, string>} paths relative to that directory
 */
export function readTypePages(referenceDir) {
  const pages = new Map();
  for (const kind of ['classes', 'interfaces', 'types']) {
    const dir = path.join(referenceDir, kind);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir)) {
      const name = /^index\.([\w$]+)\.html$/.exec(file)?.[1];
      if (name) pages.set(name, `${kind}/${file}`);
    }
  }
  return pages;
}

/**
 * markdown-it plugin.
 * @param {import('markdown-it')} md
 * @param {{ pages: Map<string, string>, base: string }} options `base` is the URL of the reference, with a trailing slash
 */
export function signatureLinks(md, { pages, base }) {
  const escape = md.utils.escapeHtml;
  const render = md.renderer.rules.code_inline;
  md.renderer.rules.code_inline = (tokens, idx, ...rest) => {
    if (!LABEL.test(tokens[idx - 1]?.content ?? '')) return render(tokens, idx, ...rest);
    const code = tokens[idx].content;
    let html = '';
    let end = 0;
    for (const match of code.matchAll(NAME)) {
      const page = pages.get(match[0]);
      if (!page) continue;
      // `target` keeps the VitePress router from handling a static page as one of its own.
      html += `${escape(code.slice(end, match.index))}<a href="${base}${page}" target="_self">${escape(match[0])}</a>`;
      end = match.index + match[0].length;
    }
    return `<code v-pre>${html}${escape(code.slice(end))}</code>`;
  };
}
