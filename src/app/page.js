"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import RecipeBookUpload from "../components/RecipeBookUpload.jsx";
import { createClient } from "../lib/supabase/client";

const SAMPLE_PROMPTS = [
  "Give me a quick 20-minute weeknight dinner using chickpeas and spinach that doesn't need the oven.",
  "I want comfort food with noodles in under 25 minutes.",
  "Do I have any dessert recipes with chocolate?",
];

export default function Home() {
  const router = useRouter();
  //router.push("/login");

  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState([]);
  const [loading, setLoading] = useState(false);
  const [books, setBooks] = useState([]);
  const [selectedBookIds, setSelectedBookIds] = useState([]);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function fetchUserBooks() {
      try {
        const res = await fetch("/api/books");
        console.log("Fetch books response:", res);
        if (!res.ok) throw new Error("Failed to fetch books");
        const data = await res.json();
        if (!cancelled) {
          setBooks(data.books || []);
        }
      } catch (error) {
        if (!cancelled) {
          console.error("Error fetching books:", error);
        }
      }
    }

    fetchUserBooks();

    return () => {
      cancelled = true;
    };
  }, []);

  function toggleBookSelection(bookId) {
    setSelectedBookIds((prevSelected) => {
      if (prevSelected.includes(bookId)) {
        return prevSelected.filter((id) => id !== bookId);
      } else {
        return [...prevSelected, bookId];
      }
    });
  }

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError("");

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signOut();
      if (error) throw error;

      router.replace("/login");
      router.refresh();
    } catch (error) {
      console.error("Sign out failed:", error);
      setSignOutError("Sign out failed. Please try again.");
      setSigningOut(false);
    }
  }

  async function askAssistant(queryText) {
    const trimmed = queryText.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setAnswer("");
    setSources([]);

    try {
      console.log(
        "Sending request to /api/chat with query:",
        trimmed,
        "and bookIds:",
        selectedBookIds,
      );
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        //body: JSON.stringify({ question: trimmed }),
        body: JSON.stringify({ question: trimmed, bookIds: selectedBookIds }),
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
      <header className="flex items-start justify-between gap-3 sm:items-center">
        <div className="flex min-w-0 items-center gap-4">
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
              Ask by mood, available time, cooking method, or ingredients on
              hand.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 sm:px-4"
        >
          {signingOut ? "Signing out..." : "Sign Out"}
        </button>
      </header>
      {signOutError && (
        <p className="mt-3 text-sm text-rose-700" role="alert">
          {signOutError}
        </p>
      )}

      <RecipeBookUpload />
      <section className="mt-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Search Scope (
            {selectedBookIds.length === 0
              ? "All My Recipes"
              : `${selectedBookIds.length} Selected`}
            )
          </h2>
          {selectedBookIds.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedBookIds([])}
              className="text-xs text-sky-700 hover:underline"
            >
              Reset to All
            </button>
          )}
        </div>

        <div className="mt-2 flex flex-wrap gap-2">
          {books.map((book) => {
            const active = selectedBookIds.includes(book.id);
            return (
              <button
                key={book.id}
                type="button"
                onClick={() => toggleBookSelection(book.id)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  active
                    ? "border-sky-700 bg-sky-700 text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                {book.title} ({book.chunk_count})
              </button>
            );
          })}
        </div>
      </section>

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
