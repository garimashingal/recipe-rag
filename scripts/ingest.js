import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const RECIPES_DIR = path.join(process.cwd(), "data", "recipes");
const OUTPUT_FILE = path.join(process.cwd(), "data", "embeddings.json");

function extractTitle(content, fallbackName) {
  const firstHeading = content.match(/^#\s+(.+)$/m);
  return firstHeading ? firstHeading[1].trim() : fallbackName;
}

async function run() {
  const files = fs
    .readdirSync(RECIPES_DIR)
    .filter((file) => file.endsWith(".md") || file.endsWith(".txt"));

  const records = [];

  for (const file of files) {
    const content = fs
      .readFileSync(path.join(RECIPES_DIR, file), "utf-8")
      .trim();
    const title = extractTitle(content, file);

    // gemini-embedding-001 returns a normalized 3072-dimension vector by default
    const response = await ai.models.embedContent({
      model: "gemini-embedding-001",
      contents: content,
    });

    records.push({
      id: file,
      title,
      content,
      embedding: response.embeddings[0].values,
    });

    console.log(`Embedded: ${title}`);
  }

  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(records, null, 2));
  console.log(`Saved ${records.length} recipes to data/embeddings.json`);
}

run().catch((err) => {
  console.error("Ingestion failed:", err);
  process.exit(1);
});
