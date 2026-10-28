export type CandidateStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'USED';

export interface StoryCandidate {
  id: string;
  title: string;
  summary: string;
  storyText: string;
  sourceUrl: string | null;
  source: string | null;
  status: CandidateStatus;
  category: string;
  usedAt: string | null;
  createdAt: string;
}
