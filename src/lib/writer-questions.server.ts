import { randomInt } from "node:crypto";

type Question = {
  text: string;
  options: readonly [string, string, string, string];
  correct: 0 | 1 | 2 | 3;
};

const quiz: readonly Question[] = [
  {
    text: "Students who chose peer review scored higher than those who opted out. What is the strongest claim the study permits?",
    options: [
      "Peer review raised scores among the students who used it.",
      "Participation was associated with higher scores, with self-selection a plausible explanation.",
      "Higher scores made students choose peer review.",
      "The result eliminates prior ability as an explanation.",
    ],
    correct: 1,
  },
  {
    text: "Two studies disagree about remote teamwork. One observed established teams and the other newly formed teams. Which synthesis is most defensible?",
    options: [
      "The findings cancel each other out, so report neither.",
      "Generalize from the study that enrolled more participants.",
      "Describe both findings as proof that remote work has unpredictable effects.",
      "Compare the team contexts and present team familiarity as a possible explanation to investigate.",
    ],
    correct: 3,
  },
  {
    text: "The editor read the draft after the author submitted it. Which revision preserves that sequence and makes both actors clear?",
    options: [
      "After the author submitted the draft, the editor read it.",
      "Having submitted the draft, the editor read it.",
      "The author submitted the draft after the editor read it.",
      "After reading the draft, the author submitted it to the editor.",
    ],
    correct: 0,
  },
  {
    text: "The share of usable survey responses rose from 20% to 25%. Which statement reports both the absolute and relative change correctly?",
    options: [
      "It rose 5% relative to baseline and 25 percentage points.",
      "It rose 25% relative to baseline and 20 percentage points.",
      "It rose 5 percentage points, a 25% increase relative to baseline.",
      "It rose 5 percentage points, a 20% increase relative to baseline.",
    ],
    correct: 2,
  },
  {
    text: "An abstract reports an improvement. The results table shows that it occurred in one subgroup, with little change overall. Which sentence is strongest?",
    options: [
      "The study demonstrates overall improvement across its participants.",
      "The headline improvement was concentrated in one subgroup, with little change across the full sample.",
      "The study cannot support any claim because its abstract is incomplete.",
      "The subgroup improvement should be presented as the expected outcome for every participant.",
    ],
    correct: 1,
  },
  {
    text: "You explain a source’s distinctive argument entirely in your own words. What still belongs in the paragraph?",
    options: [
      "A citation identifying the source of the argument near the paraphrase.",
      "Quotation marks around the whole paraphrase and a bibliography entry.",
      "Only a reference-list entry, since you changed the wording.",
      "Only a citation if you reused one of the author’s examples.",
    ],
    correct: 0,
  },
  {
    text: "An evaluation surveys only customers who renewed and concludes that all original customers were satisfied. What is the main flaw?",
    options: [
      "An opinion survey cannot collect meaningful evidence.",
      "The sample is too large to represent original customers.",
      "The result can be generalized once the confidence interval narrows.",
      "Nonrenewers were excluded, so the sampled group may systematically differ from the target group.",
    ],
    correct: 3,
  },
  {
    text: "A paper calls a service accessible because its homepage loads quickly. What revision most directly improves the claim?",
    options: [
      "Compare load times across more browsers.",
      "Replace accessible with universally usable.",
      "Define what accessibility means in this study and measure whether users can complete key tasks.",
      "Report the median loading speed instead of the mean.",
    ],
    correct: 2,
  },
  {
    text: "Both studies used similar outcome measures. Study A reports a larger estimate but considerably more uncertainty. Which comparison is supported?",
    options: [
      "A has a larger estimated effect, and the precision of both estimates matters when comparing them.",
      "The intervention in A is proven more effective because its estimate is larger.",
      "Study B is wrong because it reported the smaller result.",
      "The effect sizes are equal because their uncertainty differs.",
    ],
    correct: 0,
  },
  {
    text: "A paragraph argues that reminders improve attendance. Which evidence most directly tests that claim?",
    options: [
      "Survey responses from staff who like the reminder system.",
      "Attendance in a different institution before it introduced reminders.",
      "A count of text messages delivered by the system.",
      "Attendance among randomly assigned groups with and without reminders, measured the same way.",
    ],
    correct: 3,
  },
  {
    text: "In one group, 15 of 40 submissions were late. In the other, 3 of 10 were late. Which comparison is correct?",
    options: [
      "The first group had a late rate five times as high.",
      "The second group had a higher rate because its denominator was smaller.",
      "The first group’s late rate was 7.5 percentage points higher.",
      "The late rates differed by 12 percentage points.",
    ],
    correct: 2,
  },
  {
    text: "The instructions require studies published from 2021 onward. A 1998 theory is explained in a 2024 review. What is the most accurate description?",
    options: [
      "The theory originated in 2024 because that is the source date.",
      "A 2024 review discusses a theory first published in 1998.",
      "Cite the 1998 study as a 2024 publication.",
      "Call the review a 2024 experiment that first established the theory.",
    ],
    correct: 1,
  },
  {
    text: "You have a summary of a report and cannot access the original. Which action is most transparent?",
    options: [
      "Cite the source you read and distinguish its account from the original report.",
      "List the original report as the only source and quote the summary as if it came from the report.",
      "Attribute every statement in the summary directly to the original authors.",
      "Remove all citations because the original is unavailable.",
    ],
    correct: 0,
  },
  {
    text: "A source states that the rise may reflect a change in reporting. Which paraphrase preserves its level of certainty?",
    options: [
      "The rise was caused by a reporting change.",
      "The rise proves there was a change in reporting.",
      "Reporting had no effect on the rise.",
      "A reporting change could partly explain the rise.",
    ],
    correct: 3,
  },
  {
    text: "The team told the coordinator that they should revise the schedule. Which revision specifies that the coordinator will make the changes?",
    options: [
      "The team told the coordinator that they should make the revisions.",
      "The team asked the coordinator to revise the schedule.",
      "They told the coordinator to revise their schedule.",
      "The team said revision of the schedule was necessary.",
    ],
    correct: 1,
  },
  {
    text: "The overall completion rate rose although each team’s rate fell. Which explanation should you check first?",
    options: [
      "A rise in the overall rate means one of the team rates was misreported.",
      "The rates must all have been calculated with the same denominator.",
      "The proportions of work handled by the teams may have shifted.",
      "Average team performance must have improved.",
    ],
    correct: 2,
  },
  {
    text: "A paragraph gives three examples of an intervention working and never explains their relevance. What edit most improves the analysis?",
    options: [
      "Add two more examples from the same source.",
      "Move all examples into an appendix and leave the original conclusion as written.",
      "Give each example a separate heading and a longer quotation.",
      "State the paragraph’s claim and explain what the examples establish together and where they fall short.",
    ],
    correct: 3,
  },
  {
    text: "A client asks whether time limits should be extended. Your draft explains the history of testing. What should you change first?",
    options: [
      "Make a recommendation and organize the evidence around the benefits and costs of extending the limit.",
      "Expand the historical background so it fills more of the word count.",
      "End with a question and leave the preceding argument as written.",
      "Add definitions of more testing terms without changing the thesis.",
    ],
    correct: 0,
  },
  {
    text: "A proposal argues for online meetings to reduce travel. Which counterargument most directly tests the proposal’s feasibility?",
    options: [
      "Some employees prefer one brand of laptop to another.",
      "Travel costs used to be lower several years ago.",
      "Some participants lack reliable connectivity, which could exclude them from decisions.",
      "Meeting rooms have different wallpaper.",
    ],
    correct: 2,
  },
  {
    text: "You retain a source’s uncommon five-word phrase because its precise wording matters. What should the reader see?",
    options: [
      "The phrase italicized with the bibliography as its only attribution.",
      "Quotation marks around the phrase and a citation with a locator when available.",
      "The phrase unmarked because five words are too few to quote.",
      "A citation only at the end of the paper.",
    ],
    correct: 1,
  },
];

