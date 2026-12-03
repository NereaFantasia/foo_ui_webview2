// Keeps the `Signature:` / `签名：` lines of the docs site in step with the SDK's own types.
//
// Each such line names one facade method in a code span, `fb.<namespace>.<method>(...)`. The
// script reads that method's call signature from sdk/src through the TypeScript compiler and
// renders it in the same shape, so the line shows what the SDK accepts and returns rather than
// what someone once typed. Parameter types and explicit return types keep their source
// spelling; an inferred return type is printed by the compiler.
//
// On the SDK pages (`sdk/` and `zh/sdk/`), a heading that names methods, such as
// `## next() / prev()` or `### fb.menu.popup(items)`, gets one such line per method. A method
// without a prefix belongs to the page's namespace: the one its existing lines use, otherwise
// the file name in camelCase. A named method the SDK does not have gets no line.
//
//   node scripts/gen_sdk_doc_signatures.mjs            report lines that differ or are missing, exit 1 if any
//   node scripts/gen_sdk_doc_signatures.mjs --write    rewrite and insert them in place
//
// A line whose method the SDK does not have, or whose method has overloads a single line
// cannot show, is reported and left as it is; both make the check fail.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '..');
const DOCS_ROOT = path.join(repoRoot, 'docs', 'vitepress');
const SDK_ROOT = path.join(repoRoot, 'sdk');

