import { containsHan } from "./pinyin.js";
import type {
  IndexedNote,
  MatchRange,
  MatchType,
  QuickSearchConfig,
  SearchResultItem
} from "./types.js";

interface TermMatch {
  score: number;
  matchType: MatchType;
  indices: number[];
}

interface DpState {
  score: number;
  indices: number[];
  usedFullPinyin: boolean;
  usedInitial: boolean;
  usedLiteralHan: boolean;
  usedLiteralLatin: boolean;
}

const WORD_BOUNDARY_RE = /[\s\-_/.:()[\]{}【】（）「」《》、，,;；]/;
const LATIN_RE = /[a-z]/;

function isWordBoundary(title: string, idx: number): boolean {
  if (idx <= 0) {
    return true;
  }
  const prev = title[idx - 1] ?? "";
  const curr = title[idx] ?? "";
  if (WORD_BOUNDARY_RE.test(prev)) {
    return true;
  }
  // CamelCase boundary: lower -> upper
  if (/[a-z]/.test(prev) && /[A-Z]/.test(curr)) {
    return true;
  }
  return false;
}

export function mergeIndicesToRanges(indices: number[]): MatchRange[] {
  if (indices.length === 0) {
    return [];
  }
  const sorted = Array.from(new Set(indices)).sort((a, b) => a - b);
  const ranges: MatchRange[] = [];
  let start = sorted[0]!;
  let prev = start;

  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i]!;
    if (curr === prev + 1) {
      prev = curr;
    } else {
      ranges.push({ start, end: prev + 1 });
      start = curr;
      prev = curr;
    }
  }
  ranges.push({ start, end: prev + 1 });
  return ranges;
}

function classifyPinyinMatchType(
  state: DpState,
  isContiguous: boolean,
  isExactWholeTitle: boolean
): MatchType {
  if (!isContiguous) {
    return "fuzzy";
  }
  if (state.usedLiteralHan && (state.usedFullPinyin || state.usedInitial || state.usedLiteralLatin)) {
    return "mixed";
  }
  if (state.usedLiteralLatin && (state.usedFullPinyin || state.usedInitial)) {
    return "mixed";
  }
  if (state.usedFullPinyin && state.usedInitial) {
    return "mixed";
  }
  if (state.usedFullPinyin) {
    return isExactWholeTitle ? "full-pinyin" : "full-pinyin";
  }
  if (state.usedInitial) {
    return "initials";
  }
  return "substring";
}

function matchLiteral(note: IndexedNote, termLower: string): TermMatch | null {
  const titleLower = note.titleLower;
  const idx = titleLower.indexOf(termLower);
  if (idx === -1) {
    return null;
  }
  const indices: number[] = [];
  for (let i = 0; i < termLower.length; i++) {
    indices.push(idx + i);
  }

  if (titleLower === termLower) {
    return { score: 10000, matchType: "exact", indices };
  }
  if (idx === 0) {
    const coverage = termLower.length / Math.max(1, titleLower.length);
    return {
      score: 8500 + coverage * 500,
      matchType: "prefix",
      indices
    };
  }
  const boundaryBonus = isWordBoundary(note.title, idx) ? 280 : 0;
  const coverage = termLower.length / Math.max(1, titleLower.length);
  return {
    score: 7000 + boundaryBonus + coverage * 350 - idx * 8,
    matchType: "substring",
    indices
  };
}

