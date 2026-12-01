// Shared provider auto-detection and live /models discovery for AI providers.
// Works in both Node.js (server.js) and Browser (aiPracticeClient.js).

export const DEFAULT_MODELS_BY_PROVIDER = {
  gemini: 'gemini-3.8-flash',
  sensenova: 'sensenova-6.8-flash-lite',
  sambanova: 'Meta-Llama-3.3-70B-Instruct',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-sonnet-latest',
};

export const FALLBACK_MODELS_BY_PROVIDER = {
  gemini: ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-3.5-flash', 'gemini-2.5-flash'],
  sensenova: ['sensenova-6.8-flash-lite', 'sensenova-6.7-flash-lite'],
  sambanova: ['Meta-Llama-3.3-70B-Instruct', 'Meta-Llama-3.1-70B-Instruct', 'gpt-oss-120b'],
  openai: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o'],
  anthropic: ['claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest'],
};

const MODEL_CACHE_TTL_MS = 5 * 60 * 1000;
const modelDiscoveryCache = new Map();

function keyFingerprint(apiKey) {
  const s = String(apiKey || '');
  return `${s.slice(0, 6)}:${s.slice(-6)}:${s.length}`;
}

function parseVersionTuple(id) {
  const matches = String(id || '').match(/\d+(?:\.\d+)*/g) || [];
  return matches.map((n) => parseFloat(n) || 0);
}

