"use client";

import Image from "next/image";
import { useState } from "react";
import RecipeBookUpload from "../components/RecipeBookUpload.jsx";

const SAMPLE_PROMPTS = [
  "Give me a quick 20-minute weeknight dinner using chickpeas and spinach that doesn't need the oven.",
  "I want comfort food with noodles in under 25 minutes.",
  "Do I have any dessert recipes with chocolate?",
];

export default function Home() {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState([]);
  const [loading, setLoading] = useState(false);

  async function askAssistant(queryText) {
    const trimmed = queryText.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setAnswer("");
    setSources([]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      });

      if (!res.ok) throw new Error("Request failed");

      const sourcesHeader = res.headers.get("X-Recipe-Sources");
      if (sourcesHeader) {
        setSources(JSON.parse(decodeURIComponent(sourcesHeader)));
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        setAnswer((prev) => prev + decoder.decode(value, { stream: true }));
      }
    } catch {
      setAnswer(
        "Something went wrong. Check that your API key and embeddings.json exist.",
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    askAssistant(question);
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 text-slate-900 sm:px-6 sm:py-12">
      <header className="flex items-center gap-4">
        <Image
          src="/logo.png"
          alt="Recipe book and fresh herbs"
          width={72}
          height={72}
          className="h-14 w-14 shrink-0 rounded-xl object-cover sm:h-16 sm:w-16"
        />
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Personal Recipe &amp; Pantry Assistant
          </h1>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Ask by mood, available time, cooking method, or ingredients on hand.
          </p>
        </div>
      </header>

      <RecipeBookUpload />
      <div className="mt-6 flex flex-wrap gap-2">
        {SAMPLE_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => {
              console.log("Sample prompt clicked:", prompt);
              setQuestion(prompt);
              //askAssistant(prompt);
            }}
            className="rounded-full border border-slate-300 bg-slate-50 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
          >
            {prompt}
          </button>
        ))}
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-6 flex flex-col gap-2 sm:flex-row"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="What can I cook tonight with chickpeas and spinach?"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-4 py-2.5 text-sm focus:border-sky-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-sky-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-50 sm:shrink-0"
        >
          {loading ? "Thinking..." : "Ask"}
        </button>
      </form>

      {sources.length > 0 && (
        <section className="mt-6">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Retrieved from your recipes
          </h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {sources.map((src) => (
              <span
                key={src.title}
                className="rounded-md bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-900 ring-1 ring-sky-200"
              >
                {src.title} ({src.score}%)
              </span>
            ))}
          </div>
        </section>
      )}

      {answer && (
        <article className="mt-6 whitespace-pre-wrap rounded-xl border border-slate-200 bg-white p-5 text-sm leading-relaxed shadow-sm">
          {answer}
        </article>
      )}
    </main>
  );
}
