# legislatie.just.ro Fetcher — Complete Guide

## Overview

This Next.js application wraps the Romanian Ministry of Justice's public SOAP web service (`legislatie.just.ro`) into a modern browsing and bulk-export UI. The dataset contains approximately **247,800 legislative acts** across ~24,780 pages.

---

## Running the App

```bash
npm install
npm run dev        # http://localhost:3000
```

---

## Architecture

```
app/
  page.tsx                  # Client UI — browse, filter, export
  api/
    token/route.ts          # GET  /api/token   → fetch a session token
    search/route.ts         # POST /api/search  → paginated search
    export/route.ts         # POST /api/export  → streaming full export (NDJSON)
```

---

## The SOAP API — Critical Details

### Real Endpoint

Documentation and the service root (`/apiws`) are misleading. The actual SOAP endpoint discovered via WSDL is:

```
http://legislatie.just.ro/apiws/FreeWebService.svc/SOAP
```

WSDL location: `http://legislatie.just.ro/apiws/FreeWebService.svc?wsdl`

### Authentication

1. Call `GetToken` (no credentials required — public API).
2. Pass the returned token as `<tokenKey>` in every `Search` call.
3. Tokens expire after **~4 minutes** or **~150 pages** of requests.
4. On expiry the server returns **HTTP 500 + SOAP Fault XML** (not an empty result set).

### SOAPAction Header

Must be **quoted** per WS-I Basic Profile:

```
SOAPAction: '"http://tempuri.org/IFreeWebService/GetToken"'
SOAPAction: '"http://tempuri.org/IFreeWebService/Search"'
```

Unquoted SOAPAction returns an error even though the WSDL doesn't make this obvious.

### Request Envelope Pattern

```xml
<!-- GetToken -->
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">
  <s:Header/>
  <s:Body>
    <GetToken xmlns="http://tempuri.org/" />
  </s:Body>
</s:Envelope>

<!-- Search -->
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">
  <s:Header/>
  <s:Body>
    <Search xmlns="http://tempuri.org/">
      <SearchModel
        xmlns:d4p1="http://schemas.datacontract.org/2004/07/FreeWebService"
        xmlns:i="http://www.w3.org/2001/XMLSchema-instance">
        <d4p1:NumarPagina>1</d4p1:NumarPagina>
        <d4p1:RezultatePagina>10</d4p1:RezultatePagina>
        <d4p1:SearchAn i:nil="true"></d4p1:SearchAn>
        <d4p1:SearchNumar i:nil="true"></d4p1:SearchNumar>
        <d4p1:SearchText i:nil="true"></d4p1:SearchText>
        <d4p1:SearchTitlu i:nil="true"></d4p1:SearchTitlu>
      </SearchModel>
      <tokenKey>YOUR_TOKEN_HERE</tokenKey>
    </Search>
  </s:Body>
</s:Envelope>
```

**Important:** Empty/unused filter fields must use `i:nil="true"` — omitting them or sending empty strings may cause unexpected results.

### Response Fields (`<a:Legi>` elements)

| Field | XML Tag | Description |
|-------|---------|-------------|
| `tipAct` | `<a:TipAct>` | Act type (e.g. `LEGE`, `DECRET`) |
| `numar` | `<a:Numar>` | Act number |
| `titlu` | `<a:Titlu>` | Full title |
| `emitent` | `<a:Emitent>` | Issuing authority |
| `dataVigoare` | `<a:DataVigoare>` | Date in force |
| `publicatie` | `<a:Publicatie>` | Publication reference |
| `text` | `<a:Text>` | Short summary/excerpt |
| `linkHtml` | `<a:LinkHtml>` | Direct URL to full document on portal |

### API Limits

- Page size is **hard-capped at 10** regardless of `RezultatePagina` value.
- No rate limiting observed, but sustained requests over ~8-10 hours will hit connection timeouts.

### Known Quirks

1. **Partial pages mid-dataset**: Page 673 returns 9 items (not 10) but is **not** the last page. Do not use `items.length < PAGE_SIZE` as an end-of-data signal.
2. **End-of-data detection**: The only reliable signal is **3+ consecutive pages returning 0 results**.
3. **Token expiry returns HTTP 500**: Not a network error and not an empty result. Detect with `text.includes("<s:Fault>")` or `text.includes("TOKEN INVALID")`.

