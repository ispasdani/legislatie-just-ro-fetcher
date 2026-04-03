import { NextRequest, NextResponse } from "next/server";

// Actual SOAP endpoint (discovered via WSDL at /apiws/FreeWebService.svc?wsdl)
const SOAP_ENDPOINT = "http://legislatie.just.ro/apiws/FreeWebService.svc/SOAP";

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

function nilAttr(value: string | null | undefined) {
  if (!value) return `i:nil="true"`;
  return ``;
}

function xmlValue(value: string | null | undefined) {
  if (!value) return ``;
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  const {
    tokenKey,
    page = 1,
    pageSize = 10, // API hard-caps at 10 regardless of what is sent
    searchAn,
    searchNumar,
    searchTitlu,
    searchText,
  } = body;

  if (!tokenKey) {
    return NextResponse.json({ error: "tokenKey is required" }, { status: 400 });
  }

  const soapBody = `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Header/><s:Body><Search xmlns="http://tempuri.org/"><SearchModel xmlns:d4p1="http://schemas.datacontract.org/2004/07/FreeWebService" xmlns:i="http://www.w3.org/2001/XMLSchema-instance"><d4p1:NumarPagina>${page}</d4p1:NumarPagina><d4p1:RezultatePagina>${pageSize}</d4p1:RezultatePagina><d4p1:SearchAn ${nilAttr(searchAn)}>${xmlValue(searchAn)}</d4p1:SearchAn><d4p1:SearchNumar ${nilAttr(searchNumar)}>${xmlValue(searchNumar)}</d4p1:SearchNumar><d4p1:SearchText ${nilAttr(searchText)}>${xmlValue(searchText)}</d4p1:SearchText><d4p1:SearchTitlu ${nilAttr(searchTitlu)}>${xmlValue(searchTitlu)}</d4p1:SearchTitlu></SearchModel><tokenKey>${xmlValue(tokenKey)}</tokenKey></Search></s:Body></s:Envelope>`;

  try {
    const response = await fetch(SOAP_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "text/xml; charset=utf-8",
        // SOAPAction must be quoted per WS-I Basic Profile
        SOAPAction: '"http://tempuri.org/IFreeWebService/Search"',
        "User-Agent": "Mozilla/5.0",
      },
      body: soapBody,
    });

    const text = await response.text();

    if (!response.ok) {
      return NextResponse.json(
        { error: `SOAP service returned HTTP ${response.status}`, raw: text },
        { status: 500 }
      );
    }

    // Extract Legi items
    const legiMatches = [...text.matchAll(/<a:Legi>([\s\S]*?)<\/a:Legi>/g)];

    const items: LegislationItem[] = legiMatches.map((match) => {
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

    return NextResponse.json({ items, total: items.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
