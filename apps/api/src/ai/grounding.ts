// Number checks. A language model can state a price that no seller ever listed, so any
// sizeable number, percentage or time span in its text has to exist in the data it was given.

type Found = { value: number; percent: boolean; time: boolean; text: string };

function numbers(text: string): Found[] {
  const pattern = /(?<![\d.])(\d{1,3}(?:[,\u00a0]\d{3})+(?!\d)|\d+(?:\.\d+)?)(\s*k\b)?(\s*%|\s*percent\b)?(\s*-?\s*(?:minute|hour|day|week|month|year)s?\b)?/giu;
  return [...text.matchAll(pattern)].map((match) => ({
    value: Number(match[1].replace(/[,\u00a0]/g, "")) * (match[2] ? 1000 : 1),
    percent: Boolean(match[3]),
    time: Boolean(match[4]),
    text: match[0].trim(),
  }));
}

/** Returns the numbers in `text` that `source` does not support. Small plain counts are ignored. */
export function unsupportedNumbers(text: string, source: string, derived: Iterable<number> = []) {
  const known = numbers(source);
  const values = new Set([...known.map((entry) => entry.value), ...derived]);
  return numbers(text)
    .filter((entry) => {
      if (entry.percent) return !known.some((item) => item.percent && item.value === entry.value);
      if (entry.time) return !known.some((item) => item.time && item.value === entry.value);
      return entry.value >= 100 && !values.has(entry.value);
    })
    .map((entry) => entry.text);
}

/** The text numbers are checked against. Ids are dropped, since their digits are not facts. */
export const groundingSource = (data: unknown) => JSON.stringify(data, (key, value) => (key === "id" ? undefined : value));

export function priceDifferences(prices: number[]) {
  return prices.flatMap((a) => prices.map((b) => Math.abs(a - b)));
}
