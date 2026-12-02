export function normalize(value) {
  return String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/\b(?:mr|mrs|ms|miss|dr|coach|prof)\b\.?/g, ' ')
    .replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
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

function similarity(guess, phrase) {
  const a = guess.replaceAll(' ', '');
  const b = phrase.replaceAll(' ', '');
  if (b.startsWith(a)) return 90 + a.length / b.length;
  const tokens = guess.split(' ');
  const words = phrase.split(' ');
  let at = 0;
  if (tokens.length > 1 && tokens.every(token => {
    const index = words.findIndex((word, i) => i >= at && word.startsWith(token));
    at = index + 1;
    return index >= 0;
  })) return 88 + a.length / b.length;
  if (words.some(word => word.startsWith(a))) return 86 + a.length / b.length;
  if (a.length >= 4 && b.includes(a)) return 84 + a.length / b.length;
  const candidates = words.length === 1 ? [b] : [b, ...words.filter(word => word.length >= 4)];
  let score = 0;
  for (const target of candidates) {
    const distance = editDistance(a, target);
    const size = Math.max(a.length, target.length);
    const jaro = jaroWinkler(a, target);
    if (distance <= (a.length <= 3 ? 1 : Math.max(1, Math.floor(size * .35))) &&
        (a[0] === target[0] || jaro >= .84) && jaro >= .69) {
      score = Math.max(score, 58 + (1 - distance / size) * 18 + jaro * 6);
    }
    if (a[0] === target[0] && a.length <= target.length && a.length / target.length >= .29 && subsequence(a, target)) {
      score = Math.max(score, 65 + a.length / target.length * 9);
    }
    const key = phonetic(a);
    if (a.length >= 4 && key.length >= 3 && key === phonetic(target) && jaro >= .65) {
      score = Math.max(score, 71 + jaro * 7);
    }
    if (a.length >= 5 && jaro >= .89 && distance <= Math.ceil(size * .4)) score = Math.max(score, 64 + jaro * 10);
  }
  return score;
}

export function matchAnswer(input, answers) {
  const guess = normalize(input);
  if (!guess || guess.length > 100) return null;
  const sorted = answers.map(answer => ({ answer, name: normalize(answer.name), aliases: (answer.aliases ?? []).map(normalize).filter(Boolean) }))
    .sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const exact = sorted.find(item => item.name === guess) ?? sorted.find(item => item.aliases.includes(guess));
  if (exact) return exact.answer;
  if (guess.replaceAll(' ', '').length < 3) return null;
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
