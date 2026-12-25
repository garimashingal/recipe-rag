import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";

export const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const EMBEDDINGS_PATH = path.join(process.cwd(), "data", "embeddings.json");

export function loadRecipes() {
  if (!fs.existsSync(EMBEDDINGS_PATH)) return [];
  const raw = fs.readFileSync(EMBEDDINGS_PATH, "utf-8");
  return JSON.parse(raw);
}

export function upsertBookChunks(sourceName, newRecords) {
  const existing = loadRecipes();
  // Replace old chunks if the same book is uploaded again
  const withoutOld = existing.filter((item) => item.source !== sourceName);
  const updated = [...withoutOld, ...newRecords];

  fs.mkdirSync(path.dirname(EMBEDDINGS_PATH), { recursive: true });
  fs.writeFileSync(EMBEDDINGS_PATH, JSON.stringify(updated, null, 2));
  return updated.length;
}

export async function embedText(text) {
  const response = await ai.models.embedContent({
    model: "gemini-embedding-001",
    contents: text,
  });
  return response.embeddings[0].values;
}

export async function embedBatch(texts, batchSize = 50) {
  const vectors = [];

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const response = await ai.models.embedContent({
      model: "gemini-embedding-001",
      contents: batch,
    });
    vectors.push(...response.embeddings.map((e) => e.values));
  }

  return vectors;
}

function cosineSimilarity(vecA, vecB) {
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export async function searchRecipes(query, topK = 5) {
  const recipes = loadRecipes();
  if (recipes.length === 0) return [];

  // const raw = fs.readFileSync(EMBEDDINGS_PATH, "utf-8");
  // const recipes = JSON.parse(raw);
  const queryEmbedding = await embedText(query);

  return recipes
    .map((recipe) => ({
      id: recipe.id,
      title: recipe.title,
      content: recipe.content,
      score: cosineSimilarity(queryEmbedding, recipe.embedding),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
