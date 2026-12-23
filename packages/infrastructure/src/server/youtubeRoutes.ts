import express from "express";
import { YoutubeTranscript } from "youtube-transcript";
import { isAuthTokenError, requireAuthenticatedUser, authErrorStatus } from "./auth";

const requestLimits = new Map<string, { count: number; resetAt: number }>();
const abuseMetrics = { metadataRequests: 0, transcriptRequests: 0, rejectedRequests: 0, rateLimitedRequests: 0 };

function rateLimited(key: string, max: number): boolean {
  const now = Date.now();
  const current = requestLimits.get(key);
  if (!current || current.resetAt <= now) {
    requestLimits.set(key, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  if (current.count >= max) return true;
  current.count += 1;
  return false;
}

export function extractYouTubeId(urlOrId: string): string | null {
  const value = urlOrId.trim();
  if (!value) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(value)) return value;

  try {
    const parsedUrl = new URL(value);
    const host = parsedUrl.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const videoId = parsedUrl.pathname.split("/").filter(Boolean)[0];
      return videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : null;
    }
    if (!["youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com"].includes(host)) {
      return null;
    }

    const watchId = parsedUrl.searchParams.get("v");
    if (watchId && /^[A-Za-z0-9_-]{11}$/.test(watchId)) return watchId;

    const parts = parsedUrl.pathname.split("/").filter(Boolean);
    const markerIndex = parts.findIndex((part) => ["embed", "shorts", "live", "v"].includes(part));
    const videoId = markerIndex >= 0 ? parts[markerIndex + 1] : undefined;
    return videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : null;
  } catch {
    return null;
  }
}

