import { PDFParse } from 'pdf-parse';

export interface PageText {
  page: number;
  text: string;
}

/** Extract per-page text plus tables (rendered as text rows) from a PDF buffer. */
export async function extractPdf(buffer: Buffer): Promise<PageText[]> {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const textResult = await parser.getText();
    let tableResult: Awaited<ReturnType<typeof parser.getTable>> | null = null;
    try {
      tableResult = await parser.getTable();
    } catch {
      // tables are optional
    }

    const pages: PageText[] = (textResult.pages || []).map((p) => ({
      page: p.num,
      text: p.text || '',
    }));
    if (pages.length === 0) pages.push({ page: 1, text: textResult.text || '' });

    if (tableResult?.pages?.length) {
      for (const tp of tableResult.pages) {
        const rows: string[] = [];
        for (const table of tp.tables || []) {
          for (const row of table) rows.push(row.map((c) => String(c ?? '')).join(' | '));
        }
        if (rows.length === 0) continue;
        const tableText = '\n[TABLE]\n' + rows.join('\n') + '\n[/TABLE]';
        const pageIndex = pages.findIndex((p) => p.page === tp.num);
        if (pageIndex >= 0) pages[pageIndex].text += tableText;
        else pages.push({ page: tp.num || pages.length + 1, text: tableText });
      }
    }
    return pages;
  } finally {
    await parser.destroy();
  }
}

/** Plain-text extraction fallback for .txt/.md files. */
export function extractPlainText(buffer: Buffer): PageText[] {
  return [{ page: 1, text: buffer.toString('utf8') }];
}

/**
 * Chunk page texts with overlap. Keeps the page number so citations can point
 * at the exact page. Chunk size ~1200 chars with 200 chars overlap.
 */
export function chunkPages(pages: PageText[]): { page: number; content: string }[] {
  const SIZE = 1200;
  const OVERLAP = 200;
  const chunks: { page: number; content: string }[] = [];

  for (const { page, text } of pages) {
    const clean = text.replace(/\s+\n/g, '\n').trim();
    if (!clean) continue;
    if (clean.length <= SIZE) {
      chunks.push({ page, content: clean });
      continue;
    }
    let start = 0;
    while (start < clean.length) {
      let end = Math.min(start + SIZE, clean.length);
      if (end < clean.length) {
        // try to break on a sentence/paragraph boundary
        const breakAt = clean.lastIndexOf('\n', end);
        const dot = clean.lastIndexOf('. ', end);
        const cut = Math.max(breakAt, dot);
        if (cut > start + SIZE * 0.5) end = cut + 1;
      }
      chunks.push({ page, content: clean.slice(start, end).trim() });
      if (end >= clean.length) break;
      start = end - OVERLAP;
    }
  }
  return chunks;
}
