import * as fs from 'fs';
import * as path from 'path';
import { getChatModel, extractText } from './langchain-client';

const PROMPT_TEMPLATE = fs.readFileSync(path.join(__dirname, '..', 'prompts', 'judge-relevance.md'), 'utf8');

export interface JudgeCandidate {
  title: string;
  snippet: string;
}

export interface JudgeVerdict {
  satisfies: boolean;
  reason: string;
}

export interface EnsembleVerdict {
  satisfies: boolean;
  agreementRate: number;
  votes: JudgeVerdict[];
}

export async function judgeOnce(query: string, candidate: JudgeCandidate): Promise<JudgeVerdict> {
  const model = await getChatModel('judge');
  const prompt = PROMPT_TEMPLATE
    .replace('{{query}}', query)
    .replace('{{title}}', candidate.title)
    .replace('{{snippet}}', candidate.snippet);

  const response = await model.invoke(prompt);
  const text = extractText(response);
  const satisfies = /VERDICT:\s*yes/i.test(text);
  const reasonMatch = text.match(/VERDICT:\s*(?:yes|no)\s*\n(.+)/i);

  return { satisfies, reason: reasonMatch?.[1]?.trim() ?? text.trim() };
}

/**
 * Not used for the loop's per-iteration scoring (that's cheap, deterministic
 * exact-ID matching against the golden set's expectedResultIds - see
 * 06-loop/run-eval.ts). This is for setup-time judgment calls where there's
 * no frozen ground truth yet: verifying a newly-generated golden query
 * (02-golden-set) and measuring how noisy the judge itself is
 * (03-judge-calibration) before the loop trusts any score delta as real.
 */
export async function judgeEnsemble(
  query: string,
  candidate: JudgeCandidate,
  votes = 3,
): Promise<EnsembleVerdict> {
  const results = await Promise.all(Array.from({ length: votes }, () => judgeOnce(query, candidate)));
  const yesCount = results.filter((v) => v.satisfies).length;
  return {
    satisfies: yesCount > votes / 2,
    agreementRate: Math.max(yesCount, votes - yesCount) / votes,
    votes: results,
  };
}
