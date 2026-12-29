const OTHERS: Record<string, string> = { me: 'them', my: 'their', myself: 'themselves' };
/** What somebody wants, as others would say it: follows "wants to". People write their goals down for themselves. "Mine" is left alone: it may be work, or a place. */
export const asTold = (goal: string): string => `${goal.charAt(0).toLowerCase()}${goal.slice(1)}`.replace(/\b(me|my|myself)\b/g, w => OTHERS[w]!);