---

## All 49 Act Types (TipAct)

Discovered by sampling 146 pages across the full dataset:

### Legi si Coduri
`LEGE`, `COD`

### Decrete Prezidentiale
`DECRET`, `DECRET-LEGE`

### Hotarari si Ordonante de Guvern
`HOTARARE`, `ORDONANTA`, `ORDONANTA DE URGENTA`, `ORDONANTA MILITARA`

### Ordine Ministeriale si Institutionale
`ORDIN`, `ORDIN DE ZI`, `ORDIN COMUN`, `ORDIN SI REGULAMENT`,
`INSTRUCTIUNI`, `INSTRUCTIUNI COMUNE`, `NORME`, `NORME METODOLOGICE`,
`NORME TEHNICE`

### Regulamente si Statute
`REGULAMENT`, `STATUT`, `STATUT SI REGULAMENT`, `METODOLOGIE`,
`CARTA`, `STRATEGIE`, `PLAN`

### Decizii si Dispozitii
`DECIZIE`, `DECIZIE NORMATIVA`, `DISPOZITIE`

### Alte Acte
`ACORD`, `ACORD BILATERAL`, `CONVENTIE`, `PROTOCOL`, `TRATAT`,
`PACT`, `MEMORANDUM`, `REZOLUTIE`, `PROCLAMATIE`, `MORATORIE`,
`ANUNT`, `AVIZ`, `CIRCUL`, `CIRCULARA`, `COMUNICAT`, `LISTA`,
`NORMA`, `PRECIZARI`, `PROCEDURA`, `RECTIFICARE`,
`REGULAMENT SI INSTRUCTIUNI`, `REPERTORIU`

---

## Export Strategies

### Streaming Export (Built-in)

The `/api/export` endpoint streams NDJSON. Each line is one of:

```jsonc
{ "type": "item",          "data": { /* LegislationItem */ } }
{ "type": "progress",      "page": 42, "fetched": 420, "refreshCount": 2 }
{ "type": "token_refresh", "page": 42, "refreshCount": 1 }
{ "type": "empty_page",    "page": 9999, "consecutiveEmptyPages": 1 }
{ "type": "done",          "total": 247800, "refreshCount": 18 }
{ "type": "error",         "message": "..." }
```

The server auto-refreshes tokens internally — you never need to handle expiry on the client side for exports.

### Practical Export Limits

| Scenario | Approx. Time | Acts |
|----------|-------------|------|
| Single act type (e.g. `LEGE`) | ~5-15 min | ~10,000-30,000 |
| By year (e.g. `2024`) | ~1-3 min | ~5,000-15,000 |
| Full dataset (no filters) | ~8-10 hours | ~247,800 |

Browser HTTP connections time out after ~15-20 minutes. For full-dataset export, use a server-side script (see below).

### Full Export via curl / Node.js Script

```bash
# Stream to a file — no browser timeout
curl -X POST http://localhost:3000/api/export \
  -H "Content-Type: application/json" \
  -d '{"tokenKey":"YOUR_TOKEN","searchTipAct":"LEGE"}' \
  --no-buffer \
  -o legi.ndjson
```

```typescript
// Standalone Node.js export script
import { createWriteStream } from "fs";
import { pipeline } from "stream/promises";

const TOKEN_URL = "http://localhost:3000/api/token";
const EXPORT_URL = "http://localhost:3000/api/export";

async function getToken() {
  const res = await fetch(TOKEN_URL);
  const { token } = await res.json();
  return token;
}

async function exportAll(filters = {}) {
  const tokenKey = await getToken();
  const res = await fetch(EXPORT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tokenKey, ...filters }),
  });
  const out = createWriteStream("export.ndjson");
  await pipeline(res.body as any, out);
}

exportAll({ searchAn: "2024" });
```

---

## Implementing a Fetch Component

Here is a complete, self-contained React component that handles token acquisition, pagination, and error recovery:

