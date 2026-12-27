// Module resolution on the file system for the styled-components evaluation (options.resolveModule): relative
// specifiers only, with the extensions and index files TypeScript and bundlers try. Packages are not read.
import { readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const isFile = p => { try { return statSync(p).isFile(); } catch { return false; } };

// With store (veriss-adapter-core's createSourceStore, ADR-0032), each candidate is read through it, the ones not
// found too: a file created where the resolver looks first is a change the store sees. (A folder reads as null.)
export function nodeModuleResolver({ extensions = ['.ts', '.tsx', '.js', '.jsx', '.mjs'], store } = {}) {
  return (specifier, importer) => {
    if (!/^\.{1,2}\//.test(specifier)) return null;
    const base = resolve(dirname(importer), specifier);
    const candidates = [base, ...extensions.map(e => base + e), ...extensions.map(e => resolve(base, `index${e}`))];
    if (store) {
      for (const file of candidates) { 
        const source = store.read(file);
        if (typeof source === 'string') return { file, source };
        // (The file the import selects, as without a store: another candidate would be another module.)
        const error = store.unreadable?.(file);
        if (error) throw error;
      }
      return null;
    }
    const file = candidates.find(isFile);
    return file ? { file, source: readFileSync(file, 'utf8') } : null;
  };
}
