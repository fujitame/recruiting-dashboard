export const DEFAULT_CORS_HEADERS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers":
    "authorization, x-client-info, apikey, content-type",
};

export function jsonResponse(
  body: unknown,
  status = 200,
  corsHeaders: Record<string, string> = DEFAULT_CORS_HEADERS,
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...corsHeaders,
    },
  });
}

export function safeText(value: unknown, max = 6000): string {
  return String(value ?? "").trim().slice(0, max);
}

export function header(headers: any[] | undefined, name: string): string {
  return (
    headers?.find(
      (h: any) =>
        String(h?.name || "").toLowerCase() === name.toLowerCase(),
    )?.value ?? ""
  );
}

export function emailAddress(value: string): string {
  const match = String(value || "").match(/<([^>]+)>/);
  return (match?.[1] ?? value ?? "").trim().toLowerCase();
}

export async function refreshGoogleAccessToken(creds: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<string> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      refresh_token: creds.refreshToken,
      grant_type: "refresh_token",
    }),
  });

  const data = await response.json();

  if (!response.ok || !data.access_token) {
    throw new Error(
      data.error_description ||
        data.error ||
        "Google OAuth refresh failed",
    );
  }

  return data.access_token as string;
}

export async function gmailGet(path: string, token: string) {
  const response = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/" + path,
    {
      headers: {
        Authorization: "Bearer " + token,
      },
    },
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.error?.message || `Gmail API error: ${response.status}`,
    );
  }

  return data;
}
