"use client";

import { useState } from "react";
import { usePaper } from "@/hooks/usePapers";
import { formatScore, plural, wholeWords } from "@/lib/formatters";
import type { Paper } from "@/types/paper";
import styles from "./PaperSheet.module.css";

const SCORES = [
  { key: "impact", name: "Impact", what: "Citations, code, models and discussion so far" },
  { key: "momentum", name: "Momentum", what: "How fast citations are arriving" },
  { key: "innovation", name: "Novelty", what: "How far the abstract sits from earlier papers" },
] as const;

/** Only what has happened: a row of zeros says nothing about a paper two days old. */
function reception(paper: Paper): string {
  const { citations, github_impls, hf_models, social_mentions } = paper.metrics;
  const parts = [
    citations && plural(citations, "citation"),
    github_impls && plural(github_impls, "code repository", "code repositories"),
    hf_models && plural(hf_models, "model"),
    social_mentions && plural(social_mentions, "mention"),
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "No citations or mentions yet";
}

function PlainSummary({ id }: { id: string }) {
  const { data, isError } = usePaper(id);
  if (isError) return <p role="alert">The summary could not be loaded. Try again shortly.</p>;
  if (!data) return <p role="status">Fetching the summary.</p>;
  const summary = data.ai_summary;
  if (!summary) return <p>This paper has no summary yet.</p>;
  return (
    <dl className={styles.summary}>
      <dt>What it does</dt>
      <dd>{summary.core_contribution}</dd>
      <dt>Why it matters</dt>
      <dd>{summary.significance_rationale}</dd>
      {summary.limitations?.[0] && (
        <>
          <dt>What to watch for</dt>
          <dd>{summary.limitations[0]}</dd>
        </>
      )}
      <dd className={styles.caution}>Written by a language model. Check it against the paper.</dd>
    </dl>
  );
}

/** The abstract, the plain-words summary on request, and what has happened since. */
export function PaperFacts({ paper }: { paper: Paper }) {
  const [summaryFor, setSummaryFor] = useState<string | null>(null);
  const showSummary = summaryFor === paper.id;
  return (
    <>
      <p className={styles.abstract}>{wholeWords(paper.abstract_snippet)}</p>

      {paper.has_ai_summary && !showSummary && (
        <button type="button" className={styles.ask} onClick={() => setSummaryFor(paper.id)}>
          Explain it in plain words
        </button>
      )}
      {showSummary && <PlainSummary id={paper.id} />}

      <footer className={styles.foot}>
        <p>{reception(paper)}</p>
        <dl>
          {SCORES.map(({ key, name, what }) => (
            <div key={key} title={`${what}. Out of 100.`}>
              <dt>{name}</dt>
              <dd>{formatScore(paper.scores[key])}</dd>
            </div>
          ))}
        </dl>
      </footer>
    </>
  );
}
