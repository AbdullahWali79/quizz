// Shared anti-bias prompt rules & balanced option shuffling for AI-generated MCQs
// Used by both Admin AI Draft Generator and Student BYOK Practice Generator.

export const ANTI_BIAS_MCQ_RULES = `Anti-Pattern & Option Balance Rules (STRICT):
- All 4 options MUST have closely matched word count and detail (within ~2-4 words of each other). NEVER make the correct option noticeably longer, more descriptive, or more detailed than the 3 wrong options.
- NEVER add parenthetical giveaways like "(e.g., ...)", "(such as ...)", "(i.e., ...)", or extra qualifying clauses to only the correct option. Put detailed reasoning only in "explanation".
- Write all 4 options in the exact same grammatical form and specificity so the correct answer cannot be guessed from phrasing or length.
- Distribute "correctIndex" evenly across 0, 1, 2, and 3 across the set (do NOT repeatedly pick option B/1 or C/2).`;

function fisherYatesShuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Strips verbose parenthetical giveaway phrases such as "(e.g., ...)" or "(such as ...)"
 * ONLY from an inflated correct option when distractors do not use them and >= 2 words remain.
 * Preserves legitimate short acronyms like "(CSP)" or "(CSRF)".
 */
export function sanitizeGiveawayOptionText(options, correctIndex) {
  const opts = Array.isArray(options) ? options.map((o) => String(o ?? '').trim()) : [];
  if (opts.length < 2 || correctIndex < 0 || correctIndex >= opts.length) return opts;

  const correctText = opts[correctIndex];
  const distractors = opts.filter((_, idx) => idx !== correctIndex);
  const distractorUsesExample = distractors.some((d) => /\((?:e\.g\.|such as|i\.e\.|for example)\b/i.test(d));
  if (distractorUsesExample) return opts;

  const sortedLens = distractors.map((d) => d.length).sort((a, b) => a - b);
  const medianLen = sortedLens[Math.floor(sortedLens.length / 2)] || 0;
  if (correctText.length <= Math.max(medianLen * 1.45, medianLen + 18)) {
    return opts;
  }

  const stripped = correctText
    .replace(/\s*\((?:e\.g\.|such as|i\.e\.|for example)[^)]*\)\s*/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (stripped && stripped.split(/\s+/).length >= 2 && stripped.length >= 6 && !distractors.includes(stripped)) {
    const next = [...opts];
    next[correctIndex] = stripped;
    return next;
  }
  return opts;
}

/**
 * Builds a balanced target correctIndex sequence across [0..slotCount-1] so that:
 * - A, B, C, D appear equally (every 4 questions covers all 4 letters once)
 * - No two consecutive questions share the same correct option letter (e.g. never B then B)
 */
function buildBalancedSlotSequence(length, slotCount = 4) {
  const slots = [];
  let prevSlot = -1;
  while (slots.length < length) {
    const block = fisherYatesShuffle(Array.from({ length: slotCount }, (_, i) => i));
    if (prevSlot !== -1 && block.length > 1 && block[0] === prevSlot) {
      [block[0], block[1]] = [block[1], block[0]];
    }
    for (const s of block) {
      if (slots.length >= length) break;
      slots.push(s);
      prevSlot = s;
    }
  }
  return slots;
}

/**
 * Cleans giveaway length phrases and places the correct option at balanced, non-repeating
 * positions across A/B/C/D with shuffled distractors.
 */
export function balanceAndShuffleMcqList(questions = []) {
  if (!Array.isArray(questions) || questions.length === 0) return [];
  const targetSlots = buildBalancedSlotSequence(questions.length, 4);

  return questions.map((q, idx) => {
    const rawOpts = Array.isArray(q?.options) ? q.options.map((o) => String(o ?? '').trim()).filter(Boolean) : [];
    if (rawOpts.length < 2) return q;

    const rawIdx = Number.isInteger(Number(q.correctIndex))
      ? Number(q.correctIndex)
      : (Number.isInteger(Number(q.correct)) ? Number(q.correct) : 0);
    const safeIdx = rawIdx >= 0 && rawIdx < rawOpts.length ? rawIdx : 0;

    const cleanedOpts = sanitizeGiveawayOptionText(rawOpts, safeIdx);
    const correctText = cleanedOpts[safeIdx];
    const shuffledDistractors = fisherYatesShuffle(cleanedOpts.filter((_, i) => i !== safeIdx));

    const preferredSlot = targetSlots[idx] % cleanedOpts.length;
    const finalOpts = new Array(cleanedOpts.length);
    finalOpts[preferredSlot] = correctText;
    let dCursor = 0;
    for (let s = 0; s < finalOpts.length; s++) {
      if (s !== preferredSlot) {
        finalOpts[s] = shuffledDistractors[dCursor++];
      }
    }

    const updated = {
      ...q,
      options: finalOpts,
      correctIndex: preferredSlot,
    };
    if (Object.prototype.hasOwnProperty.call(q, 'correct')) {
      updated.correct = preferredSlot;
    }
    return updated;
  });
}

export function shuffleSingleMcqOptions(item) {
  if (!item || !Array.isArray(item.options) || item.options.length < 2) return item;
  const [shuffled] = balanceAndShuffleMcqList([item]);
  // Randomize single slot so repeated single-question calls aren't always index 0
  const opts = shuffled.options;
  const curIdx = shuffled.correctIndex;
  const target = Math.floor(Math.random() * opts.length);
  if (target === curIdx) return shuffled;
  const next = [...opts];
  [next[curIdx], next[target]] = [next[target], next[curIdx]];
  const out = { ...shuffled, options: next, correctIndex: target };
  if (Object.prototype.hasOwnProperty.call(out, 'correct')) out.correct = target;
  return out;
}
