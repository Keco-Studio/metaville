const OTHERS: Record<string, string> = { me: 'them', my: 'their', mine: 'theirs', myself: 'themselves' };
/** What somebody wants, as others would say it: follows "wants to". People write their goals down for themselves. */
export const asTold = (goal: string): string => `${goal.charAt(0).toLowerCase()}${goal.slice(1)}`.replace(/\b(me|my|mine|myself)\b/g, w => OTHERS[w]!);
