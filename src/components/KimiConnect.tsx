// "Connect Kimi" card - real OAuth device flow (RFC 8628) against
// auth.kimi.com, proxied through the Vite dev server.

import React, { useEffect, useRef, useState } from "react";
import { KeyRound, Link2, CheckCircle2, XCircle, Loader2, Unplug, Copy } from "lucide-react";
import { useStore } from "../lib/store";
import { startDeviceFlow, pollDeviceToken } from "../lib/kimiAuth";
import { relTime } from "../lib/format";

export function KimiConnect() {
  const { state, dispatch } = useStore();
  const conn = state.kimi;
  const pollRef = useRef<number | null>(null);
  const [starting, setStarting] = useState(false);
  const [copied, setCopied] = useState(false);

  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => stopPolling, []);

  const begin = async () => {
    setStarting(true);
    try {
      const d = await startDeviceFlow();
      dispatch({
        type: "kimiFlow",
        patch: {
          status: "pending",
          userCode: d.user_code,
          verificationUri: d.verification_uri_complete ?? d.verification_uri,
          deviceCode: d.device_code,
          interval: d.interval ?? 5,
          expiresAt: Math.floor(Date.now() / 1000) + d.expires_in,
          error: undefined,
        },
      });
    } catch (err) {
      dispatch({
        type: "kimiFlow",
        patch: {
          status: "error",
          error: err instanceof Error ? err.message : String(err),
        },
      });
    } finally {
      setStarting(false);
    }
  };

  // Poll while pending.
  useEffect(() => {
    if (conn.status !== "pending" || !conn.deviceCode) return;
    let interval = Math.max(3, conn.interval ?? 5);
    const deviceCode = conn.deviceCode;

    const tick = async () => {
      if (conn.expiresAt && Date.now() / 1000 > conn.expiresAt) {
        stopPolling();
        dispatch({
          type: "kimiFlow",
          patch: { status: "error", error: "Code expired before authorization. Try again.", deviceCode: undefined },
        });
        return;
      }
      const result = await pollDeviceToken(deviceCode);
      if (result.kind === "authorized") {
        stopPolling();
        dispatch({
          type: "kimiFlow",
          patch: {
            status: "connected",
            connectedAt: Date.now(),
            scope: result.token.scope ?? "kimi-code",
            tokenExpiresAt: result.token.expires_in
              ? Math.floor(Date.now() / 1000) + result.token.expires_in
              : undefined,
            deviceCode: undefined,
            userCode: undefined,
            verificationUri: undefined,
          },
        });
        dispatch({
          type: "addToast",
          toast: {
            id: `toast-kimi-${Date.now()}`,
            title: "Kimi connected",
            body: "OAuth device flow completed. Kimi agents can call the API now.",
            tone: "ok",
          },
        });
      } else if (result.kind === "failed") {
        stopPolling();
        dispatch({ type: "kimiFlow", patch: { status: "error", error: result.reason, deviceCode: undefined } });
      } else if (result.kind === "slow_down") {
        interval += 2; // back off per RFC 8628
      }
    };

    pollRef.current = window.setInterval(tick, interval * 1000);
    return stopPolling;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conn.status, conn.deviceCode]);

  const copyCode = async () => {
    if (!conn.userCode) return;
    try {
      await navigator.clipboard.writeText(conn.userCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  if (conn.status === "connected") {
    return (
      <div className="kimi-conn connected">
        <div className="row">
          <CheckCircle2 size={15} color="var(--st-working)" />
          <b>Kimi connected</b>
          <span className="badge working"><i className="dot" />{conn.scope ?? "oauth"}</span>
        </div>
        <div className="tiny muted">
          Authorized {conn.connectedAt ? relTime(conn.connectedAt) : "recently"}
          {conn.tokenExpiresAt ? " - token renews automatically" : ""}
        </div>
        <button className="btn sm ghost" onClick={() => dispatch({ type: "kimiDisconnect" })}>
          <Unplug size={12} /> Disconnect
        </button>
      </div>
    );
  }

  if (conn.status === "pending") {
    return (
      <div className="kimi-conn pending">
        <div className="row">
          <Loader2 size={15} className="kimi-spin" color="var(--st-awaiting)" />
          <b>Waiting for authorization</b>
        </div>
        <div className="tiny muted">Enter this code at kimi.com to link Meridian:</div>
        <div className="row">
          <span className="kimi-code mono">{conn.userCode}</span>
          <button className="btn sm ghost" onClick={copyCode} title="Copy code">
            <Copy size={12} /> {copied ? "Copied" : "Copy"}
          </button>
        </div>
        {conn.verificationUri && (
          <a className="btn sm primary kimi-open" href={conn.verificationUri} target="_blank" rel="noreferrer">
            <Link2 size={12} /> Open authorization page
          </a>
        )}
        <div className="tiny muted mono">
          {conn.expiresAt ? `expires ${new Date(conn.expiresAt * 1000).toLocaleTimeString("en-US", { hour12: false })}` : ""}
        </div>
      </div>
    );
  }

  return (
    <div className={`kimi-conn${conn.status === "error" ? " error" : ""}`}>
      <div className="row">
        <KeyRound size={15} color="var(--tx-2)" />
        <b>Connect Kimi</b>
      </div>
      <div className="tiny muted">
        Link your Kimi Code membership with OAuth so agents can call the real API.
      </div>
      {conn.status === "error" && (
        <div className="row tiny" style={{ color: "var(--st-blocked)" }}>
          <XCircle size={13} />
          <span className="ellip" title={conn.error}>{conn.error}</span>
        </div>
      )}
      <button className="btn sm primary kimi-open" onClick={begin} disabled={starting}>
        {starting ? "Requesting code..." : "Connect with OAuth"}
      </button>
    </div>
  );
}
