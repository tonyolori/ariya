/** Four ways to ask, from a full sentence down to a few words. */
export const SAMPLE_PROMPTS = [
  "something chill in Lekki this Friday, live music, under ₦10k",
  "comedy night in Ikeja this weekend",
  "free tech meetup in Yaba",
  "family day out on Saturday, under ₦5,000",
] as const;

export const searchHref = (query: string) => `/?q=${encodeURIComponent(query)}`;