// `Signature: \`fb.ns.method(...)...\`` with whatever follows the code span kept as it is.
const LINE_RE = /^(\s*(?:Signature|签名)\s*[:：]\s*)`(fb\.([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)[^`]*)`(.*)$/;

export function parseSignatureLine(line) {
  const m = LINE_RE.exec(line);
  if (!m) return null;
  return { prefix: m[1], code: m[2], namespace: m[3], method: m[4], suffix: m[5], names: parameterNames(m[2]) };
}

// The parameter names a documented signature uses, or null when its parameter list cannot be
// read. Brackets, generics and quoted strings nest; `=>` is not a closing angle bracket.
export function parameterNames(code) {
  const open = code.indexOf('(');
  if (open < 0) return null;
  const params = [];
  let depth = 0;
  let quote = null;
  let start = open + 1;
  for (let i = open + 1; i < code.length; i++) {
    const c = code[i];
    if (quote) {
      if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') quote = c;
    else if (c === '=' && code[i + 1] === '>') i++;
    else if ('([{<'.includes(c)) depth++;
    else if (')]}>'.includes(c)) {
      if (depth === 0 && c === ')') {
        params.push(code.slice(start, i));
        break;
      }
      depth--;
    } else if (c === ',' && depth === 0) {
      params.push(code.slice(start, i));
      start = i + 1;
    }
  }
  const chunks = params.map((p) => p.trim()).filter((p) => p !== '');
  const names = [];
  for (const chunk of chunks) {
    const m = /^(?:\.\.\.)?\s*([A-Za-z_$][\w$]*)\s*\??\s*:/.exec(chunk);
    if (!m) return null;
    names.push(m[1]);
  }
  return names;
}

function loadTypeScript() {
  const require = createRequire(path.join(SDK_ROOT, 'package.json'));
  return require('typescript');
}

// Puts a type written over several lines on one: no space inside brackets, no leading `|`,
// no `;` before the closing brace of an object type.
const collapse = (text) =>
  text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\|\s*/, '')
    .replace(/([<([]) /g, '$1')
    .replace(/ ([>)\]])/g, '$1')
    .replace(/; \}/g, ' }');

// Returns a resolver from (namespace, method) to the rendered code span, or to { problem }.
export function createSignatureRenderer(ts = loadTypeScript()) {
  const configPath = path.join(SDK_ROOT, 'tsconfig.json');
  const parsed = ts.parseJsonConfigFileContent(
    ts.readConfigFile(configPath, ts.sys.readFile).config,
    ts.sys,
    SDK_ROOT,
  );
  const entry = path.join(SDK_ROOT, 'src', 'bridge', 'index.ts');
  const program = ts.createProgram([entry], parsed.options);
  const checker = program.getTypeChecker();
  const moduleSymbol = checker.getSymbolAtLocation(program.getSourceFile(entry));
  const fbSymbol = checker.getExportsOfModule(moduleSymbol).find((s) => s.name === 'fb');
  if (!fbSymbol) throw new Error('sdk/src/bridge/index.ts does not export fb');
  const fbType = checker.getTypeOfSymbol(fbSymbol);
  const flags = ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope;

  const renderParam = (param, docName) => {
    const name = docName ?? (ts.isIdentifier(param.name) ? param.name.text : 'options');
    const rest = param.dotDotDotToken ? '...' : '';
    const optional = param.questionToken || param.initializer ? '?' : '';
    const type = param.type
      ? collapse(param.type.getText())
      : checker.typeToString(checker.getTypeAtLocation(param), param, flags);
    return `${rest}${name}${optional}: ${type}`;
  };

  // An overloaded function is documented by its implementation signature, the one general
  // shape the overloads narrow. A facade property can also be a function expression cast to
  // an overloaded type, as in `name: ((...) => {...}) as Overloads`.
  const implementationOf = (methodSymbol, type) => {
    let init = methodSymbol.valueDeclaration?.initializer;
    while (init && (ts.isParenthesizedExpression(init) || ts.isAsExpression(init) || ts.isSatisfiesExpression(init))) {
      init = init.expression;
    }
    if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) return init;
    return type.getSymbol()?.declarations?.find((d) => ts.isFunctionDeclaration(d) && d.body);
  };

  // docNames are the parameter names the page already uses. They are kept when the page lists
  // as many parameters as the SDK, so tables and prose that refer to them stay consistent;
  // otherwise the SDK's own names are used.
  return (namespace, method, docNames = null) => {
    const nsSymbol = checker.getPropertyOfType(fbType, namespace);
    if (!nsSymbol) return { problem: `fb.${namespace} does not exist` };
    const nsType = checker.getTypeOfSymbol(nsSymbol);
    const methodSymbol = checker.getPropertyOfType(nsType, method);
    if (!methodSymbol) return { problem: `fb.${namespace}.${method} does not exist` };
    const methodType = checker.getTypeOfSymbol(methodSymbol);
    const signatures = checker.getSignaturesOfType(methodType, ts.SignatureKind.Call);
    let signature = signatures[0];
    if (signatures.length !== 1) {
      const impl = implementationOf(methodSymbol, methodType);
      if (!impl) {
        return { problem: `fb.${namespace}.${method} has ${signatures.length} call signatures and no implementation to show` };
      }
      signature = checker.getSignatureFromDeclaration(impl);
    }
    const decl = signature.getDeclaration();
    const typeParams = decl?.typeParameters?.length
      ? `<${decl.typeParameters.map((tp) => collapse(tp.getText())).join(', ')}>`
      : '';
    const keepNames = docNames && decl && docNames.length === decl.parameters.length;
    const params = decl
      ? decl.parameters.map((p, i) => renderParam(p, keepNames ? docNames[i] : undefined)).join(', ')
      : '';
    const ret = decl?.type
      ? collapse(decl.type.getText())
      : checker.typeToString(checker.getReturnTypeOfSignature(signature), decl, flags);
    return { code: `fb.${namespace}.${method}${typeParams}(${params}): ${ret}` };
  };
}

function listPages(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === 'dist' || e.name === 'public') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listPages(p));
    else if (e.name.endsWith('.md')) out.push(p);
  }
  return out;
}

const HEADING_RE = /^#{2,4}\s+(.+?)\s*(?:\{#[^}]*\})?\s*$/;
const METHOD_RE = /^`?(?:fb\.([A-Za-z_$][\w$]*)\.)?([A-Za-z_$][\w$]*)\(([^()]*)\)`?$/;
const ARG_RE = /^(?:\.\.\.)?([A-Za-z_$][\w$]*)\??(?:\s*=.*)?$/;

// The methods a heading names, in order, or [] when any part of it is not `name(args)`.
// names is null when an argument is not a plain identifier.
export function headingMethods(text) {
  const out = [];
  for (const part of text.split(' / ')) {
    const m = METHOD_RE.exec(part.trim());
    if (!m) return [];
    const names = m[3].split(',').map((a) => a.trim()).filter(Boolean).map((a) => ARG_RE.exec(a)?.[1]);
    out.push({ namespace: m[1] ?? null, method: m[2], names: names.every(Boolean) ? names : null });
  }
  return out;
}

const stripCr = (line) => (line.endsWith('\r') ? line.slice(0, -1) : line);
const isBlank = (line) => line === undefined || stripCr(line).trim() === '';

function pageNamespace(abs, lines) {
  const counts = new Map();
  for (const line of lines) {
    const hit = parseSignatureLine(stripCr(line));
    if (hit) counts.set(hit.namespace, (counts.get(hit.namespace) ?? 0) + 1);
  }
  if (counts.size) return [...counts].sort((a, b) => b[1] - a[1])[0][0];
  return path.basename(abs, '.md').replace(/-(\w)/g, (_, c) => c.toUpperCase());
}

// Headings outside fenced code, as { line, text }.
function listHeadings(lines) {
  const headings = [];
  let fence = null;
  lines.forEach((raw, i) => {
    const line = stripCr(raw);
    const f = /^\s*(`{3,}|~{3,})/.exec(line);
    if (f) {
      if (!fence) fence = f[1];
      else if (f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
      return;
    }
    if (fence) return;
    const h = HEADING_RE.exec(line);
    if (h) headings.push({ line: i, text: h[1] });
  });
  return headings;
}

