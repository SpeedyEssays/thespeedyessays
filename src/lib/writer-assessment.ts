export const writerQuizLength = 20;
export const writerQuizPassScore = 15;
export const writerQuizMinutes = 10;
export const writerEssayMinutes = 30;
export const writerEssayWords = 200;
export const writerEssayMaxLength = 6_000;

export const writerAssessmentLabels = {
  intro: "Quiz not started",
  quiz: "Quiz in progress",
  "quiz-closed": "Quiz time expired",
  "essay-ready": "Essay not started",
  essay: "Essay in progress",
  "essay-closed": "Essay time expired",
  documents: "Documents needed",
  review: "Ready for review",
  declined: "Application declined",
  approved: "Approved",
} as const;

export type WriterAssessmentStage = keyof typeof writerAssessmentLabels;

type AssessmentDates = {
  invitedAt: Date | null;
  quizStartedAt: Date | null;
  quizSubmittedAt: Date | null;
  essayStartedAt: Date | null;
  essaySubmittedAt: Date | null;
  documentsSubmittedAt: Date | null;
  declinedAt: Date | null;
};

export function writerAssessmentDeadline(startedAt: Date, minutes: number) {
  return new Date(startedAt.getTime() + minutes * 60_000);
}

export function writerAssessmentStage(
  assessment: AssessmentDates | null,
  now: Date,
): Exclude<WriterAssessmentStage, "approved"> {
  if (!assessment) return "intro";
  if (assessment.declinedAt) return "declined";
  if (assessment.invitedAt || assessment.essaySubmittedAt)
    return assessment.documentsSubmittedAt ? "review" : "documents";
  if (assessment.essayStartedAt) {
    return now >=
      writerAssessmentDeadline(assessment.essayStartedAt, writerEssayMinutes)
      ? "essay-closed"
      : "essay";
  }
  if (assessment.quizSubmittedAt) return "essay-ready";
  if (!assessment.quizStartedAt) return "intro";
  return now >=
    writerAssessmentDeadline(assessment.quizStartedAt, writerQuizMinutes)
    ? "quiz-closed"
    : "quiz";
}

export function writerEssayWordCount(value: string) {
  return value.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}
