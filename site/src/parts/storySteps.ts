import { PARTS, STORY } from "../data";
import { ramp } from "../stage";

/*
 The story as a number line, one unit per step:
 0        the wrong answer
 1 to 8   question one, swap one part (parser is 1, evidence is 8)
 9, 10    question two, swap everything except reranking, then except evidence
 11       the verdict
*/
export const SECOND = PARTS.length + 1;
export const LAST = SECOND + 3;
export const TRUE_PART = PARTS.findIndex((p) => p.id === STORY.verdict);
const order = [0, ...PARTS.map((_, i) => i), TRUE_PART, 7, TRUE_PART, TRUE_PART];

/** Turn of the drum, in plates. It rests on a plate and rolls to the next one early in each step. */
export function turnAt(step: number) {
  const s = Math.min(LAST - 0.001, Math.max(0, step)), i = Math.floor(s);
  const from = order[Math.max(0, i - 1)], to = order[i];
  return from + (to - from) * ramp(s - i, 0, 0.3);
}