// Inserts the signature lines an SDK page is missing. A missing line goes before the line of a
// later method of the same heading, else after the line of an earlier one, else under the heading.
function insertMissing(render, abs, rel, lines, changes, problems) {
  const label = path.basename(path.dirname(path.dirname(abs))) === 'zh' ? '签名：' : 'Signature: ';
  const eol = lines[0]?.endsWith('\r') ? '\r' : '';
  const pageNs = pageNamespace(abs, lines);
  const documented = new Set();
  for (const line of lines) {
    const hit = parseSignatureLine(stripCr(line));
    if (hit) documented.add(`${hit.namespace}.${hit.method}`);
  }
  const inserts = new Map();
  const headings = listHeadings(lines);
  headings.forEach((heading, k) => {
    const methods = headingMethods(heading.text).map((m) => ({ ...m, namespace: m.namespace ?? pageNs }));
    if (!methods.length) return;
    const end = headings[k + 1]?.line ?? lines.length;
    const at = methods.map((m) => {
      for (let i = heading.line + 1; i < end; i++) {
        const hit = parseSignatureLine(stripCr(lines[i]));
        if (hit && hit.namespace === m.namespace && hit.method === m.method) return i;
      }
      return -1;
    });
    methods.forEach((m, j) => {
      const key = `${m.namespace}.${m.method}`;
      if (documented.has(key)) return;
      const rendered = render(m.namespace, m.method, m.names);
      if (rendered.problem) {
        if (!rendered.problem.endsWith('does not exist')) problems.push(`${rel}:${heading.line + 1}: ${rendered.problem}`);
        return;
      }
      documented.add(key);
      const later = at.slice(j + 1).find((i) => i >= 0);
      const earlier = at.slice(0, j).findLast((i) => i >= 0);
      const before = later ?? (earlier ?? heading.line) + 1;
      if (!inserts.has(before)) inserts.set(before, []);
      inserts.get(before).push(`${label}\`${rendered.code}\``);
      changes.push({ file: rel, line: heading.line + 1, from: null, to: rendered.code });
    });
  });
  for (const before of [...inserts.keys()].sort((a, b) => b - a)) {
    const block = inserts.get(before).flatMap((text, i) => (i ? ['', text] : [text]));
    if (!isBlank(lines[before - 1])) block.unshift('');
    if (before < lines.length && !isBlank(lines[before])) block.push('');
    lines.splice(before, 0, ...block.map((line) => line + eol));
  }
  return inserts.size > 0;
}

// Returns { changes: [{ file, line, from, to }], problems: [string], next: Map<file, text> }.
// from is null for a line the page is missing.
export function planSignatures(render, pages = listPages(DOCS_ROOT)) {
  const changes = [];
  const problems = [];
  const next = new Map();
  for (const abs of pages) {
    const rel = path.relative(repoRoot, abs).split(path.sep).join('/');
    const lines = fs.readFileSync(abs, 'utf8').split('\n');
    let touched = false;
    lines.forEach((line, i) => {
      const eol = line.endsWith('\r') ? '\r' : '';
      const hit = parseSignatureLine(eol ? line.slice(0, -1) : line);
      if (!hit) return;
      const rendered = render(hit.namespace, hit.method, hit.names);
      if (rendered.problem) {
        problems.push(`${rel}:${i + 1}: ${rendered.problem}`);
        return;
      }
      if (rendered.code === hit.code) return;
      changes.push({ file: rel, line: i + 1, from: hit.code, to: rendered.code });
      lines[i] = `${hit.prefix}\`${rendered.code}\`${hit.suffix}${eol}`;
      touched = true;
    });
    if (path.basename(path.dirname(abs)) === 'sdk' && insertMissing(render, abs, rel, lines, changes, problems)) {
      touched = true;
    }
    if (touched) next.set(abs, lines.join('\n'));
  }
  return { changes, problems, next };
}

function main() {
  const write = process.argv.includes('--write');
  const { changes, problems, next } = planSignatures(createSignatureRenderer());
  const missing = changes.filter((c) => c.from === null).length;
  if (write) {
    for (const [abs, text] of next) fs.writeFileSync(abs, text);
    console.log(`sdk-doc-signatures: rewrote ${changes.length - missing} and inserted ${missing} line(s) in ${next.size} page(s).`);
  } else {
    for (const c of changes) {
      console.log(c.from === null ? `${c.file}:${c.line}\n  missing: ${c.to}` : `${c.file}:${c.line}\n  doc: ${c.from}\n  sdk: ${c.to}`);
    }
    if (changes.length) {
      console.log(`sdk-doc-signatures: ${changes.length - missing} line(s) differ from the SDK and ${missing} are missing; run \`node scripts/gen_sdk_doc_signatures.mjs --write\`.`);
    } else if (!problems.length) {
      console.log('sdk-doc-signatures: every signature line matches the SDK.');
    }
  }
  for (const p of problems) console.error(`sdk-doc-signatures: ${p}`);
  process.exit((!write && changes.length) || problems.length ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
