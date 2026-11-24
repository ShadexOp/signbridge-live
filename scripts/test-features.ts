// Run with: npm run test:features   (pure-logic tests for the classroom features)
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { summarize } from "../lib/summarize";

// ---------- summaries ----------
{
  const lecture = [
    "Today we are going to talk about photosynthesis and how plants make their own food.",
    "okay so",
    "Photosynthesis happens inside the chloroplasts which contain chlorophyll.",
    "Chlorophyll absorbs sunlight and that energy drives the whole process.",
    "The plant takes in carbon dioxide through tiny pores in the leaves.",
    "Water travels up from the roots to the chloroplasts.",
    "Inside the chloroplasts the sunlight energy splits water and builds glucose.",
    "Glucose is the sugar the plant uses for energy and growth.",
    "Oxygen is released as a by product of photosynthesis.",
    "For homework please read chapter four before Thursday.",
    "Remember that chlorophyll is why leaves look green.",
    "Any questions about the chloroplasts before we move on to respiration?",
  ];
  const s = summarize(lecture);
  assert.ok(s.summary.length >= 2 && s.summary.length <= 5, `summary size ${s.summary.length}`);
  assert.ok(s.summary.every((x) => lecture.some((l) => x.includes(l.slice(0, 20))) || x.includes("okay so")), "summary sentences come from the lecture");
  assert.ok(s.keyTerms.includes("chloroplasts") && s.keyTerms.includes("photosynthesis") && s.keyTerms.includes("chlorophyll"), `key terms: ${s.keyTerms}`);
  assert.ok(!s.keyTerms.some((t) => ["that", "the", "and", "okay"].includes(t)), "stop words are not key terms");
  const order = s.summary.map((x) => lecture.findIndex((l) => x.startsWith(l.slice(0, 15)) || l.startsWith(x.slice(0, 15))));
  assert.deepEqual(order, [...order].sort((a, b) => a - b), "summary keeps lecture order");
  assert.deepEqual(summarize(["hello there", "ok"]), { summary: [], keyTerms: [] }, "too little text: no summary");
  assert.deepEqual(summarize([]), { summary: [], keyTerms: [] });
  const long = summarize(Array.from({ length: 12 }, () => "word ".repeat(80)));
  assert.ok(long.summary.every((x) => x.length <= 241), "very long lines are trimmed");
  console.log("summaries + key terms: passed");
}

// ---------- media on disk ----------
for (const l of "abcdefghijklmnopqrstuvwxyz") assert.ok(existsSync(`public/asl/gif/${l}.gif`), `missing public/asl/gif/${l}.gif`);
console.log("26 animated GIFs present: passed");
