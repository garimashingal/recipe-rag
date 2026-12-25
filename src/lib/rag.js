// import fs from "node:fs";
// import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { createClient } from "@supabase/supabase-js";

export const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// const EMBEDDINGS_PATH = path.join(process.cwd(), "data", "embeddings.json");

let supabaseClient;

function getSupabaseClient() {
  if (supabaseClient) return supabaseClient;

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl) {
    throw new Error("Missing SUPABASE_URL.");
  }

  if (!supabaseKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  }

  supabaseClient = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false },
  });
  return supabaseClient;
}

export async function loadRecipes() {
  const { data, error } = await getSupabaseClient()
    .from("recipes")
    .select("id, source, title, content")
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Failed to load recipes: ${error.message}`);
  return data ?? [];
}

export async function upsertBookChunks(sourceName, newRecords) {
  // 1. Replace old chunks if the same book is uploaded again
  const { error: deleteError } = await getSupabaseClient()
    .from("recipes")
    .delete()
    .eq("source", sourceName);

  if (deleteError) {
    throw new Error(`Failed to clear old chunks: ${deleteError.message}`);
  }

  // 2. Insert in batches of 100 so large cookbooks stay under request payload limits
  const rows = newRecords.map((record) => ({
    id: record.id,
    source: record.source ?? sourceName,
    title: record.title,
    content: record.content,
    embedding: JSON.stringify(record.embedding),
  }));

  const insertBatchSize = 100;
  for (let i = 0; i < rows.length; i += insertBatchSize) {
    const batch = rows.slice(i, i + insertBatchSize);
    const { error: insertError } = await getSupabaseClient()
      .from("recipes")
      .insert(batch);

    if (insertError) {
      throw new Error(`Failed to insert chunks: ${insertError.message}`);
    }
  }

  // 3. Return the updated total count for the upload UI status message
  const { count, error: countError } = await getSupabaseClient()
    .from("recipes")
    .select("id", { count: "exact", head: true });

  if (countError) {
    throw new Error(`Failed to count recipes: ${countError.message}`);
  }

  return count ?? rows.length;
}

// export function loadRecipes() {
//   if (!fs.existsSync(EMBEDDINGS_PATH)) return [];
//   const raw = fs.readFileSync(EMBEDDINGS_PATH, "utf-8");
//   return JSON.parse(raw);
// }

// export function upsertBookChunks(sourceName, newRecords) {
//   const existing = loadRecipes();
//   // Replace old chunks if the same book is uploaded again
//   const withoutOld = existing.filter((item) => item.source !== sourceName);
//   const updated = [...withoutOld, ...newRecords];

//   fs.mkdirSync(path.dirname(EMBEDDINGS_PATH), { recursive: true });
//   fs.writeFileSync(EMBEDDINGS_PATH, JSON.stringify(updated, null, 2));
//   return updated.length;
// }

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
  const queryEmbedding = await embedText(query);

  const { data, error } = await getSupabaseClient().rpc("match_recipes", {
    query_embedding: JSON.stringify(queryEmbedding),
    match_count: topK,
  });

  if (error) {
    throw new Error(`Vector search failed: ${error.message}`);
  }

  return (data ?? []).map((recipe) => ({
    id: recipe.id,
    title: recipe.title,
    content: recipe.content,
    score: recipe.score,
  }));
}

// export async function searchRecipes(query, topK = 5) {
//   const recipes = loadRecipes();
//   if (recipes.length === 0) return [];

//   // const raw = fs.readFileSync(EMBEDDINGS_PATH, "utf-8");
//   // const recipes = JSON.parse(raw);
//   const queryEmbedding = await embedText(query);

//   return recipes
//     .map((recipe) => ({
//       id: recipe.id,
//       title: recipe.title,
//       content: recipe.content,
//       score: cosineSimilarity(queryEmbedding, recipe.embedding),
//     }))
//     .sort((a, b) => b.score - a.score)
//     .slice(0, topK);
// }
