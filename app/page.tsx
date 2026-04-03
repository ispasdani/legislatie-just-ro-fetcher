"use client";

import { useState, useCallback, useEffect, useRef } from "react";

interface LegislationItem {
  dataVigoare: string;
  emitent: string;
  numar: string;
  publicatie: string;
  text: string;
  tipAct: string;
  titlu: string;
  linkHtml: string;
}

interface SearchParams {
  searchAn: string;
  searchNumar: string;
  searchTitlu: string;
  searchText: string;
}

const EMPTY_PARAMS: SearchParams = {
  searchAn: "",
  searchNumar: "",
  searchTitlu: "",
  searchText: "",
};

const PAGE_SIZE = 10;
const ESTIMATED_TOTAL = 247800;

// All 49 unique TipAct values discovered by sampling 146 pages across the full dataset.
// Grouped by frequency / category. est = approximate total acts (null = very few).
const ACT_TYPE_GROUPS = [
  {
    group: "Acte legislative principale",
    filters: [
      { label: "LEGE",                    value: "LEGE",                    est: 13000 },
      { label: "DECRET-LEGE",             value: "DECRET-LEGE",             est: null  },
      { label: "CONSTITUȚIE",             value: "CONSTITUȚIE",             est: null  },
    ],
  },
  {
    group: "Guvern & executiv",
    filters: [
      { label: "HOTĂRÂRE",                value: "HOTĂRÂRE",                est: 90000 },
      { label: "ORDONANȚĂ",               value: "ORDONANȚĂ",               est: 12000 },
      { label: "ORDONANȚĂ DE URGENȚĂ",    value: "ORDONANȚĂ DE URGENȚĂ",    est: null  },
      { label: "DECRET",                  value: "DECRET",                  est: 18000 },
    ],
  },
  {
    group: "Ordine & norme",
    filters: [
      { label: "ORDIN",                   value: "ORDIN",                   est: null  },
      { label: "NORMĂ",                   value: "NORMĂ",                   est: null  },
      { label: "INSTRUCȚIUNI",            value: "INSTRUCȚIUNI",            est: null  },
      { label: "METODOLOGIE",             value: "METODOLOGIE",             est: null  },
      { label: "REGULAMENT",              value: "REGULAMENT",              est: null  },
      { label: "PROCEDURĂ",               value: "PROCEDURĂ",               est: null  },
    ],
  },
  {
    group: "Decizii & declarații",
    filters: [
      { label: "DECIZIE",                 value: "DECIZIE",                 est: null  },
      { label: "DECLARAȚIE",              value: "DECLARAȚIE",              est: null  },
      { label: "REZOLUȚIE",               value: "REZOLUȚIE",               est: null  },
      { label: "MOȚIUNE",                 value: "MOȚIUNE",                 est: null  },
      { label: "PROCLAMAȚIE",             value: "PROCLAMAȚIE",             est: null  },
    ],
  },
  {
    group: "Tratate & acorduri internaționale",
    filters: [
      { label: "TRATAT",                  value: "TRATAT",                  est: null  },
      { label: "ACORD",                   value: "ACORD",                   est: null  },
      { label: "CONVENȚIE",               value: "CONVENȚIE",               est: null  },
      { label: "PROTOCOL",                value: "PROTOCOL",                est: null  },
      { label: "ARANJAMENT",              value: "ARANJAMENT",              est: null  },
      { label: "AMENDAMENT",              value: "AMENDAMENT",              est: null  },
      { label: "ÎNȚELEGERE",              value: "ÎNȚELEGERE",              est: null  },
      { label: "CARTĂ",                   value: "CARTĂ",                   est: null  },
    ],
  },
  {
    group: "Coduri",
    filters: [
      { label: "CODUL CIVIL",             value: "CODUL CIVIL",             est: null  },
      { label: "CODUL RUTIER",            value: "CODUL RUTIER",            est: null  },
      { label: "CODUL COMERCIAL",         value: "CODUL COMERCIAL",         est: null  },
      { label: "CODUL SILVIC",            value: "CODUL SILVIC",            est: null  },
      { label: "CODUL AERIAN",            value: "CODUL AERIAN",            est: null  },
      { label: "CODUL DE PROCEDURĂ CIVILĂ", value: "CODUL DE PROCEDURĂ CIVILĂ", est: null },
    ],
  },
  {
    group: "Altele",
    filters: [
      { label: "CIRCULARĂ",               value: "CIRCULARĂ",               est: null  },
      { label: "STATUT",                  value: "STATUT",                  est: null  },
      { label: "RECTIFICARE",             value: "RECTIFICARE",             est: null  },
      { label: "RAPORT",                  value: "RAPORT",                  est: null  },
      { label: "COMUNICAT",               value: "COMUNICAT",               est: null  },
      { label: "ANEXĂ",                   value: "ANEXĂ",                   est: null  },
      { label: "PROGRAM",                 value: "PROGRAM",                 est: null  },
      { label: "GHID",                    value: "GHID",                    est: null  },
      { label: "STANDARD",                value: "STANDARD",                est: null  },
      { label: "PRESCRIPȚII",             value: "PRESCRIPȚII",             est: null  },
      { label: "PRECIZĂRI",               value: "PRECIZĂRI",               est: null  },
      { label: "SCHEMĂ",                  value: "SCHEMĂ",                  est: null  },
      { label: "LISTĂ",                   value: "LISTĂ",                   est: null  },
      { label: "CONTRACT-CADRU",          value: "CONTRACT-CADRU",          est: null  },
    ],
  },
] as const;