```typescript
"use client";

import { useState, useCallback } from "react";

export interface LegislationItem {
  dataVigoare: string;
  emitent: string;
  numar: string;
  publicatie: string;
  text: string;
  tipAct: string;
  titlu: string;
  linkHtml: string;
}

interface SearchFilters {
  searchAn?: string;
  searchNumar?: string;
  searchTitlu?: string;
  searchText?: string;
}

export function useLegislation() {
  const [token, setToken] = useState<string | null>(null);
  const [items, setItems] = useState<LegislationItem[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchToken = useCallback(async () => {
    const res = await fetch("/api/token");
    const data = await res.json();
    if (!data.token) throw new Error(data.error ?? "Token fetch failed");
    setToken(data.token);
    return data.token;
  }, []);

  const search = useCallback(
    async (filters: SearchFilters = {}, pageNum = 1) => {
      setLoading(true);
      setError(null);
      try {
        let tok = token ?? (await fetchToken());

        const res = await fetch("/api/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tokenKey: tok, page: pageNum, ...filters }),
        });
        const data = await res.json();

        // Token may have expired — refresh once and retry
        if (data.error?.includes("TOKEN INVALID") || data.error?.includes("Fault")) {
          tok = await fetchToken();
          const retry = await fetch("/api/search", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tokenKey: tok, page: pageNum, ...filters }),
          });
          const retryData = await retry.json();
          setItems(retryData.items ?? []);
          setPage(pageNum);
        } else {
          setItems(data.items ?? []);
          setPage(pageNum);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        setLoading(false);
      }
    },
    [token, fetchToken]
  );

  return { token, items, page, loading, error, search, fetchToken };
}

// Example component
export function LegislationBrowser() {
  const { items, loading, error, search, fetchToken } = useLegislation();
  const [filters, setFilters] = useState<SearchFilters>({});
  const [page, setPage] = useState(1);

  const handleSearch = async (newPage = 1) => {
    setPage(newPage);
    await search(filters, newPage);
  };

  return (
    <div>
      <input
        placeholder="Titlu..."
        onChange={(e) => setFilters((f) => ({ ...f, searchTitlu: e.target.value }))}
      />
      <input
        placeholder="An (ex: 2024)"
        onChange={(e) => setFilters((f) => ({ ...f, searchAn: e.target.value }))}
      />
      <button onClick={() => fetchToken()}>Obtine Token</button>
      <button onClick={() => handleSearch(1)} disabled={loading}>
        {loading ? "Se cauta..." : "Cauta"}
      </button>

      {error && <p style={{ color: "red" }}>{error}</p>}

      <ul>
        {items.map((item, i) => (
          <li key={i}>
            <strong>{item.tipAct} {item.numar}</strong> — {item.titlu}
            {item.linkHtml && <a href={item.linkHtml} target="_blank"> [Document]</a>}
          </li>
        ))}
      </ul>

      <button onClick={() => handleSearch(page - 1)} disabled={page <= 1 || loading}>
        Anterior
      </button>
      <button onClick={() => handleSearch(page + 1)} disabled={items.length < 10 || loading}>
        Urmator
      </button>
    </div>
  );
}
```

### Streaming Export Component

