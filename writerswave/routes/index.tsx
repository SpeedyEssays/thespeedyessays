import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  Check,
  ClipboardList,
  MessageCircle,
  Plus,
  Wallet,
} from "lucide-react";
import {
  writerEssayMinutes,
  writerEssayWords,
  writerQuizLength,
  writerQuizMinutes,
} from "@/lib/writer-assessment";
import { writerGmailAddress } from "@/lib/writer-decision-email";
import { minimumWriterPayout } from "@/lib/writer-finance";
import { writerPayoutLabels, writerPayoutMethods } from "@/lib/writers";
import studio from "../assets/writing-studio.webp";
import { WriterBrand } from "../brand";
import "../home.css";

const pageTitle = "WritersWave | Freelance writing opportunities";
const pageDescription =
  "Apply to write with WritersWave. Learn what you’ll need, see how applications are reviewed, and explore the freelance writer workspace.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: pageTitle },
      { name: "description", content: pageDescription },
      { name: "robots", content: "index, follow" },
      { property: "og:title", content: pageTitle },
      { property: "og:description", content: pageDescription },
      { property: "og:type", content: "website" },
    ],
  }),
  component: WriterHome,
});

const accountPath = "/account";
const applicationPath = "/account?signup=true";
const supportLink = "mailto:" + writerGmailAddress;

const workspace = [
  {
    icon: ClipboardList,
    title: "Find assignments that fit",
    description:
      "Browse available briefs, check their deadlines, and apply for work that suits your skills and schedule.",
  },
  {
    icon: MessageCircle,
    title: "Get help with your work",
    description:
      "Message your Writer Manager or open a support ticket from your workspace.",
  },
  {
    icon: Wallet,
    title: "Keep track of your earnings",
    description:
      "See your earnings and payout history in your financial overview.",
  },
];

const applicationSteps = [
  {
    title: "Create your account",
    description: "Register with your email address and confirm it.",
  },
  {
    title: "Complete the assessment",
    description: `You’ll have ${writerQuizMinutes} minutes for ${writerQuizLength} quiz questions and ${writerEssayMinutes} minutes for a ${writerEssayWords}-word essay.`,
  },
  {
    title: "Upload your documents",
    description:
      "Submit your ID, qualification, and writing samples through your account for Support to review.",
  },
  {
    title: "Wait for a decision",
    description:
      "Support reviews your assessment and documents. We’ll email you when a decision has been made.",
  },
];

const applicationDocuments = [
  "A valid national ID, driver’s license, or passport",
  "An official degree certificate or diploma",
  "Three separate writing samples in APA, MLA, and either Chicago or Harvard style",
];

const payoutMethods = new Intl.ListFormat("en-US", {
  type: "disjunction",
}).format(writerPayoutMethods.map((method) => writerPayoutLabels[method]));

const minimumPayout = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
}).format(minimumWriterPayout / 100);