function runContiguousFrom(
  note: IndexedNote,
  termLower: string,
  startPos: number,
  allowFullPinyin: boolean,
  allowInitials: boolean
): DpState | null {
  const tokens = note.tokens;
  const n = tokens.length;
  const m = termLower.length;
  const memo = new Map<number, DpState | null>();

  const dfs = (pos: number, qi: number, fullCount: number): DpState | null => {
    if (qi === m) {
      return {
        score: 0,
        indices: [],
        usedFullPinyin: false,
        usedInitial: false,
        usedLiteralHan: false,
        usedLiteralLatin: false
      };
    }
    if (pos >= n) {
      return null;
    }
    const key = pos * (m + 1) * 2 + qi * 2 + (fullCount > 0 ? 1 : 0);
    if (memo.has(key)) {
      return memo.get(key) ?? null;
    }

    const tok = tokens[pos]!;
    let best: DpState | null = null;

    const consider = (candidate: DpState | null) => {
      if (!candidate) {
        return;
      }
      if (!best || candidate.score > best.score) {
        best = candidate;
      }
    };

    // 1. Direct literal character match
    if (tok.lower === termLower[qi]) {
      const next = dfs(pos + 1, qi + 1, fullCount);
      if (next) {
        consider({
          score: next.score + 120,
          indices: [tok.index, ...next.indices],
          usedFullPinyin: next.usedFullPinyin,
          usedInitial: next.usedInitial,
          usedLiteralHan: next.usedLiteralHan || tok.isHan,
          usedLiteralLatin: next.usedLiteralLatin || (!tok.isHan && LATIN_RE.test(tok.lower))
        });
      }
    }

    // 2. Han pinyin transitions
    if (tok.isHan) {
      if (allowFullPinyin) {
        const remaining = termLower.slice(qi);
        for (let rIdx = 0; rIdx < tok.pinyins.length; rIdx++) {
          const py = tok.pinyins[rIdx]!;
          const readingBonus = rIdx === 0 ? 15 : 0; // contextual primary reading slight preference

          // Full syllable consumption
          if (remaining.startsWith(py)) {
            const next = dfs(pos + 1, qi + py.length, fullCount + 1);
            if (next) {
              consider({
                score: next.score + 110 + py.length * 10 + readingBonus,
                indices: [tok.index, ...next.indices],
                usedFullPinyin: true,
                usedInitial: next.usedInitial,
                usedLiteralHan: next.usedLiteralHan,
                usedLiteralLatin: next.usedLiteralLatin
              });
            }
          } else if (
            remaining.length < py.length &&
            py.startsWith(remaining) &&
            (remaining.length >= 2 || fullCount > 0 || allowInitials)
          ) {
            // Partial syllable match at the very end of the query (e.g. "weix" -> "wei" + "x...")
            consider({
              score: 90 + remaining.length * 10 + readingBonus,
              indices: [tok.index],
              usedFullPinyin: true,
              usedInitial: false,
              usedLiteralHan: false,
              usedLiteralLatin: false
            });
          }
        }
      }

      if (allowInitials) {
        const qch = termLower[qi]!;
        const iniIdx = tok.initials.indexOf(qch);
        if (iniIdx !== -1) {
          const next = dfs(pos + 1, qi + 1, fullCount);
          if (next) {
            const primaryBonus = iniIdx === 0 ? 10 : 0;
            consider({
              score: next.score + 85 + primaryBonus,
              indices: [tok.index, ...next.indices],
              usedFullPinyin: next.usedFullPinyin,
              usedInitial: true,
              usedLiteralHan: next.usedLiteralHan,
              usedLiteralLatin: next.usedLiteralLatin
            });
          }
        }
      }
    }

    memo.set(key, best);
    return best;
  };

  return dfs(startPos, 0, 0);
}

function matchContiguousPinyin(
  note: IndexedNote,
  termLower: string,
  allowFullPinyin: boolean,
  allowInitials: boolean
): TermMatch | null {
  if (!allowFullPinyin && !allowInitials) {
    return null;
  }

  let bestMatch: TermMatch | null = null;
  const n = note.tokens.length;

  for (let start = 0; start < n; start++) {
    const state = runContiguousFrom(note, termLower, start, allowFullPinyin, allowInitials);
    if (!state || state.indices.length === 0) {
      continue;
    }

    const wholeTitleMatched = start === 0 && state.indices.length === n;
    const matchType = classifyPinyinMatchType(state, true, wholeTitleMatched);

    let baseScore: number;
    if (wholeTitleMatched && matchType === "full-pinyin") {
      baseScore = 8000;
    } else if (matchType === "full-pinyin") {
      baseScore = 6600;
    } else if (matchType === "mixed") {
      baseScore = 6300;
    } else {
      baseScore = 6000;
    }

    const startBonus = start === 0 ? 450 : isWordBoundary(note.title, start) ? 220 : 0;
    const coverage = state.indices.length / Math.max(1, n);
    const totalScore = baseScore + startBonus + coverage * 350 + state.score * 0.25 - start * 10;

    if (!bestMatch || totalScore > bestMatch.score) {
      bestMatch = {
        score: totalScore,
        matchType,
        indices: state.indices
      };
    }
  }

  return bestMatch;
}

