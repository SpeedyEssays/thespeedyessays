import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock3,
  PenLine,
} from "lucide-react";
import { SignOut } from "@/components/sign-out";
import { WriterSupportWidget } from "@/components/writer-support";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { handlePortalSessionError } from "@/lib/portal-toasts";
import { useInboxData } from "@/lib/use-inbox-data";
import { cn } from "@/lib/utils";
import { writerGmailAddress } from "@/lib/writer-decision-email";
import {
  advanceWriterAssessment,
  getWriterAssessment,
} from "@/lib/writer-assessment.functions";
import {
  writerEssayMaxLength,
  writerEssayMinutes,
  writerEssayWordCount,
  writerEssayWords,
  writerQuizLength,
  writerQuizMinutes,
  writerQuizPassScore,
} from "@/lib/writer-assessment";
import coffee from "./assets/application-review.webp";
import decisionIllustration from "./assets/application-decision.webp";
import { WriterBrand, WriterCopyright } from "./brand";
import { WriterApplicationDocumentsStep } from "./application-documents";

type Assessment = Awaited<ReturnType<typeof getWriterAssessment>>;
type Action = Parameters<typeof advanceWriterAssessment>[0]["data"];
type StepProps = {
  assessment: Assessment;
  busy: boolean;
  advance: (data: Action) => Promise<boolean>;
};

const primary = "bg-indigo-700 text-white hover:bg-indigo-800";
const card =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8";

