import { NextResponse } from "next/server";

// Actual SOAP endpoint (discovered via WSDL at /apiws/FreeWebService.svc?wsdl)
const SOAP_ENDPOINT = "http://legislatie.just.ro/apiws/FreeWebService.svc/SOAP";

export async function GET() {
  const soapBody = `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Header/><s:Body><GetToken xmlns="http://tempuri.org/" /></s:Body></s:Envelope>`;

  try {
    const response = await fetch(SOAP_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "text/xml; charset=utf-8",
        // SOAPAction must be quoted per WS-I Basic Profile
        SOAPAction: '"http://tempuri.org/IFreeWebService/GetToken"',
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

    const match = text.match(/<GetTokenResult>([\s\S]*?)<\/GetTokenResult>/);
    if (!match) {
      return NextResponse.json(
        { error: "Failed to extract token from response", raw: text },
        { status: 500 }
      );
    }

    const token = match[1].trim();
    return NextResponse.json({ token });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
