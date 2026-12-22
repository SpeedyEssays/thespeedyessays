import type { WriterGuideTopic } from "./writer-guide-topics";

type Resource = { title: string; publisher: string; href: string };
type GuideArticle = {
  introduction: string;
  sections: ReadonlyArray<{ title: string; text: string }>;
  checklist: readonly string[];
  resources: readonly Resource[];
};

const sources = {
  paraphrasing: {
    title: "Quoting and paraphrasing",
    publisher: "University of Wisconsin–Madison Writing Center",
    href: "https://writing.wisc.edu/handbook/academicwriting/quotingsources/",
  },
  purdue: {
    title: "Research and citation resources",
    publisher: "Purdue OWL",
    href: "https://owl.purdue.edu/owl/research_and_citation/resources.html",
  },
  apa: {
    title: "In-text citations",
    publisher: "APA Style",
    href: "https://apastyle.apa.org/style-grammar-guidelines/citations",
  },
  mla: {
    title: "Works Cited quick guide",
    publisher: "MLA Style Center",
    href: "https://style.mla.org/works-cited/works-cited-a-quick-guide/",
  },
  chicago: {
    title: "Chicago-style citation quick guide",
    publisher: "The Chicago Manual of Style",
    href: "https://www.chicagomanualofstyle.org/tools_citationguide.html",
  },
  harvardStyle: {
    title: "Leeds Harvard referencing examples",
    publisher: "University of Leeds Library",
    href: "https://library.leeds.ac.uk/referencing-examples/9/leeds-harvard",
  },
  essayTypes: {
    title: "Essay writing",
    publisher: "Purdue OWL",
    href: "https://owl.purdue.edu/owl/general_writing/academic_writing/essay_writing/index.html",
  },
  organize: {
    title: "Tips for organizing your essay",
    publisher: "Harvard College Writing Center",
    href: "https://writingcenter.fas.harvard.edu/tips-organizing-your-essay",
  },
  reviews: {
    title: "Writing a literature review",
    publisher: "George Mason University Writing Center",
    href: "https://writingcenter.gmu.edu/writing-resources/research-based-writing/writing-a-literature-review",
  },
  outline: {
    title: "Reverse outlining",
    publisher: "George Mason University Writing Center",
    href: "https://writingcenter.gmu.edu/writing-resources/writing-as-process/reverse-outlining",
  },
  edit: {
    title: "Editing and proofreading",
    publisher: "University of North Carolina Writing Center",
    href: "https://writingcenter.unc.edu/tips-and-tools/editing-and-proofreading/",
  },
  evaluate: {
    title: "Evaluate sources",
    publisher: "Cornell University Library",
    href: "https://guides.library.cornell.edu/sevensteps/evaluate",
  },
  research: {
    title: "Getting started with library research",
    publisher: "Cornell University Library",
    href: "https://www.library.cornell.edu/study/introduction-to-research/",
  },
  scholar: {
    title: "Search help",
    publisher: "Google Scholar",
    href: "https://scholar.google.com/intl/en-us/scholar/help.html",
  },
  pubmed: {
    title: "PubMed user guide",
    publisher: "U.S. National Library of Medicine",
    href: "https://pubmed.ncbi.nlm.nih.gov/help/",
  },
  crossref: {
    title: "Metadata search",
    publisher: "Crossref",
    href: "https://search.crossref.org/",
  },
  time: {
    title: "Managing time",
    publisher: "Cornell Learning Strategies Center",
    href: "https://lsc.cornell.edu/managing-time/",
  },
  calendar: {
    title: "Weekly planning with time blocks",
    publisher: "Stanford Center for Teaching and Learning",
    href: "https://ctl.stanford.edu/weekly-planning-time-blocking-method",
  },
  recall: {
    title: "Retrieval practice",
    publisher: "The Learning Scientists",
    href: "https://www.learningscientists.org/retrieval-practice",
  },
  spacing: {
    title: "Spaced practice",
    publisher: "The Learning Scientists",
    href: "https://www.learningscientists.org/spaced-practice",
  },
  typing: {
    title: "Typing lessons",
    publisher: "Typing.com",
    href: "https://www.typing.com/student/lessons",
  },
  typingClub: {
    title: "Learn touch typing",
    publisher: "TypingClub",
    href: "https://www.typingclub.com/",
  },
  keyboard: {
    title: "Keyboard setup",
    publisher: "Occupational Safety and Health Administration",
    href: "https://www.osha.gov/etools/computer-workstations/components/keyboards/",
  },
  word: {
    title: "Make Word documents accessible",
    publisher: "Microsoft Support",
    href: "https://support.microsoft.com/en-us/accessibility/word/make-your-word-documents-accessible-to-people-with-disabilities",
  },
  revisions: {
    title: "Track changes in Word",
    publisher: "Microsoft Support",
    href: "https://support.microsoft.com/en-us/word/training/track-changes-in-word",
  },
  versionHistory: {
    title: "Find what changed in a file",
    publisher: "Google Docs Editors Help",
    href: "https://support.google.com/docs/answer/190843?hl=en",
  },
  openLearn: {
    title: "Essay and report writing skills",
    publisher: "The Open University · OpenLearn",
    href: "https://www.open.edu/openlearn/education-development/essay-and-report-writing-skills",
  },
  english: {
    title: "English skills for learning",
    publisher: "The Open University · OpenLearn",
    href: "https://www.open.edu/openlearn/education-development/english-skills-learning/",
  },
  phrasebank: {
    title: "Academic Phrasebank",
    publisher: "The University of Manchester",
    href: "https://www.phrasebank.manchester.ac.uk/",
  },
  zotero: {
    title: "Getting started with Zotero",
    publisher: "Zotero Documentation",
    href: "https://www.zotero.org/support/quick_start_guide",
  },
  slides: {
    title: "Make PowerPoint presentations accessible",
    publisher: "Microsoft Support",
    href: "https://support.microsoft.com/en-us/accessibility/powerpoint/make-your-powerpoint-presentations-accessible-to-people-with-disabilities",
  },
  accessiblePresentations: {
    title: "Making presentations and events accessible",
    publisher: "W3C Web Accessibility Initiative",
    href: "https://www.w3.org/WAI/teach-advocate/accessible-presentations/",
  },
  evidenceSlides: {
    title: "Teaching scientific presentations",
    publisher: "Penn State College of Engineering",
    href: "https://www.writing.engr.psu.edu/teaching_presentations.html",
  },
} satisfies Record<string, Resource>;

