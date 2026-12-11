"use client";

import { useEffect, useRef, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

type Citation = { label: number; title: string; version: number; page: number | null; snippet: string; score: number };
type Doc = { id: string; title: string; latest_version: number; indexed_chunks: number; created_at: string };
type Msg = { role: "user" | "assistant"; content: string; citations?: Citation[] };

export default function Home() {
  const [token, setToken] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [authError, setAuthError] = useState("");
  const [docs, setDocs] = useState<Doc[]>([]);
  const [activeDoc, setActiveDoc] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [replace, setReplace] = useState(false);
  const [uploadMsg, setUploadMsg] = useState("");
  const [uploading, setUploading] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const chatEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = localStorage.getItem("vl_token");
    if (t) setToken(t);
  }, []);
  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function api(path: string, opts: RequestInit = {}) {
    const res = await fetch(`${API}/api${path}`, {
      ...opts,
      headers: { ...(opts.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
    return body;
  }

  async function loadDocs(t?: string) {
    const data = await api("/docs", { headers: t ? { Authorization: `Bearer ${t}` } : {} });
    setDocs(data);
  }

  async function submitAuth() {
    setAuthError("");
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    if (!emailOk) {
      setAuthError("Please enter a valid email address.");
      return;
    }
    if (mode === "signup" && password.length < 8) {
      setAuthError("Password must be at least 8 characters.");
      return;
    }
    if (password.length === 0) {
      setAuthError("Password is required.");
      return;
    }
    try {
      const data = await api(`/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      localStorage.setItem("vl_token", data.token);
      setToken(data.token);
      loadDocs(data.token);
    } catch (e) {
      setAuthError((e as Error).message);
    }
  }

  function switchMode(m: "login" | "signup") {
    setMode(m);
    setAuthError("");
  }

  function logout() {
    localStorage.removeItem("vl_token");
    setToken(null);
    setDocs([]);
    setMessages([]);
    setActiveDoc(null);
  }

  async function upload() {
    if (!file) return;
    setUploading(true);
    setUploadMsg("");
    const fd = new FormData();
    fd.append("file", file);
    fd.append("replace", String(replace));
    try {
      const data = await api("/docs/upload", { method: "POST", body: fd });
      setUploadMsg(`Indexed "${file.name}" (v${data.version}, ${data.chunksIndexed} chunks from ${data.pages} pages).`);
      setFile(null);
      (document.getElementById("file-input") as HTMLInputElement).value = "";
      loadDocs();
    } catch (e) {
      setUploadMsg(`Error: ${(e as Error).message}`);
    } finally {
      setUploading(false);
    }
  }

  async function removeDoc(id: string) {
    await api(`/docs/${id}`, { method: "DELETE" });
    if (activeDoc === id) {
      setActiveDoc(null);
      setMessages([]);
    }
    loadDocs();
  }

  async function ask() {
    const q = question.trim();
    if (!q || asking) return;
    setQuestion("");
    setMessages((m) => [...m, { role: "user", content: q }]);
    setAsking(true);
    try {
      const history = messages.map(({ role, content }) => ({ role, content }));
      const data = await api("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, documentId: activeDoc, history }),
      });
      setMessages((m) => [...m, { role: "assistant", content: data.answer, citations: data.citations }]);
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant", content: `Error: ${(e as Error).message}` }]);
    } finally {
      setAsking(false);
    }
  }

  const input =
    "w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-blue-500 focus:outline-none";
  const btn = "rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50";

  if (!token) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-950 p-4">
        <div className="w-full max-w-sm space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
          <h1 className="text-xl font-semibold text-zinc-100">ViralLens</h1>
          <p className="text-sm text-zinc-400">Chat with your documents, with citations.</p>

          <div className="flex rounded-lg border border-zinc-700 p-1 text-sm">
            <button
              className={`flex-1 rounded-md px-3 py-1.5 ${mode === "login" ? "bg-zinc-800 text-zinc-100" : "text-zinc-400 hover:text-zinc-200"}`}
              onClick={() => switchMode("login")}
            >
              Log in
            </button>
            <button
              className={`flex-1 rounded-md px-3 py-1.5 ${mode === "signup" ? "bg-zinc-800 text-zinc-100" : "text-zinc-400 hover:text-zinc-200"}`}
              onClick={() => switchMode("signup")}
            >
              Create account
            </button>
          </div>

          <input
            className={input}
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <input
            className={input}
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            placeholder={mode === "login" ? "Password" : "Password (at least 8 characters)"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitAuth()}
          />
          {authError && (
            <p className="rounded-lg border border-red-900/50 bg-red-950/40 px-3 py-2 text-sm text-red-300">{authError}</p>
          )}
          <button className={`${btn} w-full`} onClick={submitAuth}>
            {mode === "login" ? "Log in" : "Create account"}
          </button>
          <p className="text-xs text-zinc-500">
            {mode === "login"
              ? "New here? Switch to “Create account” above — it takes two fields."
              : "Your documents stay private to your account."}
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen bg-zinc-950 text-zinc-100">
      <aside className="flex w-80 shrink-0 flex-col border-r border-zinc-800 p-4">
        <div className="mb-4 flex items-center justify-between">
          <h1 className="font-semibold">ViralLens</h1>
          <button onClick={logout} className="text-xs text-zinc-400 hover:text-zinc-200">
            Log out
          </button>
        </div>
        <div className="space-y-2">
          <input
            id="file-input"
            type="file"
            accept=".pdf,.txt,.md"
            className={input}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <label className="flex items-center gap-2 text-xs text-zinc-400">
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
            New version of an existing document
          </label>
          <button className={btn} disabled={!file || uploading} onClick={upload}>
            {uploading ? "Indexing…" : "Upload & index"}
          </button>
          {uploadMsg && <p className="text-xs text-zinc-400">{uploadMsg}</p>}
        </div>
        <div className="mt-6 flex-1 space-y-1 overflow-y-auto">
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">Documents</p>
          <button
            onClick={() => {
              setActiveDoc(null);
              setMessages([]);
            }}
            className={`w-full rounded-lg px-3 py-2 text-left text-sm ${activeDoc === null ? "bg-zinc-800" : "hover:bg-zinc-900"}`}
          >
            All documents
          </button>
          {docs.map((d) => (
            <div
              key={d.id}
              className={`group flex items-center justify-between rounded-lg px-3 py-2 ${activeDoc === d.id ? "bg-zinc-800" : "hover:bg-zinc-900"}`}
            >
              <button
                className="min-w-0 flex-1 text-left text-sm"
                onClick={() => {
                  setActiveDoc(d.id);
                  setMessages([]);
                }}
              >
                <span className="block truncate">{d.title}</span>
                <span className="text-xs text-zinc-500">
                  v{d.latest_version} · {d.indexed_chunks} chunks
                </span>
              </button>
              <button
                onClick={() => removeDoc(d.id)}
                title="Delete permanently"
                className="ml-2 hidden text-xs text-red-400 group-hover:block"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      </aside>

      <section className="flex flex-1 flex-col">
        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {messages.length === 0 && (
            <p className="text-sm text-zinc-500">
              Ask a question about{" "}
              {activeDoc ? docs.find((d) => d.id === activeDoc)?.title : "your documents"}. Answers include citations.
            </p>
          )}
          {messages.map((m, i) => (
            <div key={i} className={m.role === "user" ? "text-right" : ""}>
              <div
                className={`inline-block max-w-2xl rounded-2xl px-4 py-2 text-left text-sm whitespace-pre-wrap ${
                  m.role === "user" ? "bg-blue-600 text-white" : "border border-zinc-800 bg-zinc-900"
                }`}
              >
                {m.content}
              </div>
              {m.citations && m.citations.length > 0 && (
                <div className="mt-2 max-w-2xl space-y-1 text-left">
                  {m.citations.map((c) => (
                    <div key={c.label} className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs text-zinc-400">
                      <span className="font-medium text-zinc-200">
                        [{c.label}] {c.title} v{c.version}
                        {c.page ? `, p.${c.page}` : ""}
                      </span>
                      <span className="ml-2 text-zinc-600">score {c.score}</span>
                      <p className="mt-1 italic line-clamp-2">{c.snippet}…</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
          {asking && <p className="text-sm text-zinc-500">Thinking…</p>}
          <div ref={chatEnd} />
        </div>
        <div className="flex gap-2 border-t border-zinc-800 p-4">
          <input
            className={input}
            placeholder="Ask a question…"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && ask()}
          />
          <button className={btn} onClick={ask} disabled={asking || !question.trim()}>
            Send
          </button>
        </div>
      </section>
    </main>
  );
}
