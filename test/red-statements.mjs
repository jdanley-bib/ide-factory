const PHRASES = [
  /Red required for/,
  /failing test before production code/i,
  /propose a no-red method/i,
  /red-first/i,
  /recorded red failure/i,
  /test checks have a recorded red/i,
];

const REQUIRES_RED = /\b(requires?|must)\b[^.;]*\b(red|failing test)s?\b/i;
const RED_IS_REQUIRED = /\b(red|failing test)s?\b[^.;]*\b(is|are|be|was)\s+required\b/i;
const NEGATED = /\b(no|not|never|nothing|optional|without|neither)\b/i;

function sentences(line) {
  return line.split(/(?<=[.!?])\s+(?=[A-Z`*(])/);
}

/**
 * Lines that state a red or failing test is required. A phrase match always counts. A sentence
 * counts when it names a requirement and a red together and does not negate it.
 * @param {string} text
 * @returns {{ line: number, text: string }[]}
 */
export function findRedRequired(text) {
  const hits = [];
  text.split('\n').forEach((line, index) => {
    const phrase = PHRASES.some((pattern) => pattern.test(line));
    const required = sentences(line).some((sentence) => (
      (REQUIRES_RED.test(sentence) || RED_IS_REQUIRED.test(sentence)) && !NEGATED.test(sentence)
    ));
    if (phrase || required) hits.push({ line: index + 1, text: line.trim() });
  });
  return hits;
}