export function WriterAssessment({ initial }: { initial: Assessment }) {
  const [assessment, setAssessment] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [supportOpen, setSupportOpen] = useState(false);
  const pending = assessment.stage === "review";
  const { data: decision } = useInboxData(getWriterAssessment, 15_000, pending);
  const screen = pending ? (decision ?? assessment) : assessment;

  async function advance(data: Action) {
    if (busy) return false;
    setBusy(true);
    setProblem("");
    try {
      const updated = await advanceWriterAssessment({ data });
      setAssessment(updated);
      return updated.stage !== assessment.stage;
    } catch (error) {
      if (!handlePortalSessionError(error))
        setProblem(
          error instanceof Error
            ? error.message
            : "The assessment couldn’t be updated. Try again.",
        );
      return false;
    } finally {
      setBusy(false);
    }
  }

  let content: ReactNode;
  switch (screen.stage) {
    case "intro":
      content = (
        <section className={card}>
          <Badge variant="secondary">Email confirmed</Badge>
          <h1 className="mt-3 font-sans text-3xl font-bold tracking-tight">
            Your WritersWave assessment
          </h1>
          <p className="mt-3 max-w-2xl text-slate-700">
            Hi {screen.name}. Complete the quiz and essay, then submit your
            application documents for Support to review.
          </p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-4">
              <ClipboardList
                className="size-5 text-indigo-800"
                aria-hidden="true"
              />
              <h2 className="mt-2 font-sans text-base font-semibold">
                Multiple-choice quiz
              </h2>
              <p className="mt-1 text-sm text-slate-700">
                {writerQuizLength} questions · {writerQuizMinutes} minutes ·
                Pass mark {writerQuizPassScore}/{writerQuizLength}
              </p>
            </div>
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-4">
              <PenLine className="size-5 text-indigo-800" aria-hidden="true" />
              <h2 className="mt-2 font-sans text-base font-semibold">
                Writing sample
              </h2>
              <p className="mt-1 text-sm text-slate-700">
                {writerEssayWords} words · {writerEssayMinutes} minutes · Random
                prompt
              </p>
            </div>
          </div>
          <p className="mt-5 max-w-2xl text-sm leading-6 text-slate-700">
            Submit before each timer reaches zero. The timer keeps running if
            you leave or refresh the page. You can continue to the essay
            regardless of your quiz score.
          </p>
          <Button
            type="button"
            className={cn(primary, "mt-5")}
            disabled={busy}
            onClick={() => void advance({ action: "start-quiz" })}
          >
            {busy ? "Starting…" : "Start the 10-minute quiz"}
          </Button>
        </section>
      );
      break;
    case "quiz":
      content = (
        <QuizStep
          key={screen.deadline}
          assessment={screen}
          busy={busy}
          advance={advance}
        />
      );
      break;
    case "essay-ready":
      content = (
        <section className={card}>
          <Badge variant="secondary">Quiz submitted</Badge>
          <h1 className="mt-3 font-sans text-3xl font-bold tracking-tight">
            Your writing sample
          </h1>
          <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-indigo-100 bg-indigo-50 p-4">
            <p className="font-semibold tabular-nums">
              {screen.score}/{writerQuizLength} on the quiz
            </p>
            <Badge variant="outline" className="bg-white">
              {(screen.score ?? 0) >= writerQuizPassScore
                ? "Pass mark met"
                : "Below the pass mark"}
            </Badge>
          </div>
          <p className="mt-4 text-slate-700">
            You can continue to the essay. Support will review it alongside your
            quiz score.
          </p>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Your prompt appears when you start. Type exactly {writerEssayWords}{" "}
            words in the editor and submit within {writerEssayMinutes} minutes.
          </p>
          <Button
            type="button"
            className={cn(primary, "mt-5")}
            disabled={busy}
            onClick={() => void advance({ action: "start-essay" })}
          >
            {busy ? "Starting…" : "Start the 30-minute essay"}
          </Button>
        </section>
      );
      break;
    case "essay":
      content = (
        <EssayStep
          key={screen.deadline}
          assessment={screen}
          busy={busy}
          advance={advance}
        />
      );
      break;
    case "quiz-closed":
    case "essay-closed":
      content = (
        <TimeExpired step={screen.stage === "quiz-closed" ? "quiz" : "essay"} />
      );
      break;
    case "documents":
      content = (
        <WriterApplicationDocumentsStep
          applicantId={screen.applicantId}
          invited={screen.invited}
          submit={advance}
        />
      );
      break;
    case "review":
      content = (
        <section className="grid overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex items-center bg-[#f5f2ff]">
            <img
              src={coffee}
              alt="Illustration of a writer having coffee beside a laptop"
              width={960}
              height={640}
              className="aspect-[3/2] w-full object-contain"
            />
          </div>
          <div className="flex flex-col justify-center p-6 sm:p-8">
            <CheckCircle2
              className="size-8 text-emerald-700"
              aria-hidden="true"
            />
            <h1 className="mt-4 font-sans text-3xl font-bold tracking-tight">
              Your application is under review
            </h1>
            <p className="mt-3 leading-7 text-slate-700">
              {screen.invited
                ? "The Editorial Team will check your ID and qualification and review your writing samples."
                : "Your application is complete. Support will check your ID and qualification, read your writing samples and essay, and review your quiz score."}
            </p>
            <p className="mt-3 leading-7 text-slate-700">
              If we approve your account, we’ll email your sign-in link. Check
              your inbox and spam folder for a message from WritersWave.
            </p>
            <Button
              type="button"
              variant="outline"
              className="mt-5 self-start"
              aria-expanded={supportOpen}
              aria-controls={supportOpen ? "writer-support-panel" : undefined}
              onClick={() => setSupportOpen(!supportOpen)}
            >
              Contact Support
            </Button>
          </div>
        </section>
      );
      break;
    case "declined":
      content = (
        <section className="grid overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-sm md:grid-cols-[1.1fr_1fr]">
          <div className="space-y-5 p-6 sm:p-9">
            <Badge className="bg-indigo-100 text-indigo-950">
              Application declined
            </Badge>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
              Thank you for applying
            </h1>
            <p className="leading-7 text-slate-700">
              The WritersWave Editorial Team reviewed your application and
              decided to decline it. We’re sorry we can’t offer you a place at
              this time. Thank you for the work you put into your submission.
            </p>
            <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-4">
              <h2 className="font-sans text-base font-semibold text-indigo-950">
                You’re welcome to apply again in one year
              </h2>
              <p className="mt-1 leading-6 text-slate-700">
                One year after this decision, email us to request a new
                application. You can use the time to practise your research and
                citation skills and prepare new writing samples.
              </p>
            </div>
            <a
              className="inline-block font-semibold text-indigo-800 underline underline-offset-4"
              href={"mailto:" + writerGmailAddress}
            >
              Contact WritersWave
            </a>
          </div>
          <img
            src={decisionIllustration}
            width={960}
            height={720}
            alt=""
            className="max-h-72 h-full w-full bg-indigo-50 object-cover md:max-h-none"
          />
        </section>
      );
      break;
    case "approved":
      content = (
        <section className={card}>
          <h1 className="font-sans text-3xl font-bold tracking-tight">
            Welcome to WritersWave
          </h1>
          <p className="mt-3 text-slate-700">
            Support approved your application. You can now browse orders and
            apply for assignments.
          </p>
          <Button className={cn(primary, "mt-5")} asChild>
            <a href="/writers">Open your workspace</a>
          </Button>
        </section>
      );
      break;
  }

  return (
    <div className="ww-workspace">
      <header>
        <div className="mx-auto flex min-h-20 max-w-5xl items-center justify-between gap-4 px-4 sm:px-7">
          <WriterBrand href="/writers" />
          <SignOut />
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-4 px-4 pt-6 pb-12 sm:px-7 sm:pt-10">
        {problem && (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            {problem}
          </p>
        )}
        {content}
      </main>
      <WriterCopyright />
      {screen.stage === "review" && (
        <WriterSupportWidget
          open={supportOpen}
          onOpenChange={setSupportOpen}
          scope="application-review"
        />
      )}
    </div>
  );
}