function matchFuzzy(
  note: IndexedNote,
  termLower: string,
  allowFullPinyin: boolean,
  allowInitials: boolean
): TermMatch | null {
  const tokens = note.tokens;
  const n = tokens.length;
  const m = termLower.length;

  // Limit DP size defensively for abnormally huge titles.
  if (n === 0 || m === 0 || m > 64) {
    return null;
  }

  const maxPos = Math.min(n, 256);
  const memo = new Map<number, DpState | null>();

  const dfs = (pos: number, qi: number, prevMatched: boolean, fullCount: number): DpState | null => {
    if (qi === m) {
      return {
        score: 0,
        indices: [],
        usedFullPinyin: false,
        usedInitial: false,
        usedLiteralHan: false,
        usedLiteralLatin: false
      };
    }
    if (pos >= maxPos) {
      return null;
    }
    // Pruning: if remaining tokens cannot possibly cover remaining characters (only when no pinyin expansion)
    if (!allowFullPinyin && maxPos - pos < m - qi) {
      return null;
    }

    const key = ((pos * (m + 1) + qi) * 2 + (prevMatched ? 1 : 0)) * 2 + (fullCount > 0 ? 1 : 0);
    if (memo.has(key)) {
      return memo.get(key) ?? null;
    }

    let best: DpState | null = null;
    const consider = (candidate: DpState | null) => {
      if (!candidate) {
        return;
      }
      if (!best || candidate.score > best.score) {
        best = candidate;
      }
    };

    const tok = tokens[pos]!;
    const contiguousBonus = prevMatched ? 45 : 0;
    const boundaryBonus = isWordBoundary(note.title, pos) ? 35 : 0;

    // Option A: match token literally
    if (tok.lower === termLower[qi]) {
      const next = dfs(pos + 1, qi + 1, true, fullCount);
      if (next) {
        consider({
          score: next.score + 110 + contiguousBonus + boundaryBonus,
          indices: [tok.index, ...next.indices],
          usedFullPinyin: next.usedFullPinyin,
          usedInitial: next.usedInitial,
          usedLiteralHan: next.usedLiteralHan || tok.isHan,
          usedLiteralLatin: next.usedLiteralLatin || (!tok.isHan && LATIN_RE.test(tok.lower))
        });
      }
    }

    // Option B: match Han token via pinyin / initial
    if (tok.isHan) {
      if (allowFullPinyin) {
        const remaining = termLower.slice(qi);
        for (let rIdx = 0; rIdx < tok.pinyins.length; rIdx++) {
          const py = tok.pinyins[rIdx]!;
          const readingBonus = rIdx === 0 ? 12 : 0;
          if (remaining.startsWith(py)) {
            const next = dfs(pos + 1, qi + py.length, true, fullCount + 1);
            if (next) {
              consider({
                score: next.score + 100 + py.length * 8 + contiguousBonus + boundaryBonus + readingBonus,
                indices: [tok.index, ...next.indices],
                usedFullPinyin: true,
                usedInitial: next.usedInitial,
                usedLiteralHan: next.usedLiteralHan,
                usedLiteralLatin: next.usedLiteralLatin
              });
            }
          } else if (
            remaining.length < py.length &&
            py.startsWith(remaining) &&
            (remaining.length >= 2 || fullCount > 0 || allowInitials)
          ) {
            consider({
              score: 80 + remaining.length * 8 + contiguousBonus + boundaryBonus + readingBonus,
              indices: [tok.index],
              usedFullPinyin: true,
              usedInitial: false,
              usedLiteralHan: false,
              usedLiteralLatin: false
            });
          }
        }
      }

      if (allowInitials) {
        const iniIdx = tok.initials.indexOf(termLower[qi]!);
        if (iniIdx !== -1) {
          const next = dfs(pos + 1, qi + 1, true, fullCount);
          if (next) {
            const primaryBonus = iniIdx === 0 ? 8 : 0;
            consider({
              score: next.score + 80 + contiguousBonus + boundaryBonus + primaryBonus,
              indices: [tok.index, ...next.indices],
              usedFullPinyin: next.usedFullPinyin,
              usedInitial: true,
              usedLiteralHan: next.usedLiteralHan,
              usedLiteralLatin: next.usedLiteralLatin
            });
          }
        }
      }
    }

    // Option C: skip current token (with gap penalty)
    const skipped = dfs(pos + 1, qi, false, fullCount);
    if (skipped) {
      const gapPenalty = qi > 0 ? 12 : 4;
      consider({
        ...skipped,
        score: skipped.score - gapPenalty
      });
    }

    memo.set(key, best);
    return best;
  };

  const state = dfs(0, 0, false, 0);
  if (!state || state.indices.length === 0) {
    return null;
  }

  const firstIdx = state.indices[0] ?? 0;
  const lastIdx = state.indices[state.indices.length - 1] ?? firstIdx;
  const span = lastIdx - firstIdx + 1;
  const compactness = state.indices.length / Math.max(1, span);
  const coverage = state.indices.length / Math.max(1, n);

  return {
    score: 3200 + state.score + compactness * 350 + coverage * 250 - firstIdx * 8,
    matchType: "fuzzy",
    indices: state.indices
  };
}

