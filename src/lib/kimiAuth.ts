// Client for the Kimi device-flow OAuth, via the local Vite proxy
// (see vite.config.ts). RFC 8628: request a device code, show the user a
// code + link, poll the token endpoint until they authorize.

export interface DeviceCodeResponse {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete?: string;
  expires_in: number;
  interval?: number;
}

export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  token_type: string;
  expires_in?: number;
  scope?: string;
}

interface OAuthError {
  error?: string;
  error_description?: string;
}

async function post<T>(path: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  });
  const data = (await res.json().catch(() => ({}))) as T & OAuthError;
  if (!res.ok) {
    throw new Error(data.error_description ?? data.error ?? `HTTP ${res.status}`);
  }
  return data;
}

export function startDeviceFlow(): Promise<DeviceCodeResponse> {
  return post<DeviceCodeResponse>("/kimi-oauth/device", {});
}

export type PollResult =
  | { kind: "authorized"; token: TokenResponse }
  | { kind: "pending" }
  | { kind: "slow_down" }
  | { kind: "failed"; reason: string };

export async function pollDeviceToken(deviceCode: string): Promise<PollResult> {
  try {
    const token = await post<TokenResponse>("/kimi-oauth/token", {
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: deviceCode,
    });
    return { kind: "authorized", token };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("authorization_pending")) return { kind: "pending" };
    if (msg.includes("slow_down")) return { kind: "slow_down" };
    return { kind: "failed", reason: msg };
  }
}
