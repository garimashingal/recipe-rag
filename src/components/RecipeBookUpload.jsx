"use client";

import { useState } from "react";

export default function RecipeBookUpload() {
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState(null);

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setStatus(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");

      setStatus({
        ok: true,
        message: `Added ${data.chunksAdded} recipe sections from "${data.fileName}" (${data.totalRecords} total in database).`,
      });
    } catch (err) {
      setStatus({ ok: false, message: err.message });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  return (
    <section className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">
            Upload a Recipe Book
          </h2>
          <p className="text-xs text-slate-500">
            Supports PDF, Markdown (.md), or plain text (.txt) up to 15 MB.
          </p>
        </div>

        <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 shadow-xs hover:bg-slate-100">
          {uploading ? "Indexing book..." : "Choose File"}
          <input
            type="file"
            accept=".pdf,.md,.txt"
            onChange={handleFileChange}
            disabled={uploading}
            className="hidden"
          />
        </label>
      </div>

      {status && (
        <p
          className={`mt-3 text-xs font-medium ${
            status.ok ? "text-emerald-700" : "text-rose-700"
          }`}
        >
          {status.message}
        </p>
      )}
    </section>
  );
}