export async function fetchYouTubeMetadata(videoUrl: string) {
  const videoId = extractYouTubeId(videoUrl);
  if (!videoId) throw new Error("Invalid YouTube video URL or ID");

  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const response = await fetch(
    `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`,
    { signal: AbortSignal.timeout(8_000) },
  );
  if (!response.ok) throw new Error("YouTube could not provide video details for this link.");

  const data = await response.json() as {
    title?: string;
    author_name?: string;
    thumbnail_url?: string;
  };
  if (!data.title?.trim()) throw new Error("YouTube did not return a video title for this link.");

  return {
    videoId,
    title: data.title.trim(),
    authorName: data.author_name?.trim() || "YouTube",
    thumbnailUrl: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
}

export async function fetchYouTubeTranscript(videoId: string) {
  let rawSegments: Array<{ startTime: number; endTime: number; text: string }> = [];

  try {
    console.log(`[YouTube Transcript] Layer 1: Attempting youtube-transcript package for ${videoId}`);
    const ytItems = await YoutubeTranscript.fetchTranscript(videoId);
    if (Array.isArray(ytItems) && ytItems.length > 0) {
      ytItems.forEach((item: any) => {
        const text = (item.text || "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\n/g, " ").trim();
        if (!text) return;

        let offsetSec = Number(item.offset) || 0;
        if (offsetSec > 10000) offsetSec = offsetSec / 1000;
        let durationSec = Number(item.duration) || 3;
        if (durationSec > 1000) durationSec = durationSec / 1000;

        rawSegments.push({
          startTime: Math.round(offsetSec * 10) / 10,
          endTime: Math.round((offsetSec + (durationSec > 0 ? durationSec : 3)) * 10) / 10,
          text,
        });
      });
    }
  } catch (err: any) {
    console.warn(`[YouTube Transcript] Layer 1 failed for ${videoId}:`, err.message);
  }

  if (rawSegments.length === 0) {
    try {
      console.log(`[YouTube Transcript] Layer 2: Attempting YouTube InnerTube Android API for ${videoId}`);
      const playerRes = await fetch("https://www.youtube.com/youtubei/v1/player", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "com.google.android.youtube/19.02.39 (Linux; U; Android 11; en_US)",
        },
        body: JSON.stringify({
          videoId,
          context: {
            client: {
              clientName: "ANDROID",
              clientVersion: "19.02.39",
              hl: "en",
              gl: "US",
            },
          },
        }),
      });

      const playerData = await playerRes.json();
      const captionTracks = playerData?.captions?.playerCaptionsTracklistRenderer?.captionTracks;

      if (Array.isArray(captionTracks) && captionTracks.length > 0) {
        let track = captionTracks.find((candidate: any) => candidate.languageCode === "en" || (candidate.vssId && candidate.vssId.includes(".en")));
        if (!track) track = captionTracks[0];

        let trackUrl = track.baseUrl;
        if (trackUrl) {
          if (!trackUrl.includes("fmt=json3")) trackUrl += "&fmt=json3";

          const captionRes = await fetch(trackUrl, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            },
          });

          const captionText = await captionRes.text();
          if (captionText.trim().startsWith("{")) {
            const jsonObj = JSON.parse(captionText);
            if (jsonObj.events && Array.isArray(jsonObj.events)) {
              jsonObj.events.forEach((event: any) => {
                if (!event.segs) return;
                const text = event.segs.map((segment: any) => segment.utf8 || "").join("").replace(/\n/g, " ").trim();
                if (!text) return;
                const startTime = (event.tStartMs || 0) / 1000;
                const duration = (event.dDurationMs || 0) / 1000;
                rawSegments.push({
                  startTime: Math.round(startTime * 10) / 10,
                  endTime: Math.round((startTime + (duration > 0 ? duration : 3)) * 10) / 10,
                  text,
                });
              });
            }
          } else {
            const regex = /<text start="([\d.]+)" (?:dur="([\d.]+)")?[^>]*>([\s\S]*?)<\/text>/gi;
            let match: RegExpExecArray | null;
            while ((match = regex.exec(captionText)) !== null) {
              const startTime = parseFloat(match[1]);
              const duration = match[2] ? parseFloat(match[2]) : 3;
              const text = match[3]
                .replace(/&amp;/g, "&")
                .replace(/&#39;/g, "'")
                .replace(/&quot;/g, '"')
                .replace(/&lt;/g, "<")
                .replace(/&gt;/g, ">")
                .replace(/\n/g, " ")
                .trim();
              if (text) {
                rawSegments.push({
                  startTime: Math.round(startTime * 10) / 10,
                  endTime: Math.round((startTime + duration) * 10) / 10,
                  text,
                });
              }
            }
          }
        }
      }
    } catch (err: any) {
      console.warn(`[YouTube Transcript] Layer 2 failed for ${videoId}:`, err.message);
    }
  }

  if (rawSegments.length === 0) {
    try {
      console.log(`[YouTube Transcript] Layer 3: Attempting HTML page regex scrape for ${videoId}`);
      const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
      const response = await fetch(watchUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });
      const html = await response.text();
      const captionMatch = html.match(/"captionTracks":\s*(\[.*?\])/);
      if (captionMatch) {
        const captionTracks = JSON.parse(captionMatch[1]);
        if (Array.isArray(captionTracks) && captionTracks.length > 0) {
          let track = captionTracks.find((candidate: any) => candidate.languageCode === "en" || (candidate.vssId && candidate.vssId.includes(".en")));
          if (!track) track = captionTracks[0];
          let trackUrl = track.baseUrl;
          if (trackUrl) {
            if (!trackUrl.includes("fmt=json3")) trackUrl += "&fmt=json3";
            const captionRes = await fetch(trackUrl);
            const captionText = await captionRes.text();
            const regex = /<text start="([\d.]+)" (?:dur="([\d.]+)")?[^>]*>([\s\S]*?)<\/text>/gi;
            let match: RegExpExecArray | null;
            while ((match = regex.exec(captionText)) !== null) {
              const startTime = parseFloat(match[1]);
              const duration = match[2] ? parseFloat(match[2]) : 3;
              const text = match[3]
                .replace(/&amp;/g, "&")
                .replace(/&#39;/g, "'")
                .replace(/&quot;/g, '"')
                .replace(/&lt;/g, "<")
                .replace(/&gt;/g, ">")
                .replace(/\n/g, " ")
                .trim();
              if (text) {
                rawSegments.push({
                  startTime: Math.round(startTime * 10) / 10,
                  endTime: Math.round((startTime + duration) * 10) / 10,
                  text,
                });
              }
            }
          }
        }
      }
    } catch (err: any) {
      console.warn(`[YouTube Transcript] Layer 3 failed for ${videoId}:`, err.message);
    }
  }

  if (rawSegments.length === 0) {
    throw new Error("No subtitle tracks or transcripts could be extracted from this YouTube video.");
  }

  const combinedSegments: Array<{ id: string; startTime: number; endTime: number; text: string }> = [];
  let currentGroup: { startTime: number; endTime: number; texts: string[] } | null = null;

  rawSegments.forEach((seg) => {
    if (!currentGroup) {
      currentGroup = { startTime: seg.startTime, endTime: seg.endTime, texts: [seg.text] };
      return;
    }

    const combinedLength = currentGroup.texts.join(" ").length;
    const timeGap = seg.startTime - currentGroup.endTime;
    if (combinedLength < 85 && timeGap < 2.5) {
      currentGroup.texts.push(seg.text);
      currentGroup.endTime = seg.endTime;
      return;
    }

    combinedSegments.push({
      id: `yt-seg-${combinedSegments.length + 1}`,
      startTime: Math.round(currentGroup.startTime * 10) / 10,
      endTime: Math.round(currentGroup.endTime * 10) / 10,
      text: currentGroup.texts.join(" ").trim(),
    });
    currentGroup = { startTime: seg.startTime, endTime: seg.endTime, texts: [seg.text] };
  });

  if (currentGroup) {
    combinedSegments.push({
      id: `yt-seg-${combinedSegments.length + 1}`,
      startTime: Math.round(currentGroup.startTime * 10) / 10,
      endTime: Math.round(currentGroup.endTime * 10) / 10,
      text: currentGroup.texts.join(" ").trim(),
    });
  }

  return combinedSegments;
}