function matchSingleTerm(
  note: IndexedNote,
  termLower: string,
  config: QuickSearchConfig
): TermMatch | null {
  if (!termLower) {
    return null;
  }

  // Pass 1: exact / prefix / substring literal match
  const literal = matchLiteral(note, termLower);
  if (literal) {
    return literal;
  }

  const hasHanInQuery = containsHan(termLower);
  const hasLatinInQuery = LATIN_RE.test(termLower);
  const isMixedQuery = hasHanInQuery && hasLatinInQuery;

  const canUsePinyin = note.hasHan && (!isMixedQuery || config.enableMixedSearch);
  const allowFullPinyin = canUsePinyin && config.enableFullPinyin;
  const allowInitials = canUsePinyin && config.enableInitials;

  // Pass 2: contiguous pinyin / initials / mixed match
  if (allowFullPinyin || allowInitials) {
    const contiguous = matchContiguousPinyin(note, termLower, allowFullPinyin, allowInitials);
    if (contiguous) {
      return contiguous;
    }
  }

  // Pass 3: fuzzy non-contiguous match (literal or pinyin)
  if (config.enableFuzzyMatch) {
    return matchFuzzy(note, termLower, allowFullPinyin, allowInitials);
  }

  return null;
}

export function computeRecencyBonus(lastOpenedAt: number | undefined, now: number): number {
  if (!lastOpenedAt || lastOpenedAt <= 0) {
    return 0;
  }
  const ageHours = Math.max(0, (now - lastOpenedAt) / (1000 * 60 * 60));
  // Smooth hyperbolic decay: up to +450 for just-opened notes, ~+225 after 24h, ~+56 after 7 days
  return 450 / (1 + ageHours / 24);
}

export function matchNoteAgainstQuery(
  note: IndexedNote,
  rawQuery: string,
  config: QuickSearchConfig,
  lastOpenedAt?: number,
  now: number = Date.now()
): SearchResultItem | null {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return null;
  }

  const normalizedFull = trimmed.toLowerCase();
  const terms = normalizedFull.split(/\s+/).filter(Boolean);

  let chosen: TermMatch | null = matchSingleTerm(note, normalizedFull, config);

  if (terms.length > 1) {
    const termMatches: TermMatch[] = [];
    let allMatched = true;
    for (const term of terms) {
      const m = matchSingleTerm(note, term, config);
      if (!m) {
        allMatched = false;
        break;
      }
      termMatches.push(m);
    }

    if (allMatched && termMatches.length > 0) {
      const combinedIndices: number[] = [];
      let sumScore = 0;
      let bestType: MatchType = "fuzzy";
      const priority: Record<MatchType, number> = {
        exact: 7,
        prefix: 6,
        substring: 5,
        "full-pinyin": 4,
        mixed: 3,
        initials: 2,
        fuzzy: 1,
        recent: 0
      };
      for (const tm of termMatches) {
        sumScore += tm.score;
        combinedIndices.push(...tm.indices);
        if (priority[tm.matchType] > priority[bestType]) {
          bestType = tm.matchType;
        }
      }
      const uniqueIndices = Array.from(new Set(combinedIndices)).sort((a, b) => a - b);
      const multiScore = sumScore / termMatches.length + Math.min(300, terms.length * 60);

      if (!chosen || multiScore > chosen.score) {
        chosen = {
          score: multiScore,
          matchType: bestType,
          indices: uniqueIndices
        };
      }
    }
  }

  if (!chosen) {
    return null;
  }

  const recencyBonus = computeRecencyBonus(lastOpenedAt, now);
  const archivedPenalty = note.isArchived ? -1200 : 0;
  const lengthTieBreaker = -Math.min(200, note.title.length * 1.5);
  const finalScore = chosen.score + recencyBonus + archivedPenalty + lengthTieBreaker;

  const matchIndices = Array.from(new Set(chosen.indices)).sort((a, b) => a - b);

  return {
    note,
    score: finalScore,
    matchType: chosen.matchType,
    matchIndices,
    matchRanges: config.enableHighlight ? mergeIndicesToRanges(matchIndices) : [],
    lastOpenedAt
  };
}
