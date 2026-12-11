import { AnalyzedPost } from "../types";

const ACCESS_HELP =
  "Couldn't reach your Google Apps Script. In Apps Script, open Deploy > Manage deployments, " +
  "check 'Who has access' is set to 'Anyone', and that the URL ends in /exec.";

export const saveToSheet = async (post: AnalyzedPost, scriptUrl: string): Promise<void> => {
  if (!scriptUrl) {
    throw new Error("Google Apps Script URL is missing.");
  }
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec\/?$/.test(scriptUrl.trim())) {
    throw new Error("The Script URL should look like https://script.google.com/macros/s/.../exec");
  }

  // Send as text/plain so the browser makes a "simple" request (no CORS preflight,
  // which Apps Script can't answer). Apps Script then redirects to
  // script.googleusercontent.com, which allows cross-origin reads, so we can check
  // the real response instead of assuming success (as the old no-cors mode did).
  let res: Response;
  try {
    res = await fetch(scriptUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(post),
    });
  } catch {
    // A permission error (403 "You need access") comes back without CORS headers,
    // so the browser reports it as a network failure.
    throw new Error(ACCESS_HELP);
  }

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Google Sheet save failed (HTTP ${res.status}). ${ACCESS_HELP}`);
  }

  let reply: any;
  try {
    reply = JSON.parse(text);
  } catch {
    // Apps Script returns an HTML page when the script itself throws.
    const plain = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
    throw new Error(`Your Apps Script returned an error instead of saving: ${plain}`);
  }

  if (reply?.result !== "success") {
    throw new Error(`Your Apps Script reported an error: ${reply?.message ?? JSON.stringify(reply)}`);
  }
};