function useSecondsLeft(deadline: string | null, serverNow: string) {
  const remaining = deadline ? Date.parse(deadline) - Date.parse(serverNow) : 0;
  const [seconds, setSeconds] = useState(() =>
    Math.max(0, Math.ceil(remaining / 1000)),
  );
  useEffect(() => {
    const started = performance.now();
    const timer = window.setInterval(() => {
      const left = Math.max(
        0,
        Math.ceil((remaining - (performance.now() - started)) / 1000),
      );
      setSeconds(left);
      if (!left) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [remaining]);
  return seconds;
}

function TimeRemaining({ seconds }: { seconds: number }) {
  const formatted =
    Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  return (
    <span
      role="timer"
      aria-label="Time remaining"
      className={cn(
        "inline-flex items-center gap-2 rounded-lg px-3 py-1.5 font-semibold tabular-nums",
        seconds < 60
          ? "bg-red-100 text-red-900"
          : "bg-indigo-100 text-indigo-950",
      )}
    >
      <Clock3 className="size-4" aria-hidden="true" /> {formatted}
    </span>
  );
}

function TimeExpired({ step }: { step: "quiz" | "essay" }) {
  return (
    <section className={card}>
      <Badge variant="destructive">Application closed</Badge>
      <h1 className="mt-3 font-sans text-3xl font-bold tracking-tight">
        Your {step} time has ended
      </h1>
      <p className="mt-3 text-slate-700">The submission window has closed.</p>
    </section>
  );
}

function subscribeDraft(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function useAssessmentDraft<T>(
  key: string,
  initial: T,
  parse: (raw: string) => T,
) {
  const [entered, setEntered] = useState<T>();
  const stored = useSyncExternalStore(
    subscribeDraft,
    () => {
      try {
        return sessionStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
  let text = entered ?? initial;
  if (entered === undefined && stored !== null) {
    try {
      text = parse(stored);
    } catch {
      /* Ignore an invalid saved draft. */
    }
  }

  function save(next: T) {
    setEntered(next);
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* Optional recovery storage. */
    }
  }

  function clear() {
    try {
      sessionStorage.removeItem(key);
    } catch {
      /* Optional recovery storage. */
    }
  }

  return { text, save, clear };
}

const blankAnswers: (number | null)[] = Array.from(
  { length: writerQuizLength },
  () => null,
);

function restoreAnswers(raw: string) {
  const saved: unknown = JSON.parse(raw);
  return Array.isArray(saved) && saved.length === writerQuizLength
    ? saved.map((answer: unknown) =>
        typeof answer === "number" &&
        Number.isInteger(answer) &&
        answer >= 0 &&
        answer <= 3
          ? answer
          : null,
      )
    : blankAnswers;
}

function restoreEssay(raw: string) {
  const saved: unknown = JSON.parse(raw);
  return typeof saved === "string" ? saved.slice(0, writerEssayMaxLength) : "";
}

function QuizStep({ assessment, busy, advance }: StepProps) {
  const seconds = useSecondsLeft(assessment.deadline, assessment.serverNow);
  const [index, setIndex] = useState(0);
  const {
    text: answers,
    save,
    clear,
  } = useAssessmentDraft(
    "writerswave.quiz:" + assessment.applicantId + ":" + assessment.deadline,
    blankAnswers,
    restoreAnswers,
  );
  const answered = answers.filter((answer) => answer !== null);
  const question = assessment.questions[index];

  async function submit() {
    if (answered.length !== writerQuizLength || !seconds) return;
    if (await advance({ action: "submit-quiz", answers: answered })) clear();
  }

  if (!seconds && !busy) return <TimeExpired step="quiz" />;
  return (
    <section className={card}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-sans text-3xl font-bold tracking-tight">
            Multiple-choice quiz
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {answered.length} of {writerQuizLength} answered
          </p>
        </div>
        <TimeRemaining seconds={seconds} />
      </header>
      <progress
        className="mt-4 h-2 w-full accent-indigo-700"
        value={answered.length}
        max={writerQuizLength}
        aria-label="Questions answered"
      />
      <nav aria-label="Quiz questions" className="mt-4 flex flex-wrap gap-1.5">
        {assessment.questions.map((item, number) => (
          <button
            key={item.text}
            type="button"
            onClick={() => setIndex(number)}
            disabled={busy || !seconds}
            aria-label={`Question ${number + 1}${answers[number] !== null ? ", answered" : ""}`}
            aria-current={index === number ? "step" : undefined}
            className={cn(
              "size-9 rounded-lg border text-sm font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-indigo-700",
              index === number
                ? "border-indigo-700 bg-indigo-700 text-white"
                : answers[number] !== null
                  ? "border-indigo-200 bg-indigo-100 text-indigo-950"
                  : "border-slate-200 text-slate-700 hover:bg-slate-50",
            )}
          >
            {number + 1}
          </button>
        ))}
      </nav>
      {question && (
        <fieldset
          key={question.text}
          disabled={busy || !seconds}
          className="mt-6 space-y-2"
        >
          <legend className="mb-3 font-semibold leading-7">
            <span className="text-indigo-800">{index + 1}.</span>{" "}
            {question.text}
          </legend>
          {question.options.map((option, choice) => (
            <label
              key={option}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm leading-6",
                answers[index] === choice
                  ? "border-indigo-400 bg-indigo-50"
                  : "border-slate-200 hover:bg-slate-50",
              )}
            >
              <input
                type="radio"
                name={"writer-quiz-" + index}
                checked={answers[index] === choice}
                className="mt-1.5 size-4 shrink-0 accent-indigo-700"
                onChange={() =>
                  save(
                    answers.map((answer, number) =>
                      number === index ? choice : answer,
                    ),
                  )
                }
              />
              <span>{option}</span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={index === 0 || busy || !seconds}
            onClick={() => setIndex(index - 1)}
          >
            <ArrowLeft /> Previous
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={index + 1 === writerQuizLength || busy || !seconds}
            onClick={() => setIndex(index + 1)}
          >
            Next <ArrowRight />
          </Button>
        </div>
        <Button
          type="button"
          className={primary}
          disabled={answered.length !== writerQuizLength || busy || !seconds}
          onClick={() => void submit()}
        >
          {busy ? "Submitting…" : "Submit quiz"}
        </Button>
      </div>
    </section>
  );
}

function EssayStep({ assessment, busy, advance }: StepProps) {
  const seconds = useSecondsLeft(assessment.deadline, assessment.serverNow);
  const {
    text: essay,
    save,
    clear,
  } = useAssessmentDraft(
    "writerswave.essay:" + assessment.applicantId + ":" + assessment.deadline,
    "",
    restoreEssay,
  );
  const [pasteNotice, setPasteNotice] = useState(false);
  const words = writerEssayWordCount(essay);

  async function submit() {
    if (words !== writerEssayWords || !seconds) return;
    if (await advance({ action: "submit-essay", essay })) clear();
  }

  if (!seconds && !busy) return <TimeExpired step="essay" />;
  return (
    <section className={card}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-sans text-3xl font-bold tracking-tight">
            Writing sample
          </h1>
          <p id="essay-instructions" className="mt-1 text-sm text-slate-600">
            Type a {writerEssayWords}-word response directly in the editor.
          </p>
        </div>
        <TimeRemaining seconds={seconds} />
      </header>
      <div className="mt-5 rounded-xl border border-indigo-100 bg-indigo-50 p-4">
        <h2 className="font-sans text-sm font-semibold text-indigo-900">
          Your prompt
        </h2>
        <p className="mt-1 leading-7">{assessment.prompt}</p>
      </div>
      <label className="mt-5 grid gap-2 text-sm font-semibold">
        Your essay
        <Textarea
          value={essay}
          rows={12}
          maxLength={writerEssayMaxLength}
          disabled={busy || !seconds}
          aria-describedby="essay-instructions essay-word-count"
          className="min-h-60 text-base leading-7"
          onChange={(event) => {
            save(event.target.value);
            setPasteNotice(false);
          }}
          onPaste={(event) => {
            event.preventDefault();
            setPasteNotice(true);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setPasteNotice(true);
          }}
        />
      </label>
      {pasteNotice && (
        <p role="status" className="mt-2 text-sm text-amber-900">
          Type your response directly in this editor.
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <span
          id="essay-word-count"
          className={cn(
            "text-sm font-semibold tabular-nums",
            words > writerEssayWords
              ? "text-red-800"
              : words === writerEssayWords
                ? "text-emerald-800"
                : "text-slate-700",
          )}
        >
          {words} / {writerEssayWords} words
        </span>
        <Button
          type="button"
          className={primary}
          disabled={busy || !seconds || words !== writerEssayWords}
          onClick={() => void submit()}
        >
          {busy ? "Submitting…" : "Submit essay for review"}
        </Button>
      </div>
    </section>
  );
}
