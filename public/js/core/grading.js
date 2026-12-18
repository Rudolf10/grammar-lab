// Local answer checking. Pure functions, shared by browser and tests.
//
// Strategy:
//  - multiple_choice / choose_form: always graded locally (the answer is one of the options).
//  - gap_fill / correct_mistake: graded locally when the answer matches an accepted
//    answer after normalisation. Otherwise the item is "pending" and is sent to Claude,
//    which decides between correct (valid alternative), typo (flagged but accepted) and wrong.
//  - If Claude is not reachable, `fallbackVerdict` applies a conservative local heuristic.

export const CHOICE_TYPES = new Set(['multiple_choice', 'choose_form']);
export const TEXT_TYPES = new Set(['gap_fill', 'correct_mistake']);

// Unambiguous contractions are expanded so "doesn't" and "does not" compare equal.
// "'s" and "'d" are ambiguous (is/has, had/would) and are left untouched.
const CONTRACTIONS = [
  [/\bwon't\b/g, 'will not'],
  [/\bcan't\b/g, 'cannot'],
  [/\bshan't\b/g, 'shall not'],
  [/\bcan not\b/g, 'cannot'],
  [/n't\b/g, ' not'],
  [/'re\b/g, ' are'],
  [/'ve\b/g, ' have'],
  [/'ll\b/g, ' will'],
  [/\bi'm\b/g, 'i am'],
];

/** Lowercase, unify quotes/spaces, expand contractions, drop final punctuation. */
export function normalize(text) {
  let s = String(text ?? '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc`´]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
  for (const [pattern, replacement] of CONTRACTIONS) s = s.replace(pattern, replacement);
  return s
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/[.!?]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Edit distance where insert, delete, substitute and swapping two adjacent letters
 * each cost 1 (optimal string alignment), so "recieved" is 1 edit from "received".
 */
export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

const INFLECTION_SUFFIXES = ['s', 'es', 'ed', 'd', 'ing', 'n', 'en', 'er', 'est', 'ly'];

/**
 * True if two different words look like two grammatical forms of the same word
 * (ship/ships, test/tested, cut/cutting). Such a difference is a grammar mistake,
 * never a typo, even when the edit distance is tiny.
 */
export function isInflectionPair(a, b) {
  if (a === b) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  for (const suffix of INFLECTION_SUFFIXES) {
    if (long === short + suffix) return true;
    // doubled consonant (ship → shipped, cut → cutting) or y → i (apply → applied)
    if (long === short + short.at(-1) + suffix) return true;
    if (short.endsWith('y') && long === short.slice(0, -1) + 'i' + suffix) return true;
    if (short.endsWith('e') && long === short.slice(0, -1) + suffix) return true;
  }
  return false;
}

/** How many character edits still count as a typo for a word/answer of this length. */
function typoBudget(length) {
  if (length <= 3) return 0;
  if (length <= 8) return 1;
  return 2;
}

/**
 * Conservative local typo detection, used only when Claude cannot adjudicate.
 * Returns the accepted answer the user probably meant, or null.
 */
export function findTypoMatch(userAnswer, acceptedAnswers) {
  const user = normalize(userAnswer);
  if (!user) return null;
  const userWords = user.split(' ');
  for (const accepted of acceptedAnswers) {
    const target = normalize(accepted);
    const targetWords = target.split(' ');
    if (targetWords.length !== userWords.length) continue;
    let ok = true;
    let differing = 0;
    for (let i = 0; i < targetWords.length && ok; i++) {
      const u = userWords[i];
      const t = targetWords[i];
      if (u === t) continue;
      differing++;
      if (isInflectionPair(u, t)) ok = false;
      else if (levenshtein(u, t) > typoBudget(t.length)) ok = false;
    }
    if (ok && differing > 0 && differing <= 2) return accepted;
  }
  return null;
}

/** True if the user's text equals one of the accepted answers after normalisation. */
export function matchesAccepted(userAnswer, acceptedAnswers) {
  const user = normalize(userAnswer);
  return user !== '' && acceptedAnswers.some((a) => normalize(a) === user);
}

/**
 * Grade one item locally.
 * @returns {{id:string, verdict:'correct'|'wrong'|'pending', userAnswer:string, correctAnswer:string,
 *            why:string, whyIt:string, ruleId:string, ruleLabel:string, typoNote:string}}
 */
export function gradeItemLocally(item, userAnswer) {
  const answer = String(userAnswer ?? '').trim();
  const base = {
    id: item.id,
    userAnswer: answer,
    correctAnswer: item.answers[0] ?? '',
    why: item.explanation,
    whyIt: item.explanation_it,
    ruleId: item.rule_id,
    ruleLabel: item.rule_label,
    typoNote: '',
  };
  if (!answer) return { ...base, verdict: 'wrong' };
  if (matchesAccepted(answer, item.answers)) return { ...base, verdict: 'correct', correctAnswer: answer };
  if (CHOICE_TYPES.has(item.type)) return { ...base, verdict: 'wrong' };
  // correct_mistake: the user left the wrong sentence unchanged → certainly wrong
  if (item.type === 'correct_mistake' && normalize(answer) === normalize(item.prompt)) {
    return { ...base, verdict: 'wrong' };
  }
  return { ...base, verdict: 'pending' };
}

/** Local decision for a pending item when Claude is unavailable. */
export function fallbackVerdict(result, item) {
  const typoOf = findTypoMatch(result.userAnswer, item.answers);
  if (typoOf) {
    return {
      ...result,
      verdict: 'typo',
      correctAnswer: typoOf,
      typoNote: `Accepted, but check the spelling: "${result.userAnswer}" → "${typoOf}".`,
    };
  }
  return { ...result, verdict: 'wrong' };
}

/** Grade a whole set locally. Returns results in item order. */
export function gradeSetLocally(items, answers) {
  return items.map((item) => gradeItemLocally(item, answers[item.id]));
}

/** Score: correct and typo both count as right answers. */
export function score(results) {
  const right = results.filter((r) => r.verdict === 'correct' || r.verdict === 'typo').length;
  return { right, total: results.length };
}

/** Distinct rules the learner got wrong, in order of first appearance. */
export function wrongRules(results) {
  const seen = new Map();
  for (const r of results) {
    if (r.verdict === 'wrong' && r.ruleId && !seen.has(r.ruleId)) seen.set(r.ruleId, r.ruleLabel);
  }
  return [...seen].map(([id, label]) => ({ id, label }));
}
