// Turn Google's long API error text into one clear sentence the student/admin can act on
export function describeGeminiError(messages, key = '') {
  const list = (Array.isArray(messages) ? messages : [messages]).map((m) => String(m || '')).filter(Boolean);
  const all = list.join(' | ');
  if (/high demand|currently experiencing high demand|UNAVAILABLE|HTTP 503/i.test(all)) {
    return 'Gemini servers are temporarily busy right now (high demand). Please wait a few seconds and click Generate again.';
  }
  if (/quota|RESOURCE_EXHAUSTED|rate limit|HTTP 429|Too Many Requests/i.test(all)) {
    return 'The free limit for this key is used up for now. Wait a few minutes (or until tomorrow) and try again, or use another key.';
  }
  if (/no longer available to new users|models\/.*is not found|NOT_FOUND/i.test(all)) {
    return 'Selected Gemini model is unavailable for this key. Switch to gemini-3.8-flash or gemini-flash-latest in Settings -> AI Provider.';
  }
  if (/has not been used in project|is disabled|SERVICE_DISABLED|aiplatform\.googleapis\.com/i.test(all)) {
    return 'The Gemini API is not enabled for this Google project yet. Create/copy an API key at aistudio.google.com/apikey (or enable Generative Language API in Google Cloud) and try again.';
  }
  if (/api key not valid|API_KEY_INVALID|invalid api key|API key expired|ACCESS_TOKEN_TYPE_UNSUPPORTED/i.test(all)) {
    return 'This API key was rejected by Google (wrong, incomplete, or revoked). Copy the full key again from aistudio.google.com/apikey and save it cleanly.';
  }
  if (/billing|PERMISSION_DENIED|HTTP 403/i.test(all)) {
    return 'This key does not have permission to access Gemini. Create a fresh key at aistudio.google.com/apikey (or use a free SambaNova key from cloud.sambanova.ai).';
  }
  if (/location is not supported|User location/i.test(all)) {
    return 'Gemini is not available from this network/location. Try another network, SambaNova Cloud, or OpenAI.';
  }
  if (/Failed to fetch|NetworkError|Network error|ENOTFOUND|timed? ?out/i.test(all)) {
    return 'Could not reach the AI provider. Check the internet connection and try again.';
  }
  return list[0] ? `Gemini error: ${list[0].slice(0, 200)}` : 'Could not reach the Gemini API.';
}