export const writerGuideArticles: Record<WriterGuideTopic, GuideArticle> = {
  "avoid-plagiarism": {
    introduction:
      "Keep a clear trail from the evidence you read to the claims you make. Cite borrowed ideas, data and wording, including material you have paraphrased.",
    sections: [
      {
        title: "Record sources while you read",
        text: "For every useful source, save the author, year, title, DOI or stable link, and the page or section that supports your point. In your notes, mark copied wording as a quotation straight away. Keep your own analysis in a separate line so that it stays distinguishable from the source when you draft.",
      },
      {
        title: "Paraphrase the idea in your own structure",
        text: "Read the relevant passage, close it, and explain the finding as you would to someone familiar with the topic. Check your explanation against the original for accuracy and add a citation. Preserve important limits such as the study population and whether a result shows an association or a cause.",
      },
      {
        title: "Use direct quotations deliberately",
        text: "Quote when the exact words matter, such as in a close reading or when discussing a definition. Use quotation marks or a block format as required, add the appropriate locator, and explain why the quotation supports your point. Credit copied or adapted tables, figures and images as carefully as written passages.",
      },
    ],
    checklist: [
      "Trace each borrowed claim to a source you have opened and checked.",
      "Check exact wording, quotation marks and locators together.",
      "Follow the brief’s rules on original work, permitted tools and source disclosure.",
    ],
    resources: [sources.paraphrasing, sources.purdue],
  },
  "formatting-styles": {
    introduction:
      "Confirm the required style, edition and institutional template in the brief before you set up the document. Check page layout and citations separately.",
    sections: [
      {
        title: "APA",
        text: "Use author and year in the text, then give the full details in References. Include a page number or other suitable locator for direct quotations. Check whether the brief calls for an APA student or professional paper and follow that template for the title page and headings.",
      },
      {
        title: "MLA",
        text: "Point the reader to the matching Works Cited entry and provide a page number when the source has one. When the author is named in your sentence, use the page alone in parentheses when appropriate. Identify the container, such as a journal or edited collection, when building an entry.",
      },
      {
        title: "Chicago",
        text: "Confirm whether the brief requires notes and bibliography or author–date. In the notes system, place the superscript note reference where the source is used and format the note and bibliography entry for the source type. In author–date, pair parenthetical citations with a reference list.",
      },
      {
        title: "Harvard",
        text: "Use author–date citations and a reference list, then check the institution’s version for punctuation, online sources and page locators. Leeds Harvard is one example. Follow the version specified in your brief when its rules differ.",
      },
    ],
    checklist: [
      "Check that every in-text citation or note has the corresponding full reference where required.",
      "Check headings, spacing, page numbers, captions and the final bibliography.",
      "Verify each author, title, year and DOI against the source itself.",
    ],
    resources: [
      sources.apa,
      sources.mla,
      sources.chicago,
      sources.harvardStyle,
      sources.purdue,
    ],
  },
  "paper-types": {
    introduction:
      "Start with the brief’s purpose and instruction verbs. A paper that evaluates evidence needs a different structure from one that presents a case recommendation or reflects on an experience.",
    sections: [
      {
        title: "Argument and comparison",
        text: "State a defensible answer to the question and give each section one reason for that answer. In a comparison, apply the same criteria to both cases. Explain what the similarities and differences show, and address an alternative reading when it matters to your argument.",
      },
      {
        title: "Research papers and reports",
        text: "Build sections around the question and the specified method. When the template calls for methods, results and discussion, explain what was done, report what was found, and interpret its meaning in the appropriate sections. In a recommendation report, make the decision criteria and limitations explicit.",
      },
      {
        title: "Literature reviews",
        text: "Organize related studies by a theme, method, finding or debate. Compare what the studies can support, where they disagree and which evidence would resolve the uncertainty. Use a source matrix with columns for design, sample, main finding and limitation to prepare each discussion.",
      },
      {
        title: "Case analyses and reflections",
        text: "In a case analysis, distinguish the facts of the case, your interpretation, and the reasoning behind any recommendations. For a reflection, connect one concrete experience to the required framework and name what you would do differently. Use an approved pseudonym or omit identifying details when the brief requires confidentiality.",
      },
    ],
    checklist: [
      "Match your headings and deliverables to the brief or rubric.",
      "Check that each section serves the stated question.",
      "Label assumptions, limitations and recommendations clearly.",
    ],
    resources: [
      sources.essayTypes,
      sources.organize,
      sources.reviews,
      sources.openLearn,
    ],
  },
  "writing-tips": {
    introduction:
      "A strong draft makes its answer easy to find, explains how the evidence supports it, and uses language appropriate to the reader and the brief.",
    sections: [
      {
        title: "Outline the reasoning",
        text: "Write a one-sentence answer to the question. List the claims a reader would need to accept for that answer to make sense, then choose the evidence for each claim. Use subheadings or topic sentences to make that sequence clear.",
      },
      {
        title: "Explain what the evidence does",
        text: "Start a paragraph with the point it needs to establish, present the relevant detail, and explain how the detail supports the point. If you report that a program improved retention, give the relevant comparison and say what the study design lets you conclude.",
      },
      {
        title: "Revise the structure before the sentences",
        text: "After drafting, write a short margin note summarizing the purpose of each paragraph. Reorder paragraphs when the logic needs it, combine repeated points, and fill gaps. Then read the revised text aloud and check citation links, names, numbers and terms in a separate proofreading pass.",
      },
    ],
    checklist: [
      "State the main answer where the reader can find it.",
      "Check each paragraph for a claim, support and explanation.",
      "Proofread the submitted file and check the brief one last time.",
    ],
    resources: [sources.organize, sources.outline, sources.edit],
  },
  "research-sources": {
    introduction:
      "Choose sources that can support the exact claim you intend to make. A discovery tool helps you find evidence. The record you ultimately cite should be the work you read.",
    sections: [
      {
        title: "Match the evidence to the question",
        text: "Empirical articles are useful for findings about a studied population. A review can help you understand the wider evidence. An official dataset may be the strongest source for a particular statistic, and a primary text or archive may be essential when the question asks you to interpret historical evidence.",
      },
      {
        title: "Evaluate scope and reliability",
        text: "Look for a named author or responsible organization, a clear method, an identifiable publisher and a publication date. Check whether the geography, population and period match your claim. For recent-evidence briefs, distinguish when the research was conducted from when it was published.",
      },
      {
        title: "Keep a usable evidence log",
        text: "Record the claim, the page or figure where it is supported, and the source’s main limitation. Open the article or report before relying on an abstract or a search result. Check the title, author and DOI on the publisher or Crossref record, and watch for corrections or retractions.",
      },
    ],
    checklist: [
      "Verify that your sources satisfy the brief’s date and publication requirements.",
      "Keep the complete citation and a locator for each key finding.",
      "Confirm that every source actually supports the claim it is paired with.",
    ],
    resources: [
      sources.research,
      sources.evaluate,
      sources.crossref,
      sources.pubmed,
    ],
  },
  "time-management": {
    introduction:
      "Plan the work backward from the submission deadline and reserve time to review the actual file before uploading it.",
    sections: [
      {
        title: "Estimate each stage before accepting",
        text: "Read the instructions, attachments and required format. Estimate time for research, drafting, references, revision and submission. Compare that estimate with your other assignments and include time for a missing source or technical problem.",
      },
      {
        title: "Give each work block a clear result",
        text: "For a three-hour block, you might spend 15 minutes checking requirements, 35 gathering sources, 70 drafting, 35 revising, and 25 checking and uploading the file. Adjust the split for the complexity of the brief. Set a checkpoint after research and reassess if you cannot support the planned argument.",
      },
      {
        title: "Communicate early",
        text: "When an attachment is missing or a requirement is unclear, ask a specific question in the order conversation. Say what you can complete and what depends on the reply. Check the deadline shown on the order again before your final pass and keep a local copy of the submitted file.",
      },
    ],
    checklist: [
      "Set an internal deadline for the full draft.",
      "Reserve time for references, export and upload.",
      "Raise blockers as soon as they affect your plan.",
    ],
    resources: [sources.time, sources.calendar],
  },
  "writing-practice": {
    introduction:
      "Practice one writing skill at a time so you can tell what improved. Use public material or your own practice text and compare each attempt with the same simple criteria.",
    sections: [
      {
        title: "Recall an idea before checking the source",
        text: "Read a short public article, set it aside and write its central claim, one piece of evidence and one limitation from memory. Return to the article to check what you missed. Rewrite one sentence that overstated the finding or changed the meaning.",
      },
      {
        title: "Revisit the skill on another day",
        text: "Practice paraphrasing on one day. Return to the same skill a few days later with a different source. If you struggle with the same step, make it a short exercise, such as writing an accurate sentence that distinguishes correlation from causation.",
      },
      {
        title: "Turn feedback into a focused exercise",
        text: "If feedback says your analysis is too descriptive, take one practice paragraph and add two sentences about what the evidence means for the question. Compare your revision with the first draft. Save a short note about what you changed so you can use the lesson on your next assignment.",
      },
    ],
    checklist: [
      "Choose one skill and define what success looks like.",
      "Use a short practice source and check your work against it.",
      "Schedule a follow-up exercise to see whether the improvement lasts.",
    ],
    resources: [sources.recall, sources.spacing, sources.outline],
  },
  "type-faster": {
    introduction:
      "Typing speed is most useful when the draft stays readable. Build accuracy and a comfortable rhythm, then practice the kinds of words and punctuation you use in real work.",
    sections: [
      {
        title: "Build a steady typing rhythm",
        text: "Use a short exercise to measure your current accuracy and speed. Practice the home row, common letter patterns and punctuation in brief sessions. If a key or symbol causes repeated errors, practice a few words that contain it before taking another timed test.",
      },
      {
        title: "Use keyboard shortcuts for routine edits",
        text: "Learn the shortcuts for saving, find, undo and moving through a document. Use find to check a term consistently across the draft. When replacing text throughout a document, inspect each change so that a replacement does not alter a quotation, reference or technical term.",
      },
      {
        title: "Set up for comfortable work",
        text: "Keep the keyboard within easy reach, with your wrists in a comfortable alignment. Alternate typing with reading or outlining during long sessions. Track your progress using the same short exercise and include accuracy when judging whether you improved.",
      },
    ],
    checklist: [
      "Measure accuracy alongside speed.",
      "Practice difficult keys and common citation punctuation.",
      "Leave time to catch repeated errors in the final draft.",
    ],
    resources: [sources.typing, sources.typingClub, sources.keyboard],
  },
  "computer-skills": {
    introduction:
      "Set up a document so it stays easy to revise, review and export. Good file handling matters as much as the first draft.",
    sections: [
      {
        title: "Use built-in formatting tools",
        text: "Apply heading styles, numbered lists, page breaks and captions in your editor. Use the navigation pane to check the order of sections and generate a table of contents when requested. Keep headings and numbered figures consistent after you move a section.",
      },
      {
        title: "Keep versions you can recover",
        text: "Use a stable file name with the order number and version. Keep a copy before major edits, and use Track Changes or document version history when the brief calls for a record of revisions. Review all comments and tracked edits before exporting a clean delivery copy.",
      },
      {
        title: "Check the file the recipient will open",
        text: "Open the final Word document, PDF or slides after export. Check page breaks, table widths, captions, embedded fonts where needed, and any required speaker notes. Use the accessibility checker and verify that any sharing links have the intended permissions.",
      },
    ],
    checklist: [
      "Check the requested file format, file name and submitted version.",
      "Remove private notes and resolve comments before clean delivery.",
      "Open the export and inspect it page by page.",
    ],
    resources: [sources.word, sources.revisions, sources.versionHistory],
  },
  "search-effectively": {
    introduction:
      "Start with two or three concepts from your research question. Keep a record of the exact searches that produced the evidence you use.",
    sections: [
      {
        title: "Build a search from concepts and synonyms",
        text: "For a question about remote work and staff retention, start with terms for both concepts. In a database that supports Boolean operators, try “remote work” AND (“employee retention” OR turnover). Quotation marks can help match a phrase, and OR allows likely alternatives within one concept.",
      },
      {
        title: "Use filters with a purpose",
        text: "Start with the results as a whole, then narrow by date, subject, language or publication type when the brief requires it. Library databases and search engines handle syntax and filters differently. In PubMed, check the search details and consider relevant subject headings alongside free-text terms.",
      },
      {
        title: "Follow the evidence trail",
        text: "When you find a strong paper, inspect its references for earlier work and use a cited-by tool for later studies. Try the full title or DOI to locate a publisher record or an available repository copy. Save the successful query, database, and date so that you can reproduce your search later.",
      },
    ],
    checklist: [
      "Try synonyms and spelling variations before concluding evidence is scarce.",
      "Check what any date, language and publication-type filters exclude.",
      "Read promising results before adding them to your evidence log.",
    ],
    resources: [sources.research, sources.scholar, sources.pubmed],
  },
  "learn-online": {
    introduction:
      "Choose resources that solve a specific problem in your writing. A short lesson with an exercise usually gives you a clearer result than a long list of videos to watch.",
    sections: [
      {
        title: "Set one learning goal",
        text: "Define a task you can check, such as turning a descriptive paragraph into a comparison or using the correct heading levels. Find a writing-center handout, an official style example or a short course unit that addresses that task.",
      },
      {
        title: "Practice with a fresh example",
        text: "Try the method on a paragraph or brief you created for practice. If the lesson gives sample language, notice what the sentence does, such as qualifying a claim or signaling a contrast. Choose words that fit your own evidence and reader.",
      },
      {
        title: "Keep a small reference list",
        text: "Save a reliable link for each recurring skill and make one short note about when you need it. Revisit it before a comparable assignment. Check publication or update dates for style rules and software directions so you can follow the expected version.",
      },
    ],
    checklist: [
      "Pick one skill and complete a related exercise.",
      "Review the result against an example or checklist.",
      "Save the most useful resource for future work.",
    ],
    resources: [sources.openLearn, sources.english, sources.phrasebank],
  },
  "useful-software": {
    introduction:
      "Choose tools that help you track sources, document revisions and verify the final file. Use the brief and WritersWave’s privacy requirements to decide where material may be stored or shared.",
    sections: [
      {
        title: "Manage references with a source library",
        text: "Create a Zotero collection for the order or subject and attach your permitted notes. Check imported authors, capitalization, dates and identifiers against the source before adding citations. Select the requested citation style and inspect the generated bibliography before delivery.",
      },
      {
        title: "Use the review features in your editor",
        text: "Word’s Track Changes and Google Docs version history can help you see what changed during revisions. Choose the tool and file format the brief expects. Save the final file with the approved version and open it to confirm page layout, links and references.",
      },
      {
        title: "Handle automated suggestions carefully",
        text: "Check each grammar or citation suggestion against the intended meaning and the source. Verify scholarly records through the journal or Crossref. Use authorized tools for confidential drafts and avoid pasting protected text, names or order details into public services.",
      },
    ],
    checklist: [
      "Verify your reference manager’s imported metadata.",
      "Check the brief’s rules before using online editing tools.",
      "Review the final export and keep a recoverable source file.",
    ],
    resources: [
      sources.zotero,
      sources.crossref,
      sources.revisions,
      sources.versionHistory,
    ],
  },
  "presentation-tips": {
    introduction:
      "Build slides around the decisions or findings the audience needs. Use speaker notes for the explanation, evidence and transitions that would crowd a slide.",
    sections: [
      {
        title: "Give each slide a job",
        text: "Use a title that states the slide’s main claim. Choose a visual, short example or figure that helps explain it. On a results slide, identify the groups and units, show the comparison clearly and put interpretation or methodological detail in the notes.",
      },
      {
        title: "Make the slide readable and accessible",
        text: "Use clear contrast and readable text at presentation size. Label values and groups directly when possible and use a cue in addition to color for distinctions. Add suitable alt text, confirm reading order, and cite data and images using the requested style.",
      },
      {
        title: "Check timing and delivery files",
        text: "Read the notes aloud with the slides. Trim repetition, keep transitions short, and make sure each slide can be understood without a long detour. Export or upload the requested formats, including a separate notes document when the brief requires one. Open the deck after export and test links or media.",
      },
    ],
    checklist: [
      "Check the slide count, required notes and citation format.",
      "Verify chart labels, contrast, reading order and source credits.",
      "Open the final deck and check it in presentation mode.",
    ],
    resources: [
      sources.evidenceSlides,
      sources.slides,
      sources.accessiblePresentations,
    ],
  },
};
