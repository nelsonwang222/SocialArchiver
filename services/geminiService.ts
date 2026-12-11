import { GoogleGenAI, Type, Schema } from "@google/genai";
import { AnalyzedPost } from "../types";

const responseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    platform: {
      type: Type.STRING,
      description: "The name of the social media platform (e.g., Twitter, Facebook, LinkedIn, Instagram).",
    },
    content: {
      type: Type.STRING,
      description: "A summary or the actual text content extracted from the post link. If exact content cannot be read, provide a descriptive summary of what the link likely contains based on search results.",
    },
    keywords: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "A list of 3-7 relevant keywords or hashtags related to the post content.",
    },
  },
  required: ["platform", "content", "keywords"],
};

// Google retires/renames model IDs regularly, so hardcoding one keeps breaking
// (gemini-2.0-flash-exp -> 2.0-flash -> 3-flash -> 3.1-flash all 404'd eventually).
// Instead, ask the API which models this key can use and pick the newest stable Flash.
// Set GEMINI_MODEL at build time to pin a specific model.
const FALLBACK_MODEL = "gemini-flash-latest";
let cachedModel: string | null = null;

const versionOf = (name: string): number => {
  const m = name.match(/gemini-(\d+(?:\.\d+)?)-/);
  return m ? parseFloat(m[1]) : 0;
};

