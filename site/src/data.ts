import raw from "./data/cases.json";

export type PartId = "parser" | "chunking" | "matching" | "reranking" | "passages" | "prompt" | "sampling" | "evidence";
export type Rates = Partial<Record<PartId, number>>;
export type Case = {
  question: string; accepted: string[]; answer: string; verdict: PartId | null; stage: string | null; kind: string;
  suspects: PartId[] | null; enough: Rates; needed: Rates; before: number; replays: number; seconds: number;
  group: string; truth: PartId[]; rule?: string | null; blamed?: PartId[]; label?: string; why?: string;
};

// The real settings from rag/suspects.py: normal, tested spare, and the fault put in on purpose.
export const PARTS: { id: PartId; stage: string; does: string; now: string; spare: string; fault: string }[] = [
  { id: "parser", stage: "Documents", does: "reads the pages", now: "markdown", spare: "plain text", fault: "drops a third" },
  { id: "chunking", stage: "Documents", does: "cuts pages into passages", now: "sections, 180 words", spare: "windows, 220 words", fault: "windows, 30 words" },
  { id: "matching", stage: "Search", does: "finds likely passages", now: "meaning + keywords", spare: "meaning only", fault: "8-number vectors" },
  { id: "reranking", stage: "Search", does: "sorts them by relevance", now: "reads the passage", spare: "keeps search order", fault: "reads 8 words only" },
  { id: "passages", stage: "Search", does: "decides how many to keep", now: "top 5", spare: "top 8", fault: "top 1" },
  { id: "prompt", stage: "Answer", does: "tells the model the rules", now: "use the passages", spare: "cite the passages", fault: "ignores the passages" },
  { id: "sampling", stage: "Answer", does: "picks each next word", now: "temperature 0.2", spare: "always the likeliest", fault: "temperature 2.0" },
  { id: "evidence", stage: "Guard", does: "refuses without proof", now: "relevance 1 or more", spare: "relevance −2 or more", fault: "relevance 8 or more" },
];

const data = raw as unknown as {
  suspects: Record<PartId, string>; normal: string; cases: Case[]; proof: Record<PartId, { broken: string; fixed: string }>;
};
export const CASES = data.cases;
export const PROOF = data.proof;
export const NORMAL = data.normal;
export const stageOf = (p: PartId) => data.suspects[p];
export const count = (bits: string) => [...bits].filter((b) => b === "1").length;

export const GROUPS = ["One known fault", "Two faults at once", "Mild fault", "The system's own mistake"];
/** The final test: one known fault at a time, questions not used for tuning. */
export const FINAL = (() => {
  const all = CASES.filter((c) => c.group === GROUPS[0]), right = (k: "stage" | "rule") => all.filter((c) => c[k] === stageOf(c.truth[0])).length;
  return { of: all.length, ours: right("stage"), rule: right("rule") };
})();
export const named = (c: Case): PartId[] => c.blamed ?? c.suspects ?? [];

export type Mark = "ok" | "some" | "no";
export function outcome(c: Case): [Mark, string] {
  const n = named(c);
  if (c.group === GROUPS[3]) return !c.verdict ? ["some", "Not sure"] : c.stage === c.label ? ["ok", "Agrees with the label"] : ["no", `The label says ${c.label}`];
  if (!n.length) return ["some", "Not sure"];
  if (c.group === GROUPS[1]) return n.some((x) => !c.truth.includes(x)) ? ["no", "Blamed a healthy part"] : n.length === c.truth.length ? ["ok", "Found both faults"] : ["some", "Found one of two faults"];
  if (n.length === 1) return n[0] === c.truth[0] ? ["ok", "Found the broken part"] : ["no", "Named the wrong part"];
  return n.includes(c.truth[0]) ? ["some", `The broken part is among ${n.length} level suspects`] : ["no", "Named the wrong parts"];
}

/** The recorded case the scroll story follows. Two swaps fix it, so the second question has to decide. */
export const STORY = CASES.find((c) => c.question === "Which HTTPX transport returns fake responses for tests?" && c.truth[0] === "reranking")!;

export const REPO = "https://github.com/rupesh1285/rag-fault-localization";