export function writerQuizQuestions() {
  return quiz.map(({ text, options }) => ({ text, options }));
}

export function gradeWriterQuiz(answers: readonly number[]) {
  return quiz.reduce(
    (score, question, index) =>
      score + Number(answers[index] === question.correct),
    0,
  );
}

const essayPrompts = [
  "A public library can fund either longer evening hours or more digital resources this year. Recommend one investment, explain your criteria, and address the strongest objection.",
  "A small organization is deciding whether to require one shared day in the office. Recommend a policy and explain how you would decide if it is working.",
  "Two credible reports reach different conclusions about a new service. Explain the checks you would make before advising a decision-maker to act.",
  "A team must choose whether to prioritize speed or thorough review for urgent reports. Propose a rule that handles both routine work and exceptions.",
  "A training program has limited time and must choose between more practice sessions and more individual feedback. Recommend an approach and address its main drawback.",
  "A local organization is planning to replace some written instructions with short videos. Recommend where video would help and where written instructions should stay.",
  "A group wants to introduce an anonymous feedback system. Propose an approach that encourages candid comments and gives people a fair way to respond.",
  "A school is considering replacing several large assessments with frequent smaller ones. Make a case for one approach and explain one condition that could change your view.",
];

export function randomWriterEssayPrompt() {
  return essayPrompts[randomInt(essayPrompts.length)];
}
