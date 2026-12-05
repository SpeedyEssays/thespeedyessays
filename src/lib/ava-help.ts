type AvaAnswer = {
  question: string;
  answer: string;
  category:
    "Orders" | "Files & delivery" | "Payments & offers" | "Account & policies";
  match: RegExp;
  link?: readonly [label: string, href: string];
};

export const avaAnswers = {
  welcome: {
    question: "How can you help?",
    answer:
      "I can show you how to place an order, find a file, make a payment or use your customer portal. Choose a question below or ask me in your own words.",
    category: "Account & policies",
    match:
      /^(?:hi|hello|hey|good (?:morning|afternoon|evening)|how can you help|what can you do)[.!? ]*$/,
  },
  thanks: {
    question: "Thanks!",
    answer: "You’re welcome! Ask me anything else about using SpeedyEssays.",
    category: "Account & policies",
    match:
      /^(?:thank you|thanks(?: for your help)?|thank u|ok(?:ay)?|got it|perfect)[.!? ]*$/,
  },
  price: {
    question: "How much will my order cost?",
    answer:
      "Use the calculator to see your quote. It takes the service, academic level, deadline and length into account. Software, speaker notes and other extras are shown before you place an order.",
    category: "Payments & offers",
    match: /\b(price|pricing|quote|estimate|calculator|how much|cost|rates)\b/,
    link: ["Open price calculator", "/#pricing"],
  },
  place: {
    question: "How do I place an order?",
    answer:
      "Choose New order and enter the assignment type, level, deadline and length. Add your instructions and any materials, then review and save the order. You can find it under My orders.",
    category: "Orders",
    match:
      /\b(place|start|create|make|submit|new|book)\b.{0,26}\border\b|\bhow (?:do|can) i order\b/,
    link: ["Start an order", "/order"],
  },
  services: {
    question: "What services can I choose?",
    answer:
      "Use the Service menu to choose writing, editing, proofreading, revision or humanizing AI content. The form also lets you select the assignment type, subject, formatting style and language.",
    category: "Orders",
    match:
      /\b(services|editing|proofread\w*|humaniz\w*|formatting style|academic level|types of paper|subject list|language option)\b/,
    link: ["See order options", "/order"],
  },
  length: {
    question: "Can I order by words or slides?",
    answer:
      "Use the length selector to choose pages, words or slides. Choose Presentation / Slides for a slide deck. The quote updates as you change the length.",
    category: "Orders",
    match:
      /\b(slide\w*|presentation\w*|word count|number of words|(?:pages|words) instead|powerpoint|pptx)\b/,
    link: ["See order options", "/order"],
  },
  notes: {
    question: "Can I add speaker notes?",
    answer:
      "Choose Presentation / Slides, select Slides for the length and enable Speaker notes. Notes are a separate Word document, and the fee appears in your quote.",
    category: "Orders",
    match: /\bspeaker notes\b/,
    link: ["See order options", "/order"],
  },
  software: {
    question: "Can I request specific software?",
    answer:
      "Select the software in the order form. If it isn’t listed, choose Other and enter its name in the details. The quote shows the software fee before you save.",
    category: "Orders",
    match:
      /\b(software|autocad|matlab|spss|stata|python|r[ -]?studio|jamovi|packet tracer|mysql)\b/,
    link: ["See software options", "/order"],
  },
  deadline: {
    question: "Where do I see my deadline?",
    answer:
      "The order form shows available deadlines. After you save, open My orders to see the countdown and the due date for each order.",
    category: "Orders",
    match:
      /\b(deadline|due date|time left|turnaround|delivery time|how long (?:does|will) (?:it|an order|my order) take)\b/,
    link: ["Open My orders", "/dashboard"],
  },
  track: {
    question: "How do I track an order?",
    answer:
      "Open My orders in the customer portal. Search by order number or title, or filter by status. Open the order to see its progress, deadline, files and messages.",
    category: "Orders",
    match:
      /\b(track|tracking|order status|find (?:my|an) order|see (?:my|previous|all) orders|where is my order)\b/,
    link: ["Open My orders", "/dashboard"],
  },
  update: {
    question: "Can I edit a saved order?",
    answer:
      "Open the saved order and choose Request update. Explain what needs changing. Support can grant permission to edit the order from your dashboard.",
    category: "Orders",
    match:
      /\b(request update|edit (?:a|my|the) (?:saved )?order|chang(?:e|ing) (?:my |the )?(?:order details|instructions|order))\b/,
    link: ["Open My orders", "/dashboard"],
  },
  orderMessage: {
    question: "Where do I send an order message?",
    answer:
      "Open the order in My orders and scroll to Order messages. Messages there stay with that order so the team can see the details and reply.",
    category: "Orders",
    match:
      /\b(order messages?|message (?:my|the) writer|talk to (?:my|the) writer|contact (?:my|the) writer|send an order message)\b/,
    link: ["Open My orders", "/dashboard"],
  },
  writers: {
    question: "Who works on my order?",
    answer:
      "SpeedyEssays says its writers have verified degrees and pass English and academic writing tests. You can use the private Order messages thread to ask questions about your work.",
    category: "Orders",
    match:
      /\bwho (?:writes|will write|works on|will work on)\b|\b(?:writer|academic) qualifications\b/,
    link: ["Open My orders", "/dashboard"],
  },
  upload: {
    question: "How do I upload materials?",
    answer:
      "Attach your materials in the order form or open a saved order and use Your uploads. New files added after the order is saved are announced in that order’s messages.",
    category: "Files & delivery",
    match:
      /\b(upload|attach|add|send)\b.{0,28}\b(materials?|instructions?|rubric|prompt|files?|documents?)\b|\byour uploads\b/,
    link: ["Open My orders", "/dashboard"],
  },
  chatAttachment: {
    question: "Can I attach a screenshot in chat?",
    answer:
      "Signed-in customers can attach a supported file up to 4 MB in Live chat or Order messages. For larger materials, use Your uploads inside the order.",
    category: "Files & delivery",
    match:
      /\b(screenshot|chat attachment|attach(?:ment)? in (?:live )?chat|4 mb)\b/,
    link: ["Open the customer portal", "/dashboard"],
  },
  final: {
    question: "Where is my final copy?",
    answer:
      "Open the order and look under Files from support. Drafts, final copies, originality reports and other files are labeled. Use the upload times to find the most recent version.",
    category: "Files & delivery",
    match:
      /\b(final cop(?:y|ies)|final file|delivered (?:file|paper|order)|download (?:my |the )?(?:file|order|paper)|latest (?:file|version)|files from support)\b/,
    link: ["Open My orders", "/dashboard"],
  },
  preview: {
    question: "Why is my copy watermarked?",
    answer:
      "A final copy may have a watermarked preview before approval. Review the preview, then use Approve order when you’re satisfied to unlock the clean copy. If the preview is missing, ask Support.",
    category: "Files & delivery",
    match: /\b(watermark\w*|open preview|preview needed|clean copy)\b/,
    link: ["Open My orders", "/dashboard"],
  },
  draft: {
    question: "Can I see a draft?",
    answer:
      "Check Files from support in the order for a file marked Draft. The order form also offers a Draft preview extra for a partial draft at the halfway point.",
    category: "Files & delivery",
    match: /\bdraft\w*\b/,
    link: ["Open My orders", "/dashboard"],
  },
  approval: {
    question: "How do I approve an order?",
    answer:
      "Review the delivered final copy under Files from support. When the Approve order button is available, select it to move the order to Approved and unlock any protected clean copies. You can leave an optional rating after approval.",
    category: "Files & delivery",
    match:
      /\b(approve|approval|accept)\b.{0,24}\b(order|final|delivery|copy)\b|\bapprove button\b/,
    link: ["Open My orders", "/dashboard"],
  },
  revision: {
    question: "How do I request a revision?",
    answer:
      "Open the delivered order and select Request a revision. Describe the changes and follow the deadline prompts. The portal ordinarily allows requests within 14 days. Changes within the original brief are free under the revision policy. Contact Support if the button is unavailable.",
    category: "Files & delivery",
    match:
      /\b(revisions?|correct (?:my|the) (?:order|paper)|changes? after delivery)\b/,
    link: ["Read the revision policy", "/policies/revision-policy"],
  },
  report: {
    question: "Where do I find an originality report?",
    answer:
      "When an originality report has been sent, it appears under Files from support with its own label and upload time. Open the order to review it.",
    category: "Files & delivery",
    match: /\b(originality|plagiarism|turnitin|similarity report)\b/,
    link: ["Open My orders", "/dashboard"],
  },
  feedback: {
    question: "How do I rate an order?",
    answer:
      "After you approve the order, you can leave a star rating and an optional comment in the order. You can come back to update your feedback.",
    category: "Files & delivery",
    match:
      /\b(rating|feedback|rate (?:an|my|the) order|leave (?:a |my )?review|stars)\b/,
    link: ["Open My orders", "/dashboard"],
  },
  discount: {
    question: "Where do I use a discount code?",
    answer:
      "Enter your discount code in the calculator or order form. Check that the discount appears in the total before you save. For a special quote on a saved order, contact Support.",
    category: "Payments & offers",
    match:
      /\b(discount|promo\w*|coupon|special price|special quote|better price)\b/,
    link: ["Open price calculator", "/#pricing"],
  },
  payment: {
    question: "How do I complete a payment?",
    answer:
      "Save your order, then open it under My orders. When an online payment option is available, select Complete payment. The available methods appear at checkout. If checkout is unavailable or a payment needs checking, ask Support.",
    category: "Payments & offers",
    match:
      /\b(payment methods?|pay for|how (?:to|do i|can i) pay|complete (?:a |my |the )?payment|checkout|awaiting payment|credit card|paypal|apple pay|google pay)\b/,
    link: ["Open My orders", "/dashboard"],
  },
  wallet: {
    question: "Where do I see my wallet balance?",
    answer:
      "Open Wallet in the customer portal to see your available USD balance and recent activity. You can use available credit to pay for orders or tips. If top-ups are enabled, you’ll see Top up there.",
    category: "Payments & offers",
    match: /\b(wallet|top[ -]?up|account balance|wallet balance)\b/,
    link: ["Open Wallet", "/dashboard?tab=wallet"],
  },
  referral: {
    question: "How do referral rewards work?",
    answer:
      "Copy your referral link from Wallet and share it with a friend. Eligible orders your friend completes and approves earn you $3 USD in wallet credit. You’ll see the credit in Wallet and receive a notification.",
    category: "Payments & offers",
    match: /\b(refer\w*|invite a friend|reward\w*)\b/,
    link: ["Open Wallet", "/dashboard?tab=wallet"],
  },
  offers: {
    question: "Where do I see offers and updates?",
    answer:
      "Open Notifications & offers in the customer portal. Choose a category or use Unread to find new items. Select an item to read the full update and see any order or payment actions.",
    category: "Payments & offers",
    match: /\b(notification\w*|offers|announcement\w*)\b/,
    link: ["Open Notifications & offers", "/dashboard?tab=notifications"],
  },
  tip: {
    question: "Can I leave a tip?",
    answer:
      "Open a completed order and look for the tip options. Choose a suggested amount or enter your own. This is optional.",
    category: "Payments & offers",
    match: /\b(tip|tipping|gratuity)\b/,
    link: ["Open My orders", "/dashboard"],
  },
  cancellation: {
    question: "Can I cancel an order?",
    answer:
      "Open the order and choose Cancellation and refund options. Select the cancellation option, explain your reason and submit. Some cancellations may require review by Support.",
    category: "Orders",
    match: /\b(cancel|cancell?ation)\b/,
    link: ["Open My orders", "/dashboard"],
  },
  refund: {
    question: "How do I request a refund?",
    answer:
      "Open the order, select Cancellation and refund options, then choose Request a refund when available. Include the reason and any relevant evidence. The refund policy explains timing and eligibility.",
    category: "Payments & offers",
    match: /\b(refund|money back)\b/,
    link: ["Read the refund policy", "/policies/money-back-guarantee"],
  },
  signup: {
    question: "How do I create an account?",
    answer:
      "Select Create an account on the account page. For email registration, open the confirmation message and follow the link. You can also use Continue with Google when it appears on the sign-in page.",
    category: "Account & policies",
    match:
      /\b(sign[ -]?up|register|creat(?:e|ing) an account|confirmation email|confirm (?:my |your )?email|verify (?:my |your )?email)\b/,
    link: ["Open account page", "/account"],
  },
  signin: {
    question: "Where do I sign in?",
    answer:
      "Open the account page and enter the email and password for your customer account. If you originally used Google, you can choose Continue with Google when it is available.",
    category: "Account & policies",
    match: /\b(sign[ -]?in|log[ -]?in|log into|sign into)\b/,
    link: ["Open account page", "/account"],
  },
  password: {
    question: "How do I reset my password?",
    answer:
      "Select Forgot password? on the sign-in page, enter the email on your account and open the most recent reset email. If it’s missing, check your spam folder or request a new link.",
    category: "Account & policies",
    match:
      /\b(forgot\w* password|reset (?:my )?password|password reset|recover (?:my )?(?:account|password))\b/,
    link: ["Open account page", "/account"],
  },
  google: {
    question: "Can I sign in with Google?",
    answer:
      "Select Continue with Google on the account page if that option is shown. Choose the Google account you want to use for the customer portal.",
    category: "Account & policies",
    match:
      /\b(google sign[ -]?in|sign[ -]?in with google|continue with google|google account)\b/,
    link: ["Open account page", "/account"],
  },
  privacy: {
    question: "What information can my writer see?",
    answer:
      "The privacy policy says writers see the order ID and the instructions you provide. Keep personal contact details out of messages and uploaded materials. Card details go directly to the payment provider when online checkout is available.",
    category: "Account & policies",
    match:
      /\b(privacy|confidential\w*|anonymous|personal (?:data|information)|information can (?:my|the) writer see|card details safe)\b/,
    link: ["Read the privacy policy", "/policies/privacy-policy"],
  },
  samples: {
    question: "Can I see examples?",
    answer:
      "The sample library has PDF examples organized by subject and academic level. Open or download a sample to see the structure and referencing.",
    category: "Account & policies",
    match: /\b(samples?|examples?|sample library)\b/,
    link: ["Browse sample papers", "/samples"],
  },
} as const satisfies Record<string, AvaAnswer>;