function WriterHome() {
  return (
    <div className="ww-home" data-writer-home>
      <a className="ww-home-skip" href="#main">
        Skip to content
      </a>
      <header className="ww-home-header">
        <div className="ww-home-wrap ww-home-top">
          <WriterBrand />
          <nav aria-label="Main navigation">
            <a href="#workspace">Workspace</a>
            <a href="#how-to-apply">How to apply</a>
            <a href="#faq">FAQ</a>
          </nav>
          <a className="ww-home-signin" href={accountPath}>
            Sign in
          </a>
        </div>
      </header>
      <main id="main">
        <section className="ww-home-hero" aria-labelledby="writer-home-title">
          <img
            className="ww-home-hero-image"
            src={studio}
            width={1440}
            height={960}
            alt=""
            fetchPriority="high"
          />
          <div className="ww-home-wrap ww-home-intro">
            <h1 id="writer-home-title">
              Make writing <span>your work.</span>
            </h1>
            <p>
              Join WritersWave to find freelance assignments, build on your
              research and writing skills, and manage your work in one place.
            </p>
            <div className="ww-home-actions">
              <a className="ww-home-button" href={applicationPath}>
                Apply to write
              </a>
              <a className="ww-home-text-link" href="#how-to-apply">
                See how to apply
              </a>
            </div>
          </div>
        </section>

        <section
          id="workspace"
          className="ww-home-section ww-home-wrap"
          aria-labelledby="workspace-title"
        >
          <h2 id="workspace-title">What you can do on WritersWave</h2>
          <ul className="ww-home-features">
            {workspace.map(({ icon: Icon, title, description }) => (
              <li key={title}>
                <span className="ww-home-icon">
                  <Icon size={23} aria-hidden="true" />
                </span>
                <h3>{title}</h3>
                <p>{description}</p>
              </li>
            ))}
          </ul>
        </section>

        <section
          id="how-to-apply"
          className="ww-home-section ww-home-application"
          aria-labelledby="application-title"
        >
          <div className="ww-home-wrap ww-home-columns">
            <div>
              <h2 id="application-title">How to apply</h2>
              <p className="ww-home-lead">
                Prepare your documents before you start the timed assessment.
              </p>
              <div className="ww-home-checklist">
                <h3>What to have ready</h3>
                <ul>
                  {applicationDocuments.map((document) => (
                    <li key={document}>
                      <Check size={19} aria-hidden="true" />
                      <span>{document}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <ol
              className="ww-home-steps"
              role="list"
              aria-label="Application steps"
            >
              {applicationSteps.map(({ title, description }) => (
                <li key={title}>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="ww-home-section ww-home-wrap ww-home-columns ww-home-expectations">
          <div>
            <h2>What we look for</h2>
            <p className="ww-home-lead">
              We look for writers who can explain ideas clearly, research
              responsibly, and deliver original work.
            </p>
            <ul className="ww-home-fit-list">
              <li>Clear written English and strong editing skills</li>
              <li>Reliable research and accurate citations</li>
              <li>Careful attention to briefs, deadlines, and feedback</li>
            </ul>
          </div>
          <div className="ww-home-payment">
            <h2>How payouts work</h2>
            <p>
              Add a {payoutMethods} account in your workspace and have Support
              confirm it. Once your available balance reaches {minimumPayout}{" "}
              USD, you can request a payout on the 4th or 18th of the month.
            </p>
          </div>
        </section>

        <section
          id="faq"
          className="ww-home-section ww-home-questions"
          aria-labelledby="faq-title"
        >
          <div className="ww-home-wrap ww-home-columns">
            <div>
              <h2 id="faq-title">Frequently asked questions</h2>
              <p className="ww-home-lead">
                Need help with your application?{" "}
                <a className="ww-home-text-link" href={supportLink}>
                  Email Writer Support
                </a>
                .
              </p>
            </div>
            <div className="ww-home-faq">
              <Question title="Is there a fee to apply?">
                Creating a WritersWave account and submitting an application is
                free.
              </Question>
              <Question title="Can I pause the assessment?">
                The quiz and essay have separate timers. Once either starts, its
                timer continues if you leave or refresh the page.
              </Question>
              <Question title="Where can I check my application status?">
                <a className="ww-home-text-link" href={accountPath}>
                  Sign in to your account
                </a>{" "}
                to see your progress and find out if Support has made a
                decision.
              </Question>
              <Question title="Can I choose which assignments to take?">
                Once approved, you can review available briefs and apply for the
                assignments you want to work on.
              </Question>
            </div>
          </div>
        </section>
      </main>
      <footer className="ww-home-footer">
        <div className="ww-home-wrap">
          <div className="ww-home-footer-cta">
            <h2>Ready to apply?</h2>
            <a className="ww-home-button" href={applicationPath}>
              Start your application
            </a>
          </div>
          <div className="ww-home-footer-bottom">
            <WriterBrand />
            <nav aria-label="Footer navigation">
              <a href={supportLink}>Contact Support</a>
              <a href={accountPath}>Sign in</a>
            </nav>
            <small>© WritersWave. All rights reserved.</small>
          </div>
        </div>
      </footer>
    </div>
  );
}

function Question({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details>
      <summary>
        {title}
        <Plus size={20} aria-hidden="true" />
      </summary>
      <p>{children}</p>
    </details>
  );
}
