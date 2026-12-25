export interface FriendProfile {
  id: string;
  shareToken: string;
  name: string;
  interests: string[];
  hobbies: string[];
  dislikes: string[];
  budgetMin: number | null;
  budgetMax: number | null;
  notes: string | null;
  theme: string;
  currency: string;
  createdAt: string;
}

export interface GiftSuggestion {
  name: string;
  reason: string;
  priceRange: string;
  category: string;
  /** Single emoji that best represents this specific gift (AI-assigned, unique per gift) */
  emoji?: string;
}

/** What a receiver may know about a gift: a hint, never the gift itself */
export interface GiftClue {
  emoji: string;
  tagline: string;
  moodTags: string[];
}

/** One box in the machine; its position in the list is what a grab refers to */
export interface ReceiverGift extends GiftClue {
  grabbed: boolean;
}

export interface ReceiverPick {
  grabIndex: number;
  clue: GiftClue;
}

export interface GiftAnalysisResult {
  suggestions: GiftSuggestion[];
  modelVersion: string;
  cached: boolean;
}