type ActFilter = { label: string; value: string; est: number | null };

// Flat list for quick lookup
const ALL_FILTERS: ActFilter[] = ACT_TYPE_GROUPS.flatMap((g) =>
  (g.filters as unknown as ActFilter[])
);

const ACT_TYPE_COLORS: Record<string, string> = {
  LEGE:                    "bg-blue-100 text-blue-800",
  "ORDONANȚĂ DE URGENȚĂ":  "bg-red-100 text-red-800",
  "ORDONANȚĂ":             "bg-purple-100 text-purple-800",
  "DECRET-LEGE":           "bg-yellow-200 text-yellow-900",
  HOTĂRÂRE:                "bg-green-100 text-green-800",
  DECRET:                  "bg-yellow-100 text-yellow-800",
  DECIZIE:                 "bg-indigo-100 text-indigo-800",
  CIRCULARĂ:               "bg-gray-100 text-gray-700",
  PROCLAMAȚIE:             "bg-orange-100 text-orange-800",
  TRATAT:                  "bg-teal-100 text-teal-800",
  ACORD:                   "bg-teal-100 text-teal-800",
  CONVENȚIE:               "bg-teal-100 text-teal-800",
  CONSTITUȚIE:             "bg-rose-100 text-rose-800",
  DEFAULT:                 "bg-slate-100 text-slate-700",
};

function getBadgeColor(tipAct: string) {
  for (const key of Object.keys(ACT_TYPE_COLORS)) {
    if (tipAct?.toUpperCase().includes(key.toUpperCase())) return ACT_TYPE_COLORS[key];
  }
  return ACT_TYPE_COLORS.DEFAULT;
}

function formatDate(dateStr: string) {
  if (!dateStr) return "—";
  try {
    return new Date(dateStr).toLocaleDateString("ro-RO", {
      day: "numeric", month: "long", year: "numeric",
    });
  } catch { return dateStr; }
}

function cleanTitle(titlu: string) {
  return titlu?.replace(/^[?]\s*/, "").trim() ?? "";
}

function formatNumber(n: number) {
  return n.toLocaleString("ro-RO");
}

type ExportState = "idle" | "running" | "done" | "stopped" | "disconnected" | "error";

