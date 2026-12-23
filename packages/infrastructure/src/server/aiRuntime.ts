export function getGeminiApiKey(): string {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) throw new Error('AI generation is not configured. Set GEMINI_API_KEY on the server.');
  // OAuth access tokens and client secrets cannot be sent to Generative
  // Language. Do not require a particular API-key prefix: Google-managed
  // Gemini keys can use formats other than the legacy AIza prefix.
  if (/^ya29\./.test(apiKey) || /^GOCSPX-/.test(apiKey)) {
    throw new Error('AI generation is misconfigured. GEMINI_API_KEY must be a Gemini Developer API key from Google AI Studio, not an OAuth token or client secret.');
  }
  return apiKey;
}

