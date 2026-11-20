/**
 * A small extractive summariser: it picks the most informative caption lines and the most repeated terms.
 * It runs locally and costs nothing. It works on English text and is meant for a quick "what was this about?"
 * glance, not as a substitute for the transcript.
 */
const STOP = new Set(`a about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just let like me more most my myself no nor not now of off on once only or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself yourselves
okay ok yeah yes right well going gonna get got going know think thing things really actually basically kind sort lot want see look say said says one two three first next today let's that's it's don't we'll we're i'm you're`.split(/\s+/));

const words = (s: string) => (s.toLowerCase().match(/[a-z][a-z'-]{2,}/g) ?? []).filter((w) => !STOP.has(w));

export interface Summary { summary: string[]; keyTerms: string[] }

export function summarize(lines: string[], opts: { maxSentences?: number; maxTerms?: number } = {}): Summary {
  const clean = lines.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const totalWords = clean.reduce((n, l) => n + l.split(" ").length, 0);
  if (clean.length < 4 || totalWords < 40) return { summary: [], keyTerms: [] }; // too short to say anything useful

  // Fragments of fewer than 4 words ("okay so", "right") are glued to the next line so they aren't judged alone.
  const units: string[] = [];
  for (const l of clean) {
    const last = units[units.length - 1];
    if (last !== undefined && last.split(" ").length < 4) units[units.length - 1] = `${last} ${l}`;
    else units.push(l);
  }

  const freq = new Map<string, number>();
  for (const u of units) for (const w of new Set(words(u))) freq.set(w, (freq.get(w) ?? 0) + 1); // count lines containing a word, so one long rant can't dominate

  const scored = units.map((text, index) => {
    const ws = words(text);
    const score = ws.length ? ws.reduce((s, w) => s + (freq.get(w) ?? 0), 0) / Math.sqrt(ws.length + 4) : 0;
    return { text, index, score: score * (index < 2 ? 1.15 : 1) }; // openings often state the topic
  });

  const n = Math.min(opts.maxSentences ?? 5, Math.max(2, Math.ceil(units.length / 8)));
  const summary = scored
    .filter((s) => s.text.split(" ").length >= 5)
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .sort((a, b) => a.index - b.index) // back into lecture order
    .map((s) => (s.text.length > 240 ? `${s.text.slice(0, 237).trimEnd()}…` : s.text));

  const keyTerms = [...freq.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, opts.maxTerms ?? 8)
    .map(([w]) => w);

  return { summary, keyTerms };
}
