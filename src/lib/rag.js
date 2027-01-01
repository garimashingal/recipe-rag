// import fs from "node:fs";
// import path from "node:path";
import { GoogleGenAI } from "@google/genai";
//import { createClient } from "@supabase/supabase-js";

export const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// export async function loadRecipes() {
//   const { data, error } = await getSupabaseClient()
//     .from("recipes")
//     .select("id, source, title, content")
//     .order("created_at", { ascending: false });

//   if (error) throw new Error(`Failed to load recipes: ${error.message}`);
//   return data ?? [];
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

export async function listUserBooks(supabase) {
  const { data, error } = await supabase
    .from("recipe_books")
    .select("id, title, source, chunk_count, created_at")
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Failed to list books: ${error.message}`);
  return data ?? [];
}

export async function deleteUserBook(supabase, bookId) {
  const { error } = await supabase
    .from("recipe_books")
    .delete()
    .eq("id", bookId);
  if (error) throw new Error(`Failed to delete book: ${error.message}`);
}

export async function upsertBookChunks(
  supabase,
  userId,
  sourceName,
  bookTitle,
  newRecords,
) {
  // 1. Replace old chunks if the same book is uploaded again
  const { error: deleteError } = await supabase
    .from("recipe_books")
    .delete()
    .eq("user_id", userId)
    .eq("source", sourceName);

  if (deleteError) {
    throw new Error(`Failed to clear old chunks: ${deleteError.message}`);
  }

  // 2. Create the parent book record
  const { data: book, error: bookError } = await supabase
    .from("recipe_books")
    .insert({
      user_id: userId,
      source: sourceName,
      title: bookTitle,
      chunk_count: newRecords.length,
    })
    .select("id, title, source, chunk_count")
    .single();

  if (bookError) throw new Error(`Failed to save book: ${bookError.message}`);

  // 3. Insert in batches of 100 so large cookbooks stay under request payload limits
  const rows = newRecords.map((record) => ({
    user_id: userId,
    book_id: book.id,
    title: record.title,
    content: record.content,
    embedding: JSON.stringify(record.embedding),
  }));

  const insertBatchSize = 100;
  for (let i = 0; i < rows.length; i += insertBatchSize) {
    const batch = rows.slice(i, i + insertBatchSize);
    const { error: insertError } = await supabase.from("recipes").insert(batch);

    if (insertError) {
      throw new Error(`Failed to insert chunks: ${insertError.message}`);
    }
  }

  return book;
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

export async function searchRecipes(supabase, query, bookIds = [], topK = 5) {
  // console.log("Searching recipes with query:", query, "and bookIds:", bookIds);
  const queryEmbedding = await embedText(query);

  const { data, error } = await supabase.rpc("match_recipes", {
    query_embedding: JSON.stringify(queryEmbedding),
    match_count: topK,
    filter_book_ids: bookIds.length > 0 ? bookIds : null,
  });

  if (error) {
    throw new Error(`Vector search failed: ${error.message}`);
  }

  return (data ?? []).map((recipe) => ({
    id: recipe.id,
    book_id: recipe.book_id,
    title: recipe.title,
    content: recipe.content,
    score: recipe.score,
  }));
}
