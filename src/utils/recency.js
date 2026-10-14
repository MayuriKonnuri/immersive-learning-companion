/**
 * Newest first by a millisecond timestamp (`uploadedAtMs`). Items without a reliable timestamp keep their existing
 * relative order (the backend already returns newest first), so nothing is dropped or reshuffled arbitrarily.
 * Returns a new array; the input collection is never modified or truncated.
 */
export const newestFirst = (items, getTime = (x) => x.uploadedAtMs) =>
  items
    .map((item, index) => ({ item, index, t: Number(getTime(item)) || 0 }))
    .sort((a, b) => b.t - a.t || a.index - b.index)
    .map((x) => x.item)
