import { useId } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, Check } from "lucide-react";
import { writerGuideArticles } from "@/lib/writer-guide-content";
import {
  writerGuideTopicIds,
  writerGuideTopics,
  type WriterGuideTopic,
} from "@/lib/writer-guide-topics";

export default function WriterGuide({ topic }: { topic: WriterGuideTopic }) {
  const navigate = useNavigate();
  const titleId = useId();
  const guide = writerGuideArticles[topic];
  return (
    <section className="ww-guide" aria-labelledby={titleId}>
      <div className="ww-guide-heading">
        <h1
          id={titleId}
          className="font-sans text-[1.4rem] font-bold tracking-tight"
        >
          Writing Guide
        </h1>
        <label className="ww-guide-picker">
          <span>Topic</span>
          <select
            value={topic}
            onChange={(event) => {
              void navigate({
                to: "/writers",
                search: {
                  view: "guide",
                  guide: event.target.value as WriterGuideTopic,
                },
              });
            }}
          >
            {writerGuideTopicIds.map((id) => (
              <option key={id} value={id}>
                {writerGuideTopics[id]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <article className="ww-guide-article">
        <div className="ww-guide-lead">
          <h2 className="font-sans text-2xl font-bold tracking-tight">
            {writerGuideTopics[topic]}
          </h2>
          <p>{guide.introduction}</p>
        </div>
        <div className="ww-guide-body">
          {guide.sections.map(({ title, text }) => (
            <section key={title} className="ww-guide-section">
              <h3 className="font-sans text-base font-bold">{title}</h3>
              <p>{text}</p>
            </section>
          ))}
          <section className="ww-guide-checklist">
            <h3 className="font-sans text-base font-bold">Quick checklist</h3>
            <ul>
              {guide.checklist.map((item) => (
                <li key={item}>
                  <Check
                    className="mt-0.5 size-4 shrink-0 text-emerald-800"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="ww-guide-resources">
            <h3 className="font-sans text-base font-bold">Resources</h3>
            <ul>
              {guide.resources.map(({ title, publisher, href }) => (
                <li key={href}>
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    <span>
                      <span className="block font-semibold">{title}</span>
                      <span className="block text-xs text-slate-600">
                        {publisher}
                      </span>
                    </span>
                    <ArrowUpRight
                      className="mt-0.5 size-4 shrink-0"
                      aria-hidden="true"
                    />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </article>
    </section>
  );
}
