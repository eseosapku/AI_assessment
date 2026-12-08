/** After a rating: "I forgot" sends the card to the end, anything else removes it. Returns a new array. */
export function nextQueue(queue: string[], cardId: string, rating: 1 | 2 | 3 | 4): string[] {
  if (!queue.includes(cardId)) return [...queue]
  const rest = queue.filter(id => id !== cardId)
  return rating === 1 ? [...rest, cardId] : rest
}
