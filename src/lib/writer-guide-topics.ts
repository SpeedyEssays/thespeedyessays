export const writerGuideTopics = {
  "avoid-plagiarism": "Avoid plagiarism",
  "formatting-styles": "Formatting styles",
  "paper-types": "Types of papers",
  "writing-tips": "Writing tips",
  "research-sources": "Sources for research",
  "time-management": "Time management",
  "writing-practice": "Writing practice",
  "type-faster": "Type faster",
  "computer-skills": "Computer skills",
  "search-effectively": "Search effectively",
  "learn-online": "Learn online",
  "useful-software": "Useful software",
  "presentation-tips": "Presentation tips",
} as const;

export type WriterGuideTopic = keyof typeof writerGuideTopics;

export const writerGuideTopicIds = Object.keys(
  writerGuideTopics,
) as WriterGuideTopic[];
export const defaultWriterGuideTopic: WriterGuideTopic = "avoid-plagiarism";