const resolveModel = async (ai: GoogleGenAI): Promise<string> => {
  const pinned = process.env.GEMINI_MODEL;
  if (pinned) return pinned;
  if (cachedModel) return cachedModel;

  try {
    const names: string[] = [];
    const pager = await ai.models.list({ config: { pageSize: 100, queryBase: true } });
    for await (const model of pager) {
      const actions = model.supportedActions ?? [];
      if (model.name && actions.includes("generateContent")) {
        names.push(model.name.replace(/^models\//, ""));
      }
    }
    const byNewest = (a: string, b: string) => versionOf(b) - versionOf(a);
    // Prefer stable "gemini-X.Y-flash"; fall back to "-flash-preview" variants.
    const stable = names.filter((n) => /^gemini-\d+(\.\d+)?-flash$/.test(n)).sort(byNewest);
    const preview = names.filter((n) => /^gemini-\d+(\.\d+)?-flash-preview$/.test(n)).sort(byNewest);
    cachedModel = stable[0] ?? preview[0] ?? FALLBACK_MODEL;
  } catch (e) {
    console.warn("Could not list Gemini models, using fallback:", e);
    cachedModel = FALLBACK_MODEL;
  }
  return cachedModel;
};

// --- Direct fetch for X / Twitter posts -------------------------------------
// Google Search rarely indexes individual posts, so searching for the post ID
// often ends in "Content unavailable". FxTwitter's public API returns the post
// text directly and allows browser (CORS) requests.
const TWEET_URL = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter|fxtwitter|vxtwitter|fixupx)\.com\/([^/?#]+)\/status(?:es)?\/(\d+)/i;

const fetchTweet = async (url: string): Promise<{ user: string; text: string } | null> => {
  const match = url.match(TWEET_URL);
  if (!match) return null;
  const [, user, id] = match;
  try {
    const res = await fetch(`https://api.fxtwitter.com/${user}/status/${id}`);
    if (!res.ok) return null;
    const data = await res.json();
    const tweet = data?.tweet;
    if (!tweet?.text) return null;
    let text = tweet.text;
    if (tweet.quote?.text) {
      text += `\n\nQuoting @${tweet.quote.author?.screen_name ?? "unknown"}: ${tweet.quote.text}`;
    }
    return { user: `@${tweet.author?.screen_name ?? user}`, text };
  } catch (e) {
    console.warn("FxTwitter fetch failed, falling back to Gemini search:", e);
    return null;
  }
};

const extractKeywords = async (ai: GoogleGenAI, text: string): Promise<string[]> => {
  try {
    const response = await ai.models.generateContent({
      model: await resolveModel(ai),
      contents: `List 3-7 relevant keywords or hashtags for this social media post. Return only a JSON array of strings.\n\n${text}`,
      config: {
        responseMimeType: "application/json",
        responseSchema: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
    });
    const parsed = JSON.parse(response.text ?? "[]");
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch (e) {
    // Keywords are nice-to-have; still return the post text if this fails.
    console.warn("Keyword extraction failed:", e);
    return [];
  }
};

const JSON_INSTRUCTIONS = `Return the result in strictly valid JSON format. Do not use Markdown code blocks. The JSON should follow this structure:
    {
      "platform": "string",
      "user": "string (the post author's @handle, or page/display name if there is no handle; empty string if unknown)",
      "content": "string",
      "keywords": ["string"]
    }`;

// Non-X links (Threads, Instagram, Facebook, LinkedIn, ...).
const buildGenericPrompt = (url: string): string => `Read this social media post: ${url}

TASK:
1. Open the URL directly with the URL context tool. Short/share links (e.g. threads.com/share/...) redirect to the real post; follow them.
2. Identify the platform and the post author.
3. Extract the post's text EXACTLY as written, in its original language. Do not translate or summarise it. If the post quotes or replies to another post, include that text too, labelled.
4. If the page itself can't be read, search the web for the post (author handle plus post ID or URL) and use text from results that clearly refer to this exact post.
5. Only if nothing reliable is found, set content to "Content unavailable". Never invent text.

Put the author in "user" and only the post text in "content".
Also give 3-7 relevant keywords or hashtags.

${JSON_INSTRUCTIONS}`;

// X/Twitter fallback when FxTwitter fails: search by post ID.
const buildTweetSearchPrompt = (url: string): string => {
    const expectedId = url.match(/\d{15,}/)?.[0];
    const userHandle = url.split('/')[3] || 'unknown';

    // 1. Proxy URLs (Best for fresh content metadata)
    const fxtwitter = `fxtwitter.com/${userHandle}/status/${expectedId}`;
    const vxtwitter = `vxtwitter.com/${userHandle}/status/${expectedId}`;

    // 2. Archive URLs (Best for deleted/old content)
    const wayback = `web.archive.org/web/*/twitter.com/${userHandle}/status/${expectedId}`;
    const archiveIs = `archive.is/twitter.com/${userHandle}/status/${expectedId}`;

    return `Analyze the following social media link: ${url}.
    
    TARGET ID: ${expectedId}
    TARGET USER: ${userHandle}
    
    TASK:
    1. **PRIMARY SEARCH**: Search for "${userHandle} ${expectedId}".
       - Also try: "${userHandle}" "${expectedId}" (quoted).
    2. Search Proxy URLs: "${fxtwitter}" and "${vxtwitter}".
    3. Search Archive URLs: "${wayback}" and "${archiveIs}".
    4. **BROAD ID SEARCH**: Search for the ID "${expectedId}" alone.
    
    **CRITICAL EXTRACTION RULES**:
    - **Snippet/Title Match**: If a search result Title or Snippet contains the ID "${expectedId}" (or a close match), TRUST the text associated with it.
    - **External Citations**: If you find the ID in a news article, blog, or secondary site (like "note.com"), EXTRACT the summary of the tweet from that page.
    - **Contextual Verification**: If the search finding mentions the **User** ("${userHandle}") and **Content** related to the ID, EXTRACT IT. 
    - **Generalization**: This applies to ANY user (e.g. politics, tech, crypto). Trust the search result if it links the ID to text.
    - **DO NOT** require the User Handle and ID to be right next to each other in the snippet. As long as they are in the same result context, it is valid.
    
    If you find the content, output it. If absolutely nothing matches the ID, return "Content unavailable".
    
    ${JSON_INSTRUCTIONS}`;
};


const PLATFORMS: [RegExp, string][] = [
  [/(^|\.)threads\.(com|net)$/, "Threads"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.watch)$/, "Facebook"],
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)linkedin\.com$/, "LinkedIn"],
  [/(^|\.)(x|twitter)\.com$/, "X (formerly Twitter)"],
  [/(^|\.)tiktok\.com$/, "TikTok"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"],
  [/(^|\.)reddit\.com$/, "Reddit"],
  [/(^|\.)bsky\.app$/, "Bluesky"],
];

// Best-effort author from the URL itself (share links don't contain one).
const userFromUrl = (url: string): string => {
  const tweet = url.match(TWEET_URL);
  if (tweet) return `@${tweet[1]}`;
  const threads = url.match(/threads\.(?:com|net)\/(@[^/?#]+)/i);
  if (threads) return threads[1];
  const fb = url.match(/facebook\.com\/(?!share\/|permalink|story|photo|watch|groups\/)([^/?#]+)\/posts\//i);
  if (fb) return fb[1];
  return "";
};

const platformFromUrl = (url: string): string => {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return PLATFORMS.find(([re]) => re.test(host))?.[1] ?? "Unknown";
  } catch {
    return "Unknown";
  }
};

// Mark results the user should fill in or check by hand, so the UI can prompt them.
const finalize = (post: AnalyzedPost): AnalyzedPost => {
  const content = post.content.trim();
  const platform = !post.platform || post.platform === "Unknown" ? platformFromUrl(post.originalLink) : post.platform;
  const user = post.user?.trim() || userFromUrl(post.originalLink);
  post = { ...post, user };
  if (!content || /^(content unavailable|could not extract content)\.?$/i.test(content)) {
    return { ...post, platform, content: "", contentStatus: "unavailable" };
  }
  if (/(\.\.\.|…)$/.test(content)) {
    return { ...post, platform, content, contentStatus: "partial" };
  }
  return { ...post, platform, content, contentStatus: "ok" };
};

/** Suggest keywords for text the user pasted in by hand. */
export const suggestKeywords = async (text: string): Promise<string[]> => {
  const apiKey = process.env.API_KEY;
  if (!apiKey) throw new Error("Gemini API Key is missing.");
  return extractKeywords(new GoogleGenAI({ apiKey }), text);
};

export const analyzeLink = async (url: string): Promise<AnalyzedPost> => {
  const apiKey = process.env.API_KEY;
  if (!apiKey) {
    throw new Error("Gemini API Key is missing. Please configure it in the project settings or .env file.");
  }

  const ai = new GoogleGenAI({ apiKey });

  const tweet = await fetchTweet(url);
  if (tweet) {
    return {
      platform: "X (formerly Twitter)",
      user: tweet.user,
      content: tweet.text,
      keywords: await extractKeywords(ai, tweet.text),
      originalLink: url,
      contentStatus: "ok",
    };
  }

  try {
    const prompt = TWEET_URL.test(url) ? buildTweetSearchPrompt(url) : buildGenericPrompt(url);

    const model = await resolveModel(ai);
    console.log(`DEBUG: Using Gemini API via @google/genai. Model: ${model}`);
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        // urlContext lets Google's servers open the page itself (works for sites that
        // block browser/CORS access, e.g. Threads); googleSearch is the backup.
        tools: [{ urlContext: {} }, { googleSearch: {} }],
      },
    });

    let text = response.text;
    console.log("Raw Gemini response:", text); // Debugging

    if (!text) {
      throw new Error("No response from Gemini.");
    }

    // Robust JSON extraction
    const jsonMatch = text.match(/\{[\s\S]*\}/);

    if (jsonMatch) {
      try {
        const jsonString = jsonMatch[0];
        const data = JSON.parse(jsonString);
        return finalize({
          platform: data.platform || "Unknown",
          user: typeof data.user === "string" ? data.user : "",
          content: String(data.content || ""),
          keywords: Array.isArray(data.keywords) ? data.keywords.map(String) : [],
          originalLink: url,
        });
      } catch (e) {
        console.warn("JSON parse failed despite regex match, falling back to raw text:", e);
      }
    }

    // Fallback: Use raw text if JSON extraction fails or regex finds nothing
    return finalize({
      platform: "Unknown",
      user: "",
      content: text, // Return the raw text so user sees what Gemini said
      keywords: [],
      originalLink: url,
    });
  } catch (error: any) {
    console.error("Gemini analysis error:", error);
    // Improve error messaging
    const msg = error.message || "Failed to analyze the link.";
    throw new Error(msg);
  }
};