function compareDescVersionTuples(a, b) {
  const va = parseVersionTuple(a);
  const vb = parseVersionTuple(b);
  const len = Math.max(va.length, vb.length);
  for (let i = 0; i < len; i++) {
    const diff = (vb[i] || 0) - (va[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function detectAiProvider(apiKey, explicitProvider = '') {
  const cleanExplicit = String(explicitProvider || '').toLowerCase().trim();
  if (cleanExplicit && cleanExplicit !== 'auto') return cleanExplicit;
  const k = String(apiKey || '').trim();
  if (!k) return 'gemini';
  if (k.startsWith('sk-ant-')) return 'anthropic';
  if (k.startsWith('AQ.') || k.startsWith('AIza')) return 'gemini';
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)) return 'sambanova';
  if (/^sk-[A-Za-z0-9]{24,42}$/.test(k) && !k.startsWith('sk-proj-') && !k.startsWith('sk-svcacct-')) return 'sensenova';
  if (k.startsWith('sk-')) return 'openai';
  return 'gemini';
}

function rankGeminiModels(models = []) {
  const excluded = /(tts|image|nano-banana|robotics|computer-use|lyria|deep-research|transcribe|antigravity|omni|embedding|gemma|thinking)/i;
  const valid = models
    .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
    .map((m) => String(m.name || '').replace(/^models\//, ''))
    .filter((id) => id && /^gemini-/i.test(id) && !excluded.test(id));

  const scoreModel = (id) => {
    let score = 0;
    if (/flash/i.test(id)) score += 1000;
    if (!/preview|exp/i.test(id)) score += 250;
    if (/lite/i.test(id)) score -= 20;
    if (/gemini-flash-latest/i.test(id)) score += 850;
    const nums = parseVersionTuple(id);
    if (nums[0]) score += nums[0] * 100;
    if (nums[1]) score += nums[1] * 10;
    return score;
  };

  const ranked = [...new Set(valid)].sort((a, b) => scoreModel(b) - scoreModel(a) || compareDescVersionTuples(a, b));
  return ranked;
}

function rankSenseNovaModels(models = []) {
  const valid = models
    .filter((m) => {
      const outs = Array.isArray(m.output_modalities) ? m.output_modalities : null;
      if (outs && !outs.includes('text')) return false;
      const id = String(m.id || '');
      return id && !/vision|image|audio|tts|embed|reasoner|-r\d|-u\d/i.test(id);
    })
    .map((m) => String(m.id || '').trim());

  const scoreModel = (id) => {
    let score = 0;
    if (/flash-lite/i.test(id)) score += 700;
    else if (/flash|turbo|chat/i.test(id)) score += 500;
    if (/sensenova-/i.test(id)) score += 200;
    if (/pro|max|thinking/i.test(id)) score -= 400;
    const nums = parseVersionTuple(id);
    if (nums[0]) score += nums[0] * 100;
    if (nums[1]) score += nums[1] * 10;
    return score;
  };

  return [...new Set(valid)].sort((a, b) => scoreModel(b) - scoreModel(a) || compareDescVersionTuples(a, b));
}

function rankSambaNovaModels(models = []) {
  const valid = models
    .map((m) => String(m.id || '').trim())
    .filter((id) => id && !/whisper|embed|guard|vision|image|audio/i.test(id));

  const scoreModel = (id) => {
    let score = 0;
    if (/Llama-4|Llama-3\.3|70B|Instruct/i.test(id)) score += 300;
    if (/DeepSeek|gpt-oss/i.test(id)) score += 200;
    const nums = parseVersionTuple(id);
    if (nums[0]) score += nums[0] * 20;
    return score;
  };

  return [...new Set(valid)].sort((a, b) => scoreModel(b) - scoreModel(a));
}

function rankOpenAiModels(models = []) {
  const valid = models
    .map((m) => String(m.id || '').trim())
    .filter((id) => /^(gpt-|o\d|chatgpt-)/i.test(id) && !/realtime|audio|transcribe|tts|image|search|instruct/i.test(id));

  const scoreModel = (id) => {
    let score = 0;
    if (/mini/i.test(id)) score += 300;
    if (/gpt-5|gpt-4\.1|gpt-4o/i.test(id)) score += 250;
    if (!/\d{4}-\d{2}/.test(id)) score += 50;
    const nums = parseVersionTuple(id);
    if (nums[0]) score += nums[0] * 30;
    return score;
  };

  return [...new Set(valid)].sort((a, b) => scoreModel(b) - scoreModel(a));
}

function rankAnthropicModels(models = []) {
  const valid = models.map((m) => String(m.id || '').trim()).filter((id) => /^claude-/i.test(id));
  const scoreModel = (id) => {
    let score = 0;
    if (/sonnet/i.test(id)) score += 300;
    if (/haiku/i.test(id)) score += 200;
    const nums = parseVersionTuple(id);
    if (nums[0]) score += nums[0] * 20;
    return score;
  };
  return [...new Set(valid)].sort((a, b) => scoreModel(b) - scoreModel(a));
}

/**
 * Queries the provider's live /models API with the given API key and returns ranked chat/text models.
 * Results are cached in memory for 5 minutes per (provider, keyFingerprint).
 */
export async function discoverLatestModelsForKey(provider, apiKey, { forceRefresh = false } = {}) {
  const cleanProvider = String(provider || 'gemini').toLowerCase().trim();
  const cleanKey = String(apiKey || '').trim();
  const fallbacks = FALLBACK_MODELS_BY_PROVIDER[cleanProvider] || [];
  if (!cleanKey) return { models: fallbacks, discovered: false, latestModel: fallbacks[0] || '' };

  const cacheKey = `${cleanProvider}:${keyFingerprint(cleanKey)}`;
  const cached = modelDiscoveryCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.at < MODEL_CACHE_TTL_MS) {
    return cached.value;
  }

  let ranked = [];
  let discovered = false;
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 6000) : null;
    const signal = controller ? controller.signal : undefined;

    try {
      if (cleanProvider === 'gemini') {
        const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models', {
          headers: { 'x-goog-api-key': cleanKey },
          signal,
        });
        if (res.ok) {
          const data = await res.json();
          ranked = rankGeminiModels(data?.models || []);
          discovered = ranked.length > 0;
        }
      } else if (cleanProvider === 'sensenova' || cleanProvider === 'sambanova' || cleanProvider === 'openai') {
        const listUrls = cleanProvider === 'sensenova'
          ? ['https://token.sensenova.ai/v1/models', 'https://token.sensenova.cn/v1/models']
          : cleanProvider === 'sambanova'
            ? ['https://api.sambanova.ai/v1/models']
            : ['https://api.openai.com/v1/models'];
        for (const listUrl of listUrls) {
          try {
            const res = await fetch(listUrl, {
              headers: { Authorization: `Bearer ${cleanKey}` },
              signal,
            });
            if (res.ok) {
              const data = await res.json();
              const list = Array.isArray(data?.data) ? data.data : (Array.isArray(data) ? data : []);
              if (cleanProvider === 'sensenova') ranked = rankSenseNovaModels(list);
              else if (cleanProvider === 'sambanova') ranked = rankSambaNovaModels(list);
              else ranked = rankOpenAiModels(list);
              discovered = ranked.length > 0;
              if (discovered) break;
            }
          } catch {}
        }
      } else if (cleanProvider === 'anthropic') {
        const res = await fetch('https://api.anthropic.com/v1/models', {
          headers: {
            'x-api-key': cleanKey,
            'anthropic-version': '2023-06-01',
          },
          signal,
        });
        if (res.ok) {
          const data = await res.json();
          ranked = rankAnthropicModels(data?.data || []);
          discovered = ranked.length > 0;
        }
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {}

  const merged = [...new Set([...ranked, ...fallbacks].filter(Boolean))];
  const result = {
    models: merged,
    discovered,
    latestModel: merged[0] || DEFAULT_MODELS_BY_PROVIDER[cleanProvider] || '',
  };
  if (discovered) {
    modelDiscoveryCache.set(cacheKey, { at: Date.now(), value: result });
  }
  return result;
}
