export function normalize(value, { keepHonorifics = false } = {}) {
  const text = String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const name = keepHonorifics ? text : text.replace(/\b(?:mr|mrs|ms|miss|dr|coach|prof)\b\.?/g, ' ');
  return name.replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

function editDistance(a, b) {
  const table = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) table[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      table[i][j] = Math.min(table[i - 1][j] + 1, table[i][j - 1] + 1, table[i - 1][j - 1] + Number(!same));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        table[i][j] = Math.min(table[i][j], table[i - 2][j - 2] + 1);
      }
    }
  }
  return table[a.length][b.length];
}

function jaroWinkler(a, b) {
  const window = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const used = new Set();
  const matched = [];
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - window); j < Math.min(b.length, i + window + 1); j++) {
      if (a[i] !== b[j] || used.has(j)) continue;
      used.add(j);
      matched.push(a[i]);
      break;
    }
  }
  const n = matched.length;
  if (!n) return 0;
  const sorted = [...used].sort((x, y) => x - y);
  const moved = matched.filter((c, i) => c !== b[sorted[i]]).length / 2;
  const score = (n / a.length + n / b.length + (n - moved) / n) / 3;
  let prefix = 0;
  while (prefix < Math.min(4, a.length, b.length) && a[prefix] === b[prefix]) prefix++;
  return score > .7 ? score + prefix * .1 * (1 - score) : score;
}

function phonetic(value) {
  const key = value.replace(/^(kn|gn|wr)/, m => m[1]).replace(/ph/g, 'f').replace(/ght/g, 't')
    .replace(/c(?=[iey])/g, 's').replace(/dg|j/g, 'j').replace(/[cq]/g, 'k').replace(/z/g, 's')
    .replace(/[aeiouyh]/g, '').replace(/(.)\1+/g, '$1');
  return key;
}

function subsequence(a, b) {
  let i = 0;
  for (const letter of b) if (letter === a[i]) i++;
  return i === a.length;
}

const joiningWords = new Set(['a', 'an', 'and', 'for', 'in', 'of', 'the', 'to']);
const genericGuesses = new Set(['ap', 'club', 'course', 'elementary', 'high school', 'honors', 'middle school', 'revere', 'school', 'teacher', 'team']);
const romanNumbers = new Map([['i', '1'], ['ii', '2'], ['iii', '3'], ['iv', '4'], ['v', '5']]);

function wordSimilarity(guess, target, allowShortPrefix = false) {
  if (guess === target) return 100;
  const guessNumber = romanNumbers.get(guess);
  const targetNumber = romanNumbers.get(target);
  if (guessNumber === target || targetNumber === guess) return 100;
  if (guessNumber && targetNumber) return 0;
  if (target.startsWith(guess) && (allowShortPrefix || guess.length >= 3)) {
    return 90 + guess.length / target.length;
  }
  if (guess.length < 3 || target.length < 3) return 0;
  if (guess.length >= 4 && target.includes(guess)) return 84 + guess.length / target.length;

  const size = Math.max(guess.length, target.length);
  const distance = editDistance(guess, target);
  const jaro = jaroWinkler(guess, target);
  const anchored = guess[0] === target[0];
  const key = phonetic(guess);
  const targetKey = phonetic(target);
  if (key.length >= 3 && key === targetKey) return 81 + jaro * 7;
  if (key.length >= 3 && targetKey.startsWith(key) && key.length * 2 >= targetKey.length) {
    return 75 + key.length / targetKey.length * 6;
  }

  let score = 0;
  if (distance <= Math.max(1, Math.floor(size * .38)) && (anchored || jaro >= .79) && jaro >= .67) {
    score = 58 + (1 - distance / size) * 18 + jaro * 6;
  }
  if (guess.length >= 4 && target.length > guess.length + 1) {
    // A truncated answer can also have a typo near the beginning.
    const prefix = target.slice(0, guess.length);
    if (editDistance(guess, prefix) <= 1 && (anchored || jaroWinkler(guess, prefix) >= .86)) {
      score = Math.max(score, 77 + guess.length / target.length * 6);
    }
  }
  if (anchored && guess.length <= target.length && guess.length / target.length >= .29 && subsequence(guess, target)) {
    score = Math.max(score, 65 + guess.length / target.length * 9);
  }
  if (guess.length >= 5 && jaro >= .89 && distance <= Math.ceil(size * .4)) {
    score = Math.max(score, 64 + jaro * 10);
  }
  return score;
}

function similarity(guess, phrase) {
  const a = guess.replaceAll(' ', '');
  const b = phrase.replaceAll(' ', '');
  const words = phrase.split(' ');
  let score = wordSimilarity(a, b);
  if (words.length === 1) return score;

  for (const word of words) {
    // Prefer an equally good guess at the full answer over an isolated word.
    score = Math.max(score, Math.min(95, wordSimilarity(a, word)));
  }

  const keywords = words.filter(word => !joiningWords.has(word));
  for (const initials of [words, keywords].map(list => list.map(word => word[0]).join(''))) {
    if (initials.length >= 3 && a === initials) return 97;
  }
  const tokens = guess.split(' ').filter(token => !joiningWords.has(token));
  if (tokens.length < 2 || tokens.length > keywords.length) return score;

  const available = new Set(keywords.keys());
  let total = 0;
  for (const token of tokens) {
    let bestIndex = -1;
    let bestScore = 0;
    for (const i of available) {
      const value = wordSimilarity(token, keywords[i], true);
      if (value > bestScore) {
        bestIndex = i;
        bestScore = value;
      }
    }
    if (!bestScore) return score;
    available.delete(bestIndex);
    total += bestScore;
  }
  return Math.max(score, 80 + total / tokens.length * .12 + tokens.length / keywords.length * 3);
}

export function matchAnswer(input, answers) {
  const normalized = normalize(input);
  if (!normalized || normalized.length > 100) return null;
  const guess = normalized.replace(/^(?:(?:i think(?: it(?:s| is))?|my guess is|the answer is|maybe|probably|its|it is)(?: |$))+/, '');
  const sorted = answers.map(answer => ({ answer, name: normalize(answer.name), aliases: (answer.aliases ?? []).map(alias => normalize(alias)).filter(Boolean) }))
    .sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  for (const candidate of new Set([normalized, guess])) {
    const exact = sorted.find(item => item.name === candidate) ?? sorted.find(item => item.aliases.includes(candidate));
    if (exact) return exact.answer;
  }
  const compact = guess.replaceAll(' ', '');
  const exact = sorted.find(item => item.name.replaceAll(' ', '') === compact) ??
    sorted.find(item => item.aliases.some(alias => alias.replaceAll(' ', '') === compact));
  if (exact) return exact.answer;
  if (compact.length < 3 || /^(.)\1+$/.test(compact) || genericGuesses.has(guess)) return null;
  let best = null;
  let bestScore = 0;
  for (const item of sorted) {
    const names = [item.name, ...item.aliases.filter(alias => alias.length >= 4)];
    for (const name of names) {
      const score = similarity(guess, name);
      if (score <= bestScore) continue;
      best = item.answer;
      bestScore = score;
    }
  }
  return best;
}
