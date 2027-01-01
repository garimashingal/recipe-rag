import { ai, searchRecipes } from "@/lib/rag";
import { createClient } from "@/lib/supabase/server";

export async function POST(request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { question, bookIds = [] } = await request.json();

    if (!question || !question.trim()) {
      return Response.json({ error: "Question is required." }, { status: 400 });
    }

    // 1. RETRIEVE the top 3 closest recipes
    const matches = await searchRecipes(supabase, question, bookIds);

    const contextBlock = matches
      .map(
        (m, idx) =>
          `--- Recipe ${idx + 1}: ${m.title} (Match: ${(m.score * 100).toFixed(1)}%) ---\n${m.content}`,
      )
      .join("\n\n");

    // 2. AUGMENT with strict grounding instructions
    const prompt = `You are a helpful personal kitchen assistant.
Answer the user's request ONLY using the personal recipes provided below.
- Respect every constraint the user mentions (prep time, ingredients on hand, equipment like "no oven").
- Always name the exact recipe title you are recommending.
- If none of the provided recipes fit the user's constraints, clearly say so instead of inventing a recipe from memory.

Personal Recipes:
${contextBlock}

User Request:
${question}`;

    console.log("Prompt sent to Gemini:", prompt);

    // 3. GENERATE with streaming
    const geminiStream = await ai.models.generateContentStream({
      model: "gemini-helium",
      contents: [{ role: "user", parts: [{ text: prompt }] }],
    });

    const encoder = new TextEncoder();
    const readableStream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of geminiStream) {
            if (chunk.text) {
              controller.enqueue(encoder.encode(chunk.text));
            }
          }
        } catch (error) {
          console.error("Error generating content:", error);
        } finally {
          controller.close();
        }
      },
    });

    const sourcesHeader = encodeURIComponent(
      JSON.stringify(
        matches.map((m) => ({
          title: m.title,
          score: Number((m.score * 100).toFixed(1)),
        })),
      ),
    );

    return new Response(readableStream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "X-Recipe-Sources": sourcesHeader,
      },
    });
  } catch (error) {
    console.error("Error in POST /api/chat:", error);
    return Response.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
