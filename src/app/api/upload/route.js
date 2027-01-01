import { extractText, getDocumentProxy } from "unpdf";
import { chunkPages } from "@/lib/chunker";
import { embedBatch, upsertBookChunks } from "@/lib/rag";
import { createClient } from "@/lib/supabase/server";

const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

export async function POST(request) {
  try {
    const supabase = await createClient();
    if (!supabase) {
      return Response.json(
        { error: "Supabase client not initialized." },
        { status: 500 },
      );
    }

    const {
      data: { user },
    } = await supabase?.auth?.getUser();
    if (!user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || typeof file === "string") {
      return Response.json({ error: "No file uploaded." }, { status: 400 });
    }

    if (file.size > MAX_FILE_BYTES) {
      return Response.json(
        { error: "File is too large. Please keep recipe books under 15 MB." },
        { status: 400 },
      );
    }

    const fileName = file.name;
    const lowerName = fileName.toLowerCase();
    let pages = [];

    if (lowerName.endsWith(".pdf")) {
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await getDocumentProxy(new Uint8Array(arrayBuffer));
      // mergePages: false returns one string per page
      const { text } = await extractText(pdf, { mergePages: false });
      pages = Array.isArray(text) ? text : [text];
    } else if (lowerName.endsWith(".md") || lowerName.endsWith(".txt")) {
      pages = [await file.text()];
    } else {
      return Response.json(
        { error: "Unsupported format. Upload a .pdf, .md, or .txt file." },
        { status: 400 },
      );
    }

    const chunks = chunkPages(pages);

    if (chunks.length === 0) {
      return Response.json(
        {
          error:
            "No selectable text found. If this is a scanned image PDF, it requires OCR first.",
        },
        { status: 400 },
      );
    }

    // Generate embeddings in batches of 50 chunks
    const vectors = await embedBatch(chunks.map((c) => c.content));

    // const bookLabel = fileName.replace(/\.(pdf|md|txt)$/i, "");
    // const records = chunks.map((chunk, idx) => ({
    //   id: `${fileName}#chunk-${idx + 1}`,
    //   source: fileName,
    //   title: lowerName.endsWith(".pdf")
    //     ? `${bookLabel} (p. ${chunk.page})`
    //     : bookLabel,
    //   content: chunk.content,
    //   embedding: vectors[idx],
    // }));

    const bookLabel = fileName.replace(/\.(pdf|md|txt)$/i, "");
    const records = chunks.map((chunk, idx) => ({
      title: lowerName.endsWith(".pdf")
        ? `${bookLabel} (p. ${chunk.page})`
        : bookLabel,
      content: chunk.content,
      embedding: vectors[idx],
    }));
    const book = await upsertBookChunks(
      supabase,
      user.id,
      fileName,
      bookLabel,
      records,
    );

    return Response.json({
      book,
      fileName,
      chunksAdded: records.length,
    });
  } catch (error) {
    console.error("Upload error:", error);
    return Response.json(
      { error: "Failed to process recipe book." },
      { status: 500 },
    );
  }
}
