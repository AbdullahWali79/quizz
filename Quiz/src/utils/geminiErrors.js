// Turn Google's long API error text into one clear sentence the student/admin can act on
export function describeGeminiError(messages, key = '') {
  const list = (Array.isArray(messages) ? messages : [messages]).map((m) => String(m || '')).filter(Boolean);
  const all = list.join(' | ');
  const isCloudKey = String(key || '').trim().startsWith('AQ.');
  if (/has not been used in project|is disabled|SERVICE_DISABLED|aiplatform\.googleapis\.com/i.test(all)) {
    return isCloudKey
      ? 'This is a Google Cloud key (starts with "AQ."), and the Vertex AI API is not turned on in its Cloud project. Easiest fix: create a free key that starts with "AIza" at aistudio.google.com/apikey and save it here. (Or enable "Vertex AI API" in that Google Cloud project, with billing, and wait a few minutes.)'
      : "The Gemini API is not enabled for this key's Google project. Create a new key at aistudio.google.com/apikey and save it here.";
  }
  if (/api key not valid|API_KEY_INVALID|invalid api key|API key expired/i.test(all)) {
    return 'This API key is not valid (wrong, deleted or expired). Copy a fresh key from aistudio.google.com/apikey and save it again.';
  }
  if (/quota|RESOURCE_EXHAUSTED|rate limit|HTTP 429|Too Many Requests/i.test(all)) {
    return 'The free limit for this key is used up for now. Wait a few minutes (or until tomorrow) and try again, or use another key.';
  }
  if (/billing|PERMISSION_DENIED|HTTP 403/i.test(all)) {
    return 'This key is not allowed to use Gemini (permission or billing problem in its Google project). Create a key at aistudio.google.com/apikey instead.';
  }
  if (/location is not supported|User location/i.test(all)) {
    return 'Gemini is not available from this network/location. Try another network or an OpenAI key.';
  }
  if (/Failed to fetch|NetworkError|Network error|ENOTFOUND|timed? ?out/i.test(all)) {
    return 'Could not reach Google. Check the internet connection and try again.';
  }
  return list[0] ? `Gemini error: ${list[0].slice(0, 200)}` : 'Could not reach the Gemini API.';
}
