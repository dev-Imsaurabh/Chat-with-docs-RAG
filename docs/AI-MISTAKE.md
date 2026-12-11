# Where the AI was wrong, and how I caught it

While building the ingest step, the AI wrote table-extraction code against `pdf-parse` v2
assuming the result shape looked like:

```ts
tableResult.tables          // array of tables
table.pages[...].pageNumber // page number
table.rows                  // rows of cells with a `.text` property
```

`npx tsc --noEmit` failed with `Property 'tables' does not exist on type 'TableResult'`.

**How it was caught:** the TypeScript compiler flagged the made-up API surface immediately.
Rather than letting the AI "fix" it by loosening types (`any`), I inspected the actual
type declarations shipped in `node_modules/pdf-parse/dist/pdf-parse/cjs/index.d.cts`:

- `TableResult` → `pages: Array<PageTableResult>`, `mergedTables: TableArray[]`
- `PageTableResult` → `{ num: number; tables: TableArray[] }`
- `TableArray = string[][]` — plain strings, not objects with a `.text` field

The AI's first "fix" invented *another* API (`tp.rows`, `tp.pageNumber`) which also failed
typecheck — a reminder not to trust invented library APIs. The final code reads the real
shape (`tp.num`, `tp.tables: string[][]`) and typechecks cleanly.

**Lesson:** compile-time checks + reading the library's `.d.ts` beats prompting the model
again; both hallucinated attempts would have failed at runtime with a confusing
`undefined is not iterable` deep inside upload handling.