export async function fetchYouTubeTranscriptWithFallback(input: {
  videoId: string;
  videoTitle?: string;
  videoDuration?: number;
}): Promise<{ transcript: Awaited<ReturnType<typeof fetchYouTubeTranscript>>; source: "youtube" | "ai_fallback" }> {
  // Missing captions must never be replaced with invented narration.
  return { transcript: await fetchYouTubeTranscript(input.videoId), source: 'youtube' };
}

export function registerYouTubeRoutes(app: express.Express) {
  app.get("/api/youtube-metadata", async (req, res) => {
    try {
      const actor = await requireAuthenticatedUser(req);
      abuseMetrics.metadataRequests += 1;
      if (rateLimited(`${actor.uid}:${req.ip}`, 30)) {
        abuseMetrics.rateLimitedRequests += 1;
        console.warn(`[YouTube] Metadata rate limit exceeded for user ${actor.uid}`);
        return res.status(429).json({ error: "YOUTUBE_RATE_LIMITED", message: "Too many YouTube requests. Try again shortly." });
      }
      const videoUrl = String(req.query.videoUrl || "").trim().slice(0, 512);
      if (!videoUrl || !extractYouTubeId(videoUrl)) {
        abuseMetrics.rejectedRequests += 1;
        return res.status(400).json({ error: "INVALID_YOUTUBE_URL", message: "Provide a valid YouTube URL or video ID." });
      }
      const metadata = await fetchYouTubeMetadata(videoUrl);
      return res.json(metadata);
    } catch (err: any) {
      if (isAuthTokenError(err)) return res.status(authErrorStatus(err)).json({ error: "AUTHENTICATION_REQUIRED" });
      return res.status(400).json({ error: err.message || "Could not fetch YouTube video details." });
    }
  });

  app.post("/api/youtube-transcript", async (req, res) => {
    try {
      const actor = await requireAuthenticatedUser(req);
      abuseMetrics.transcriptRequests += 1;
      if (rateLimited(`${actor.uid}:${req.ip}`, 10)) {
        abuseMetrics.rateLimitedRequests += 1;
        console.warn(`[YouTube] Transcript rate limit exceeded for user ${actor.uid}`);
        return res.status(429).json({ error: "YOUTUBE_RATE_LIMITED", message: "Too many transcript requests. Try again shortly." });
      }
      const { videoUrl, videoId, videoTitle, videoDuration } = req.body || {};
      const suppliedId = String(videoId || "").trim();
      const targetId = suppliedId ? extractYouTubeId(suppliedId) : extractYouTubeId(String(videoUrl || "").trim().slice(0, 512));
      if (!targetId) {
        abuseMetrics.rejectedRequests += 1;
        return res.status(400).json({ error: "Invalid YouTube video URL or ID" });
      }
      const duration = Number(videoDuration);
      if (videoDuration !== undefined && (!Number.isFinite(duration) || duration < 0 || duration > 24 * 60 * 60)) {
        abuseMetrics.rejectedRequests += 1;
        return res.status(400).json({ error: "Invalid video duration" });
      }

      console.log(`[YouTube Transcript] Fetching captions for video ID: ${targetId}`);
      const result = await fetchYouTubeTranscriptWithFallback({
        videoId: targetId,
        videoTitle: String(videoTitle || "").slice(0, 300),
        videoDuration: Number.isFinite(duration) ? duration : undefined,
      });
      return res.json({
        success: true,
        transcript: result.transcript,
        source: result.source,
        videoId: targetId,
        ...(result.source === "ai_fallback"
          ? { message: "Generated via Gemini AI because YouTube captions were unavailable on the cloud server." }
          : {}),
      });
    } catch (err: any) {
      if (isAuthTokenError(err)) return res.status(authErrorStatus(err)).json({ error: "AUTHENTICATION_REQUIRED" });
      console.warn(`[YouTube Transcript] Fetch failed for ${req.body.videoUrl || req.body.videoId}:`, err.message);
      return res.status(404).json({
        success: false,
        error: err.message || "Could not fetch YouTube transcript automatically.",
        canUseAi: true,
      });
    }
  });
}