```typescript
"use client";

import { useRef, useState } from "react";
import { LegislationItem } from "./LegislationBrowser";

type ExportStatus = "idle" | "running" | "done" | "stopped" | "disconnected" | "error";

export function ExportButton({
  tokenKey,
  filters = {},
}: {
  tokenKey: string;
  filters?: Record<string, string>;
}) {
  const [status, setStatus] = useState<ExportStatus>("idle");
  const [fetched, setFetched] = useState(0);
  const [refreshCount, setRefreshCount] = useState(0);
  const itemsRef = useRef<LegislationItem[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const start = async () => {
    itemsRef.current = [];
    setFetched(0);
    setRefreshCount(0);
    setStatus("running");

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tokenKey, ...filters }),
        signal: ctrl.signal,
      });

      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let gotDone = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          setStatus(gotDone ? "done" : "disconnected");
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          const msg = JSON.parse(line);
          if (msg.type === "item") {
            itemsRef.current.push(msg.data);
          } else if (msg.type === "progress") {
            setFetched(msg.fetched);
            setRefreshCount(msg.refreshCount);
          } else if (msg.type === "token_refresh") {
            setRefreshCount(msg.refreshCount);
          } else if (msg.type === "done") {
            gotDone = true;
            setFetched(msg.total);
          } else if (msg.type === "error") {
            setStatus("error");
          }
        }
      }
    } catch (err: any) {
      if (err.name !== "AbortError") setStatus("error");
      else setStatus("stopped");
    }
  };

  const stop = () => {
    abortRef.current?.abort();
  };

  const download = () => {
    const blob = new Blob(
      [JSON.stringify(itemsRef.current, null, 2)],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `legislatie_export_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  return (
    <div>
      {status === "idle" && <button onClick={start}>Incepe extragerea</button>}
      {status === "running" && (
        <>
          <span>Extragere: {fetched} acte | {refreshCount} refresh-uri token</span>
          <button onClick={stop}>Opreste</button>
        </>
      )}
      {(status === "done" || status === "stopped" || status === "disconnected") && (
        <>
          <span>
            {status === "done" && `Complet: ${fetched} acte`}
            {status === "stopped" && `Oprit: ${fetched} acte`}
            {status === "disconnected" && `Deconectat dupa ${fetched} acte (timeout)`}
            {` | ${refreshCount} refresh-uri token`}
          </span>
          <button onClick={download}>Descarca JSON</button>
          <button onClick={start}>Reincepe</button>
        </>
      )}
    </div>
  );
}
```

---

## Using This in a Legal AI Agent

The dataset is well-suited for RAG (Retrieval-Augmented Generation) pipelines:

### Ingestion Pipeline

```
1. Export acts by type/year via /api/export
2. For each act: fetch full text from linkHtml (HTML scraping)
3. Chunk text → embed → store in vector DB (pgvector, Qdrant, etc.)
4. Index metadata: tipAct, numar, emitent, dataVigoare for structured filters
```

### Retrieval Strategy

```typescript
// Hybrid search: vector similarity + metadata filters
const results = await vectorDB.search({
  query: userQuestion,
  filter: {
    tipAct: { $in: ["LEGE", "ORDONANTA DE URGENTA"] },
    dataVigoare: { $gte: "2020-01-01" },
  },
  topK: 5,
});
```

### Version Tracking

The `numar` field is stable across amendments. To track versions of the same act:

```typescript
// Find all versions of Lege 17/1996
const versions = await search({ searchNumar: "17", searchAn: "1996" });
// Sort by dataVigoare to find consolidation history
```

### Recommended Metadata Schema

```typescript
interface ActMetadata {
  tipAct: string;       // Filter by act category
  numar: string;        // Act number — stable identifier
  emitent: string;      // Issuing authority
  dataVigoare: string;  // ISO date — use for temporal filtering
  titlu: string;        // For display and keyword search
  linkHtml: string;     // Source URL for citation
  chunkIndex: number;   // Position within chunked document
  totalChunks: number;
}
```

### Useful Filter Combinations for Legal Domains

| Use case | Filters |
|----------|---------|
| Current tax law | `tipAct=LEGE`, `searchTitlu=fiscal` |
| Emergency regulations | `tipAct=ORDONANTA DE URGENTA` |
| Traffic law | `searchTitlu=rutier` |
| All 2024 legislation | `searchAn=2024` |
| Constitutional acts | `tipAct=LEGE`, `searchTitlu=constitutie` |

---

## Gotchas Summary

| Gotcha | Fix |
|--------|-----|
| Wrong endpoint `/apiws` | Use `/apiws/FreeWebService.svc/SOAP` |
| Unquoted SOAPAction | Wrap value in `'"..."'` |
| `<Action>` in SOAP header | Use empty `<s:Header/>` |
| Page size > 10 ignored | Hard cap is 10; set `RezultatePagina` to 10 |
| Token expiry = HTTP 500 | Detect `<s:Fault>` explicitly, refresh token, retry same page |
| Partial page mid-dataset | Never break on `items.length < PAGE_SIZE`; use 3 consecutive empty pages |
| Browser export timeout | Use curl or a Node.js script for full-dataset exports |
| Download button no-op | `appendChild` + `click` + `removeChild` + `setTimeout(revoke, 5000)` |
| Null fields in XML | Use `i:nil="true"` for empty filter params |
