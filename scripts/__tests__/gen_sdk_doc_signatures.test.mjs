// scripts/__tests__/gen_sdk_doc_signatures.test.mjs
//
// The signature lines of the SDK pages are rendered from sdk/src. These tests pin the line
// parser, and render a few real facade methods to show which parts come from the SDK and
// which from the page.
//
// Run:
//   node --test scripts/__tests__/gen_sdk_doc_signatures.test.mjs

import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  createSignatureRenderer,
  headingMethods,
  parameterNames,
  parseSignatureLine,
  planSignatures,
} from '../gen_sdk_doc_signatures.mjs';

describe('headingMethods', () => {
  test('reads each part of a ` / ` heading, with or without a namespace prefix', () => {
    assert.deepEqual(headingMethods('next() / prev()'), [
      { namespace: null, method: 'next', names: [] },
      { namespace: null, method: 'prev', names: [] },
    ]);
    assert.deepEqual(headingMethods('`fb.menu.popup(items, position?, ...rest)`'), [
      { namespace: 'menu', method: 'popup', names: ['items', 'position', 'rest'] },
    ]);
  });

  test('a heading with any part that is not a call names no methods', () => {
    assert.deepEqual(headingMethods('Endpoint mapping'), []);
    assert.deepEqual(headingMethods('Zones (opt-in) — top / playback / bottom containers'), []);
  });

  test('an argument that is not an identifier leaves the names to the SDK', () => {
    assert.equal(headingMethods('set({ a, b })')[0].names, null);
  });
});

describe('planSignatures inserting missing lines', () => {
  // Renders every method except `missing`, which the SDK does not have.
  const render = (ns, method, names) =>
    method === 'missing'
      ? { problem: `fb.${ns}.${method} does not exist` }
      : { code: `fb.${ns}.${method}(${(names ?? []).map((n) => `${n}: T`).join(', ')}): R` };

  const withPages = (files, fn) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-sigs-'));
    try {
      const abs = Object.entries(files).map(([rel, text]) => {
        const p = path.join(root, rel);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, text);
        return p;
      });
      return fn(planSignatures(render, abs), abs);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  };

  test('places each line next to its heading and keeps headings in code fences out', () => {
    const page = [
      '# Page',
      '',
      '## a() / b() / c()',
      '',
      'Signature: `fb.myPage.b(): R`',
      '',
      '## d(value) / missing()',
      '',
      '```md',
      '## e()',
      '```',
      '',
    ].join('\n');
    withPages({ 'sdk/my-page.md': page }, ({ changes, problems, next }, [abs]) => {
      assert.deepEqual(problems, []);
      assert.deepEqual(changes.map((c) => c.to), ['fb.myPage.a(): R', 'fb.myPage.c(): R', 'fb.myPage.d(value: T): R']);
      assert.equal(
        next.get(abs),
        [
          '# Page',
          '',
          '## a() / b() / c()',
          '',
          'Signature: `fb.myPage.a(): R`',
          '',
          'Signature: `fb.myPage.b(): R`',
          '',
          'Signature: `fb.myPage.c(): R`',
          '',
          '## d(value) / missing()',
          '',
          'Signature: `fb.myPage.d(value: T): R`',
          '',
          '```md',
          '## e()',
          '```',
          '',
        ].join('\n'),
      );
    });
  });

  test('Chinese pages use their own label, CRLF stays, and pages outside sdk/ are left alone', () => {
    const zh = '## f() {#f}\r\n\r\n说明\r\n';
    withPages({ 'zh/sdk/x.md': zh, 'guide/x.md': '## f()\n' }, ({ changes, next }, [zhAbs]) => {
      assert.equal(changes.length, 1);
      assert.equal(next.get(zhAbs), '## f() {#f}\r\n\r\n签名：`fb.x.f(): R`\r\n\r\n说明\r\n');
    });
  });
});

describe('parseSignatureLine', () => {
  test('reads both spellings and keeps what follows the code span', () => {
    const en = parseSignatureLine('Signature: `fb.tray.destroy(): Promise<TrayDestroyResponse>` (panel mode fails)');
    assert.equal(en.namespace, 'tray');
    assert.equal(en.method, 'destroy');
    assert.equal(en.suffix, ' (panel mode fails)');
    const zh = parseSignatureLine('签名：`fb.library.addToPlaylist(paths: string[], playlist?: PlaylistRef): Promise<X>`');
    assert.equal(zh.prefix, '签名：');
    assert.deepEqual(zh.names, ['paths', 'playlist']);
  });

  test('ignores lines that are not signature lines', () => {
    assert.equal(parseSignatureLine('await fb.tray.destroy();'), null);
    assert.equal(parseSignatureLine('Signature: fb.tray.destroy()'), null);
  });
});

describe('parameterNames', () => {
  test('splits only at top-level commas, with nested generics, objects and arrow types', () => {
    assert.deepEqual(
      parameterNames(
        "fb.x.y(a: Omit<P, 'k' | 'l'>, b?: { c: number; d: string }, handler: (e: E, f: F) => void, ...rest: R[]): Z",
      ),
      ['a', 'b', 'handler', 'rest'],
    );
  });

  test('an empty list has no names, and a list it cannot read gives null', () => {
    assert.deepEqual(parameterNames('fb.x.y(): Z'), []);
    assert.equal(parameterNames('fb.x.y({ a }: P): Z'), null);
  });
});

describe('createSignatureRenderer against sdk/src', () => {
  let render;
  before(() => {
    render = createSignatureRenderer();
  });

  test('types come from the SDK, parameter names from the page when the counts agree', () => {
    const kept = render('library', 'addToPlaylist', ['paths', 'playlistIndex', 'options']);
    assert.match(kept.code, /^fb\.library\.addToPlaylist\(paths: string\[\], playlistIndex\?: PlaylistRef, options\?: [^)]+\): Promise<\w+>$/);
    const own = render('library', 'addToPlaylist', ['onlyOne']);
    assert.match(own.code, /^fb\.library\.addToPlaylist\(paths: string\[\], playlist\?: PlaylistRef, options\?: /);
  });

  test('an overloaded method is shown by its implementation signature', () => {
    const r = render('http', 'get');
    assert.equal(r.problem, undefined);
    assert.match(r.code, /^fb\.http\.get\(url: string, opts\?: HttpRequestOptions\): Promise<HttpResponse \| HttpBinaryResponse>$/);
    const cast = render('player', 'playPaths');
    assert.equal(cast.problem, undefined);
    assert.match(cast.code, /^fb\.player\.playPaths\(paths: string\[\], options\?: number \| \{ startIndex\?: number; replace\?: boolean \}\): /);
  });

  test('a namespace or method the SDK does not have is a problem, not a rendering', () => {
    assert.match(render('nope', 'x').problem, /fb\.nope does not exist/);
    assert.match(render('tray', 'noSuchMethod').problem, /fb\.tray\.noSuchMethod does not exist/);
  });
});