export type AvaTopic = keyof typeof avaAnswers;
export const avaTopics = (Object.keys(avaAnswers) as AvaTopic[]).filter(
  (topic) => topic !== "welcome" && topic !== "thanks",
);
export const popularAvaTopics: AvaTopic[] = [
  "price",
  "place",
  "track",
  "payment",
  "revision",
  "final",
];
export const avaCategories = [
  "Orders",
  "Files & delivery",
  "Payments & offers",
  "Account & policies",
] as const;

// Test specific tasks before related broad topics. Personal cases go to Support.
const specificTopics: AvaTopic[] = [
  "welcome",
  "thanks",
  "password",
  "google",
  "signup",
  "signin",
  "refund",
  "cancellation",
  "chatAttachment",
  "orderMessage",
  "writers",
  "notes",
  "preview",
  "report",
  "approval",
  "feedback",
  "final",
  "upload",
  "update",
  "discount",
  "referral",
  "wallet",
  "tip",
  "offers",
  "payment",
  "revision",
  "software",
  "length",
  "draft",
  "samples",
  "privacy",
  "track",
  "place",
  "deadline",
  "services",
  "price",
];

export function getAvaAnswer(topic: AvaTopic): AvaAnswer {
  return avaAnswers[topic];
}

export function findAvaTopic(
  question: string,
  previous?: AvaTopic,
): AvaTopic | undefined {
  const text = question.toLowerCase().replace(/[’‘]/g, "'").trim();
  const needsStaff =
    /\bse[- ]?\d+\b|[\w.+-]+@[\w.-]+\.\w+|\b(charged twice|overcharged|declined|stuck|broken|missing|failed|error|unable|doesn['’]?t work|isn['’]?t working|not working|negative balance|haven['’]?t received|speak to|human agent|talk to (?:a person|support))\b/;
  if (needsStaff.test(text)) return;
  const match = specificTopics.find((topic) =>
    avaAnswers[topic].match.test(text),
  );
  if (match) return match;
  if (
    previous &&
    /^(?:and )?(?:where (?:is (?:it|that)|do i (?:go|click)|can i (?:find|do) (?:it|that))|(?:show|send)(?: me)? (?:the )?link|what (?:do i do )?next|can i do that here)[.? !]*$/.test(
      text,
    )
  )
    return previous;
}
