import { NextRequest } from "next/server";

const SOAP_ENDPOINT = "http://legislatie.just.ro/apiws/FreeWebService.svc/SOAP";
const PAGE_SIZE = 10;

// After a token refresh, wait this long before retrying (let the server settle)
const REFRESH_PAUSE_MS = 300;
// How many consecutive pages with NO data (after successful refresh) signal true end-of-dataset
const MAX_CONSECUTIVE_EMPTY_PAGES = 3;

class TokenExpiredError extends Error {
  constructor() {
    super("TOKEN INVALID SAU EXPIRAT");
    this.name = "TokenExpiredError";
  }
}

function nilAttr(v: string | null | undefined) {
  return !v ? `i:nil="true"` : ``;
}
function xmlValue(v: string | null | undefined) {
  if (!v) return ``;
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function refreshToken(): Promise<string> {
  const body = `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Header/><s:Body><GetToken xmlns="http://tempuri.org/" /></s:Body></s:Envelope>`;
  const res = await fetch(SOAP_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "text/xml; charset=utf-8",
      SOAPAction: '"http://tempuri.org/IFreeWebService/GetToken"',
      "User-Agent": "Mozilla/5.0",
    },
    body,
  });
  const text = await res.text();
  const match = text.match(/<GetTokenResult>([\s\S]*?)<\/GetTokenResult>/);
  if (!match) throw new Error("Failed to refresh token — unexpected response from GetToken");
  return match[1].trim();
}

async function fetchPage(
  tokenKey: string,
  page: number,
  filters: { searchAn?: string; searchNumar?: string; searchTitlu?: string; searchText?: string }
) {
  const body = `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Header/><s:Body><Search xmlns="http://tempuri.org/"><SearchModel xmlns:d4p1="http://schemas.datacontract.org/2004/07/FreeWebService" xmlns:i="http://www.w3.org/2001/XMLSchema-instance"><d4p1:NumarPagina>${page}</d4p1:NumarPagina><d4p1:RezultatePagina>${PAGE_SIZE}</d4p1:RezultatePagina><d4p1:SearchAn ${nilAttr(filters.searchAn)}>${xmlValue(filters.searchAn)}</d4p1:SearchAn><d4p1:SearchNumar ${nilAttr(filters.searchNumar)}>${xmlValue(filters.searchNumar)}</d4p1:SearchNumar><d4p1:SearchText ${nilAttr(filters.searchText)}>${xmlValue(filters.searchText)}</d4p1:SearchText><d4p1:SearchTitlu ${nilAttr(filters.searchTitlu)}>${xmlValue(filters.searchTitlu)}</d4p1:SearchTitlu></SearchModel><tokenKey>${xmlValue(tokenKey)}</tokenKey></Search></s:Body></s:Envelope>`;

  const res = await fetch(SOAP_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "text/xml; charset=utf-8",
      SOAPAction: '"http://tempuri.org/IFreeWebService/Search"',
      "User-Agent": "Mozilla/5.0",
    },
    body,
  });

  const text = await res.text();

  // Detect SOAP fault — the server returns HTTP 500 + fault XML when token is expired
  if (text.includes("TOKEN INVALID") || text.includes("TokenInvalidException") || text.includes("<s:Fault>")) {
    throw new TokenExpiredError();
  }

  const legiMatches = [...text.matchAll(/<a:Legi>([\s\S]*?)<\/a:Legi>/g)];
  return legiMatches.map((match) => {
    const block = match[1];
    const extract = (tag: string) => {
      const m = block.match(new RegExp(`<a:${tag}[^>]*>([\\s\\S]*?)<\\/a:${tag}>`));
      return m ? m[1].trim() : "";
    };
    return {
      dataVigoare: extract("DataVigoare"),
      emitent: extract("Emitent"),
      numar: extract("Numar"),
      publicatie: extract("Publicatie"),
      text: extract("Text"),
      tipAct: extract("TipAct"),
      titlu: extract("Titlu"),
      linkHtml: extract("LinkHtml"),
    };
  });
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { tokenKey: initialToken, searchAn, searchNumar, searchTitlu, searchText } = body;

  if (!initialToken) {
    return new Response(JSON.stringify({ error: "tokenKey is required" }), { status: 400 });
  }

  const filters = { searchAn, searchNumar, searchTitlu, searchText };
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let page = 1;
      let totalFetched = 0;
      let currentToken = initialToken;
      let totalRefreshes = 0;
      let consecutiveEmptyPages = 0;

      const send = (obj: object) =>
        controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));

      try {
        while (true) {
          let items: Awaited<ReturnType<typeof fetchPage>> = [];

          // ── Fetch with automatic token-refresh on SOAP fault ──────────────
          while (true) {
            try {
              items = await fetchPage(currentToken, page, filters);
              break; // success — exit retry loop
            } catch (err) {
              if (err instanceof TokenExpiredError) {
                totalRefreshes++;
                send({ type: "token_refresh", page, refreshCount: totalRefreshes });
                await sleep(REFRESH_PAUSE_MS);
                currentToken = await refreshToken();
                // loop back and retry the same page with the new token
              } else {
                throw err; // unexpected error — bubble up
              }
            }
          }

          // ── Handle empty (but valid) page ─────────────────────────────────
          if (items.length === 0) {
            consecutiveEmptyPages++;
            send({ type: "empty_page", page, consecutiveEmptyPages });

            if (consecutiveEmptyPages >= MAX_CONSECUTIVE_EMPTY_PAGES) {
              break; // true end of dataset
            }
            page++;
            continue;
          }

          consecutiveEmptyPages = 0;

          for (const item of items) {
            send({ type: "item", data: item });
            totalFetched++;
          }

          send({ type: "progress", page, fetched: totalFetched, refreshCount: totalRefreshes });

          // Do NOT break on partial pages — the API sometimes returns fewer than
          // PAGE_SIZE items mid-dataset (confirmed at page 673 with 9 items, followed
          // by pages 674-24780 with 10 items each). End-of-data is detected solely
          // by MAX_CONSECUTIVE_EMPTY_PAGES consecutive zero-result pages above.
          page++;
        }

        send({ type: "done", total: totalFetched, refreshCount: totalRefreshes });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown error";
        send({ type: "error", message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Transfer-Encoding": "chunked",
      "X-Accel-Buffering": "no",
    },
  });
}