export default function Home() {
  const [token, setToken]               = useState("");
  const [tokenLoading, setTokenLoading] = useState(false);
  const [tokenError, setTokenError]     = useState("");

  const [searchParams, setSearchParams] = useState<SearchParams>(EMPTY_PARAMS);
  const [page, setPage]                 = useState(1);
  const [results, setResults]           = useState<LegislationItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError]   = useState("");
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  // Export
  const [exportState, setExportState]           = useState<ExportState>("idle");
  const [exportFetched, setExportFetched]       = useState(0);
  const [exportPage, setExportPage]             = useState(0);
  const [exportRefreshCount, setExportRefreshCount] = useState(0);
  const exportBufferRef  = useRef<LegislationItem[]>([]);
  const exportAbortRef   = useRef<AbortController | null>(null);
  const exportParamsRef  = useRef<SearchParams>(EMPTY_PARAMS); // params at export-start time

  // ── Browse ──────────────────────────────────────────────────────────────────

  const doSearch = useCallback(async (pageNum: number, tok: string, params: SearchParams) => {
    if (!tok) return;
    setSearchLoading(true);
    setSearchError("");
    try {
      const res  = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tokenKey:    tok,
          page:        pageNum,
          pageSize:    PAGE_SIZE,
          searchAn:    params.searchAn    || null,
          searchNumar: params.searchNumar || null,
          searchTitlu: params.searchTitlu || null,
          searchText:  params.searchText  || null,
        }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setResults(data.items ?? []);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setSearchLoading(false);
    }
  }, []);

  const fetchToken = useCallback(async () => {
    setTokenLoading(true);
    setTokenError("");
    try {
      const res  = await fetch("/api/token");
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setToken(data.token);
      return data.token as string;
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : "Failed to get token");
      return null;
    } finally {
      setTokenLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchToken().then((tok) => { if (tok) doSearch(1, tok, EMPTY_PARAMS); });
  }, [fetchToken, doSearch]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1); setExpandedIndex(null);
    doSearch(1, token, searchParams);
  };

  const applyQuickFilter = (value: string) => {
    const next = { ...EMPTY_PARAMS, searchTitlu: value };
    setSearchParams(next);
    setPage(1); setExpandedIndex(null);
    doSearch(1, token, next);
  };

  const handleReset = () => {
    setSearchParams(EMPTY_PARAMS);
    setPage(1); setExpandedIndex(null);
    doSearch(1, token, EMPTY_PARAMS);
  };

  const handlePageChange = (newPage: number) => {
    setPage(newPage); setExpandedIndex(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
    doSearch(newPage, token, searchParams);
  };

  // ── Export ──────────────────────────────────────────────────────────────────

  const startExport = async () => {
    if (!token) return;
    setExportState("running");
    setExportFetched(0);
    setExportPage(0);
    setExportRefreshCount(0);
    exportBufferRef.current = [];
    exportParamsRef.current = { ...searchParams };

    const abort = new AbortController();
    exportAbortRef.current = abort;

    let receivedDone = false;

    try {
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abort.signal,
        body: JSON.stringify({
          tokenKey:    token,
          searchAn:    searchParams.searchAn    || null,
          searchNumar: searchParams.searchNumar || null,
          searchTitlu: searchParams.searchTitlu || null,
          searchText:  searchParams.searchText  || null,
        }),
      });

      if (!res.body) throw new Error("No response body");

      const reader  = res.body.getReader();
      const decoder = new TextDecoder();
      let leftover  = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = leftover + decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");
        leftover = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.type === "item") {
              exportBufferRef.current.push(msg.data);
            } else if (msg.type === "progress") {
              setExportFetched(msg.fetched);
              setExportPage(msg.page);
              setExportRefreshCount(msg.refreshCount ?? 0);
            } else if (msg.type === "token_refresh") {
              setExportRefreshCount(msg.refreshCount ?? 0);
            } else if (msg.type === "done") {
              receivedDone = true;
              setExportFetched(msg.total);
              setExportRefreshCount(msg.refreshCount ?? 0);
              setExportState("done");
            } else if (msg.type === "error") {
              throw new Error(msg.message);
            }
          } catch { /* skip malformed lines */ }
        }
      }

      // Stream ended without a "done" message = connection was cut (timeout/proxy)
      if (!receivedDone && exportAbortRef.current === abort) {
        setExportFetched(exportBufferRef.current.length);
        setExportState("disconnected");
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        setExportState("stopped");
      } else {
        setExportState("disconnected");
      }
    }
  };

  const stopExport = () => {
    exportAbortRef.current?.abort();
    setExportState("stopped");
  };

  const downloadExport = (format: "json" | "csv") => {
    const items = exportBufferRef.current;
    if (items.length === 0) {
      alert("Nu există date de descărcat. Rulează mai întâi extragerea.");
      return;
    }

    let content: string;
    let mime: string;
    let ext: string;

    if (format === "json") {
      content = JSON.stringify(items, null, 2);
      mime    = "application/json";
      ext     = "json";
    } else {
      const cols   = ["tipAct","numar","dataVigoare","emitent","publicatie","titlu","linkHtml","text"] as const;
      const escape = (v: string) => `"${(v ?? "").replace(/"/g, '""')}"`;
      const rows   = items.map((item) => cols.map((c) => escape(item[c])).join(","));
      content = [cols.join(","), ...rows].join("\n");
      mime    = "text/csv;charset=utf-8";
      ext     = "csv";
    }

    const label   = exportParamsRef.current.searchTitlu
      ? `_${exportParamsRef.current.searchTitlu.replace(/\s+/g, "_").toLowerCase()}`
      : "";
    const blob    = new Blob([content], { type: mime });
    const url     = URL.createObjectURL(blob);
    const a       = document.createElement("a");
    a.href        = url;
    a.download    = `legislatie${label}_${new Date().toISOString().slice(0, 10)}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const isFiltered   = Object.values(searchParams).some((v) => v.trim() !== "");
  const activeFilter = ALL_FILTERS.find((f) => f.value === searchParams.searchTitlu);

  const exportEstimate = activeFilter?.est
    ? activeFilter.est
    : isFiltered ? null : ESTIMATED_TOTAL;

  const exportProgress = (() => {
    if (exportState === "done") return 100;
    if (exportState === "stopped" || exportState === "disconnected") return Math.min((exportFetched / (exportEstimate ?? ESTIMATED_TOTAL)) * 100, 99);
    if (exportState === "running" && exportEstimate) return Math.min((exportFetched / exportEstimate) * 100, 99);
    return 0;
  })();

  const exportDone = exportState === "done" || exportState === "stopped" || exportState === "disconnected";

  return (
    <div className="min-h-screen bg-gray-50">

      {/* ── Header ── */}
      <header className="bg-white border-b border-gray-200 shadow-sm sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Legislație România</h1>
            <p className="text-xs text-gray-400 mt-0.5">
              legislatie.just.ro · ~{formatNumber(ESTIMATED_TOTAL)} acte
            </p>
          </div>
          <div className="flex items-center gap-2">
            {token
              ? <span className="flex items-center gap-1.5 text-xs text-green-700 bg-green-50 border border-green-200 rounded-full px-3 py-1"><span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" />Token activ</span>
              : <span className="flex items-center gap-1.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-full px-3 py-1"><span className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block" />Fără token</span>
            }
            <button
              onClick={() => fetchToken().then((tok) => { if (tok) doSearch(page, tok, searchParams); })}
              disabled={tokenLoading}
              className="text-xs bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-full px-3 py-1 border border-gray-200 transition-colors disabled:opacity-50"
            >
              {tokenLoading ? "Se obține..." : "Reînnoire token"}
            </button>
          </div>
        </div>
        {tokenError && <p className="max-w-6xl mx-auto px-4 pb-2 text-sm text-red-600">{tokenError}</p>}
      </header>

      <div className="max-w-6xl mx-auto px-4 py-6 space-y-4">

        {/* ── Act type filter — grouped ── */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Tip act</span>
            {isFiltered && (
              <button onClick={handleReset} className="text-xs text-blue-600 hover:underline">
                Resetează filtrul
              </button>
            )}
          </div>

          {/* "All" chip */}
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={handleReset}
              className={`text-xs px-3 py-1 rounded-full border font-medium transition-colors ${
                !isFiltered
                  ? "bg-gray-900 text-white border-gray-900"
                  : "bg-white text-gray-600 border-gray-300 hover:border-gray-500"
              }`}
            >
              Toate actele
            </button>
          </div>

          {/* Grouped chips */}
          {ACT_TYPE_GROUPS.map((group) => (
            <div key={group.group}>
              <p className="text-xs text-gray-400 mb-1.5">{group.group}</p>
              <div className="flex flex-wrap gap-1.5">
                {group.filters.map((f) => {
                  const active = searchParams.searchTitlu === f.value;
                  return (
                    <button
                      key={f.value}
                      onClick={() => applyQuickFilter(f.value)}
                      className={`text-xs px-3 py-1 rounded-full border font-medium transition-colors ${
                        active
                          ? "bg-blue-600 text-white border-blue-600"
                          : "bg-white text-gray-600 border-gray-300 hover:border-blue-400 hover:text-blue-600"
                      }`}
                    >
                      {f.label}
                      {f.est != null && (
                        <span className={`ml-1 ${active ? "opacity-80" : "opacity-50"}`}>
                          ~{formatNumber(f.est)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* ── Filter form (advanced) ── */}
        <form onSubmit={handleSearch} className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[140px]">
              <label className="block text-xs font-medium text-gray-500 mb-1">Text liber</label>
              <input type="text" placeholder="ex: procedura..."
                value={searchParams.searchText}
                onChange={(e) => setSearchParams((p) => ({ ...p, searchText: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
            <div className="flex-1 min-w-[140px]">
              <label className="block text-xs font-medium text-gray-500 mb-1">Titlu / Tip act</label>
              <input type="text" placeholder="ex: LEGE, CODUL RUTIER..."
                value={searchParams.searchTitlu}
                onChange={(e) => setSearchParams((p) => ({ ...p, searchTitlu: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
            <div className="w-24">
              <label className="block text-xs font-medium text-gray-500 mb-1">An</label>
              <input type="number" placeholder="2024"
                value={searchParams.searchAn}
                onChange={(e) => setSearchParams((p) => ({ ...p, searchAn: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
            <div className="w-24">
              <label className="block text-xs font-medium text-gray-500 mb-1">Număr</label>
              <input type="text" placeholder="1481"
                value={searchParams.searchNumar}
                onChange={(e) => setSearchParams((p) => ({ ...p, searchNumar: e.target.value }))}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
            <div className="flex gap-2 pb-0.5">
              <button type="submit" disabled={searchLoading || tokenLoading}
                className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors disabled:opacity-50">
                {searchLoading ? "Se caută..." : "Caută"}
              </button>
              {isFiltered && (
                <button type="button" onClick={handleReset} disabled={searchLoading}
                  className="text-sm text-gray-500 hover:text-gray-800 border border-gray-300 px-4 py-2 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50">
                  Resetează
                </button>
              )}
            </div>
          </div>
        </form>

        {/* ── Export panel ── */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h2 className="text-sm font-semibold text-gray-800">Extragere date</h2>
              <p className="text-xs text-gray-400 mt-0.5">
                {activeFilter
                  ? <>Tip act: <span className="font-medium text-gray-600">{activeFilter.label}</span>{activeFilter.est ? <> · ~{formatNumber(activeFilter.est)} acte</> : ""}</>
                  : isFiltered
                    ? "Filtre active — numai actele corespunzătoare"
                    : <>Toate actele · <span className="text-amber-500 font-medium">conexiunea poate fi întreruptă la ~5.000 acte</span> — folosiți filtre pentru exporturi complete</>
                }
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {exportState === "idle" && (
                <button onClick={startExport} disabled={!token}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors disabled:opacity-40">
                  ⬇ Începe extragerea
                </button>
              )}
              {exportState === "running" && (
                <button onClick={stopExport}
                  className="bg-red-500 hover:bg-red-600 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors">
                  ⏹ Oprește
                </button>
              )}
              {exportDone && (
                <>
                  <button onClick={() => downloadExport("json")}
                    className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors">
                    ⬇ JSON
                  </button>
                  <button onClick={() => downloadExport("csv")}
                    className="bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors">
                    ⬇ CSV
                  </button>
                  <button onClick={() => { setExportState("idle"); setExportFetched(0); exportBufferRef.current = []; }}
                    className="text-sm text-gray-500 hover:text-gray-700 border border-gray-300 px-3 py-2 rounded-lg hover:bg-gray-50 transition-colors">
                    Resetează
                  </button>
                </>
              )}
              {exportState === "error" && <span className="text-sm text-red-600">Eroare la extragere</span>}
            </div>
          </div>

          {(exportState !== "idle" && exportState !== "error") && (
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>
                  {exportState === "running" && (
                    <><span className="inline-block w-2 h-2 bg-emerald-500 rounded-full animate-pulse mr-1.5" />
                    Se extrage pagina {formatNumber(exportPage)}…
                    {exportRefreshCount > 0 && <span className="ml-2 text-amber-500">🔄 {exportRefreshCount} reînnoir{exportRefreshCount !== 1 ? "i" : "e"} token</span>}</>
                  )}
                  {exportState === "done" && <span className="text-emerald-600 font-medium">✓ Extragere completă</span>}
                  {exportState === "stopped" && <span className="text-amber-600 font-medium">⏸ Oprită — datele sunt disponibile pentru descărcare</span>}
                  {exportState === "disconnected" && <span className="text-orange-600 font-medium">⚡ Conexiune întreruptă — descarcă ce s-a obținut sau reîncearcă cu un filtru</span>}
                </span>
                <span className="font-semibold text-gray-700">
                  {formatNumber(exportFetched)} acte
                  {exportEstimate && exportState === "running" && (
                    <span className="font-normal text-gray-400"> / ~{formatNumber(exportEstimate)}</span>
                  )}
                </span>
              </div>
              <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                <div className={`h-2 rounded-full transition-all duration-300 ${
                    exportState === "done"           ? "bg-emerald-500"
                  : exportState === "stopped"        ? "bg-amber-400"
                  : exportState === "disconnected"   ? "bg-orange-400"
                  : "bg-emerald-400"
                }`} style={{ width: `${exportProgress}%` }} />
              </div>
              {exportDone && (
                <p className="text-xs text-gray-400">
                  Fișier estimat: ~{((exportFetched * 0.8) / 1024).toFixed(0)} KB JSON
                  {" · "}~{((exportFetched * 0.3) / 1024).toFixed(0)} KB CSV
                </p>
              )}
            </div>
          )}
        </div>

        {/* ── Browse error ── */}
        {searchError && (
          <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-700">
            {searchError}
          </div>
        )}

        {/* ── Loading skeleton ── */}
        {searchLoading && (
          <div className="space-y-3">
            {Array.from({ length: PAGE_SIZE }).map((_, i) => (
              <div key={i} className="bg-white rounded-xl border border-gray-200 p-5 animate-pulse">
                <div className="flex gap-3 mb-3">
                  <div className="h-5 w-20 bg-gray-200 rounded-full" />
                  <div className="h-5 w-16 bg-gray-100 rounded-full" />
                </div>
                <div className="h-4 bg-gray-200 rounded w-3/4 mb-2" />
                <div className="h-3 bg-gray-100 rounded w-1/2" />
              </div>
            ))}
          </div>
        )}

        {/* ── Results ── */}
        {!searchLoading && results.length > 0 && (
          <>
            <div className="flex items-center justify-between text-sm text-gray-500">
              <span>
                {isFiltered
                  ? <><span className="font-medium text-gray-700">{searchParams.searchTitlu || "Filtrat"}</span> — pagina <span className="font-semibold text-gray-700">{page}</span></>
                  : <>Toate actele — pagina <span className="font-semibold text-gray-700">{page}</span></>
                }
              </span>
              <span className="text-xs">{results.length} pe pagină</span>
            </div>

            <div className="space-y-3">
              {results.map((item, idx) => (
                <article key={idx}
                  className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden hover:border-blue-300 transition-colors">
                  <button className="w-full text-left px-5 py-4"
                    onClick={() => setExpandedIndex(expandedIndex === idx ? null : idx)}>
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-2">
                          <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${getBadgeColor(item.tipAct)}`}>
                            {item.tipAct || "ACT"}
                          </span>
                          {item.numar && <span className="text-xs text-gray-400 font-mono">Nr. {item.numar}</span>}
                          {item.dataVigoare && <span className="text-xs text-gray-400">{formatDate(item.dataVigoare)}</span>}
                        </div>
                        <h3 className="text-sm font-semibold text-gray-900 leading-snug line-clamp-2">
                          {cleanTitle(item.titlu) || "Fără titlu"}
                        </h3>
                        <div className="flex flex-wrap gap-x-4 gap-y-0.5 mt-2">
                          {item.emitent   && <span className="text-xs text-gray-500"><span className="text-gray-400">Emitent:</span> {item.emitent}</span>}
                          {item.publicatie && <span className="text-xs text-gray-500"><span className="text-gray-400">Publicat în:</span> {item.publicatie}</span>}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        {item.linkHtml && (
                          <a href={item.linkHtml} target="_blank" rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs text-blue-600 hover:underline whitespace-nowrap">
                            Vezi document ↗
                          </a>
                        )}
                        <span className="text-xs text-gray-400">
                          {expandedIndex === idx ? "▲ Restrânge" : "▼ Text"}
                        </span>
                      </div>
                    </div>
                  </button>

                  {expandedIndex === idx && item.text && (
                    <div className="border-t border-gray-100 px-5 py-4 bg-gray-50">
                      <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Extras text</p>
                      <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">{item.text}</p>
                    </div>
                  )}
                </article>
              ))}
            </div>

            <div className="flex items-center justify-center gap-3 pt-2 pb-8">
              <button onClick={() => handlePageChange(page - 1)} disabled={page <= 1 || searchLoading}
                className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                ← Anterioară
              </button>
              <span className="text-sm text-gray-600 font-medium px-3 py-2 bg-white border border-gray-200 rounded-lg">
                Pagina {page}
              </span>
              <button onClick={() => handlePageChange(page + 1)} disabled={results.length < PAGE_SIZE || searchLoading}
                className="px-4 py-2 text-sm border border-gray-300 rounded-lg hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                Următoare →
              </button>
            </div>
          </>
        )}

        {!searchLoading && results.length === 0 && token && (
          <div className="text-center py-16 text-gray-400">
            <div className="text-4xl mb-3">🔍</div>
            <p className="font-medium text-gray-500">Nu s-au găsit rezultate</p>
            <button onClick={handleReset} className="mt-3 text-sm text-blue-600 hover:underline">
              Afișează toate actele
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
