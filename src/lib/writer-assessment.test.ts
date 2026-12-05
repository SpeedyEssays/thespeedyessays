import { expect, it } from "vitest";
import { hasRequiredWriterDocuments } from "./writer-application";
import {
  writerAssessmentStage,
  writerEssayWordCount,
  writerQuizLength,
} from "./writer-assessment";
import {
  gradeWriterQuiz,
  writerQuizQuestions,
} from "./writer-questions.server";

const started = new Date("2026-12-03T10:00:00Z");
const assessment = {
  invitedAt: null,
  quizStartedAt: started,
  quizSubmittedAt: null,
  essayStartedAt: null,
  essaySubmittedAt: null,
  documentsSubmittedAt: null,
  declinedAt: null,
};

it("requires an identity document, a qualification and the three requested sample styles", () => {
  const base = ["identity", "qualification", "apa", "mla"] as const;
  expect(hasRequiredWriterDocuments(base)).toBe(false);
  expect(hasRequiredWriterDocuments([...base, "chicago"])).toBe(true);
  expect(hasRequiredWriterDocuments([...base, "harvard"])).toBe(true);
  expect(
    hasRequiredWriterDocuments([
      "identity",
      "qualification",
      "apa",
      "chicago",
      "harvard",
    ]),
  ).toBe(false);
});

it("provides 20 four-choice questions without returning the answer key", () => {
  const questions = writerQuizQuestions();
  expect(questions).toHaveLength(writerQuizLength);
  for (const question of questions) {
    expect(new Set(question.options).size).toBe(4);
    expect(Object.keys(question)).toEqual(["text", "options"]);
  }
  const answers = [1, 3, 0, 2, 1, 0, 3, 2, 0, 3, 2, 1, 0, 3, 1, 2, 3, 0, 2, 1];
  expect(gradeWriterQuiz(answers)).toBe(20);
  expect(gradeWriterQuiz(answers.map((answer) => (answer + 1) % 4))).toBe(0);
});

it("closes an unsubmitted quiz at the ten-minute cutoff", () => {
  expect(
    writerAssessmentStage(assessment, new Date("2026-12-03T10:09:59Z")),
  ).toBe("quiz");
  expect(
    writerAssessmentStage(assessment, new Date("2026-12-03T10:10:00Z")),
  ).toBe("quiz-closed");
});

it("allows an on-time quiz to lead to an essay with a separate thirty-minute cutoff", () => {
  const quizSubmittedAt = new Date("2026-12-03T10:08:00Z");
  const essayStartedAt = new Date("2026-12-03T10:20:00Z");
  const ready = { ...assessment, quizSubmittedAt };
  const writing = { ...ready, essayStartedAt };
  expect(writerAssessmentStage(ready, essayStartedAt)).toBe("essay-ready");
  expect(writerAssessmentStage(writing, new Date("2026-12-03T10:49:59Z"))).toBe(
    "essay",
  );
  expect(writerAssessmentStage(writing, new Date("2026-12-03T10:50:00Z"))).toBe(
    "essay-closed",
  );
  const essaySubmittedAt = new Date("2026-12-03T10:49:50Z");
  const now = new Date("2026-12-04T10:00:00Z");
  const submitted = { ...writing, essaySubmittedAt };
  expect(writerAssessmentStage(submitted, now)).toBe("documents");
  expect(
    writerAssessmentStage({ ...submitted, documentsSubmittedAt: now }, now),
  ).toBe("review");
});

it("counts contractions and hyphenated words consistently in the essay", () => {
  expect(
    writerEssayWordCount(
      "Well-written work doesn’t need filler.\n\nThat’s six words.",
    ),
  ).toBe(8);
});

it("takes invited writers directly to documents and keeps them under review after submission", () => {
  const invited = { ...assessment, invitedAt: started, quizStartedAt: null };
  const now = new Date("2026-12-03T11:00:00Z");
  expect(writerAssessmentStage(invited, now)).toBe("documents");
  const submitted = { ...invited, documentsSubmittedAt: now };
  expect(writerAssessmentStage(submitted, now)).toBe("review");
  expect(writerAssessmentStage({ ...submitted, declinedAt: now }, now)).toBe(
    "declined",
  );
});
