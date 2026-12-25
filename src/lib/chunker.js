export function chunkPages(pages, chunkSize = 1500, overlap = 300) {
  let fullText = "";
  const pageStarts = [];

  pages.forEach((rawPage, index) => {
    // Keep line breaks for ingredient lists, collapse extra spaces
    const cleaned = rawPage
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    if (!cleaned) return;
    pageStarts.push({ page: index + 1, start: fullText.length });
    fullText += (fullText ? "\n\n" : "") + cleaned;
  });

  const chunks = [];
  let cursor = 0;

  while (cursor < fullText.length) {
    let end = Math.min(cursor + chunkSize, fullText.length);

    // Prefer breaking at a paragraph or sentence boundary
    if (end < fullText.length) {
      const lastBreak = Math.max(
        fullText.lastIndexOf("\n\n", end),
        fullText.lastIndexOf(". ", end),
      );
      if (lastBreak > cursor + chunkSize * 0.6) {
        end = lastBreak + 1;
      }
    }

    const content = fullText.slice(cursor, end).trim();
    if (content.length > 50) {
      let page = 1;
      for (const marker of pageStarts) {
        if (marker.start <= cursor) page = marker.page;
        else break;
      }
      chunks.push({ page, content });
    }

    if (end >= fullText.length) break;
    cursor = Math.max(end - overlap, cursor + 1);
  }

  return chunks;
}
