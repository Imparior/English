// Prompts for voice practice with ChatGPT and for reviewing exported recordings. Pure text builders. English for the chatbot, JSON schema English only.
import { ERROR_TAG_IDS } from '../engine';
import { REPORT_FORMAT, REPORT_VERSION } from '../stats/report';

export type PracticeTopic = 'weak' | 'due' | 'free';
export interface PracticeConstruction { id: string; pattern: string; meaningRu: string; pitfall?: string }

export const PRACTICE_TOPICS: { value: PracticeTopic; label: string }[] = [{ value: 'weak', label: 'Слабые места' }, { value: 'due', label: 'Повторение' }, { value: 'free', label: 'Свободно' }];

const schema = (source: string, recordings: boolean) => `{
  "format": "${REPORT_FORMAT}",
  "v": ${REPORT_VERSION},
  "source": "${source}",
  "reviewer": "ChatGPT",${recordings ? `
  "recordingId": "<the recording id from the file list when the report is about exactly one recording, otherwise null>",
  "recordingIds": ["<every recording id the report covers, copied exactly from the file list>"],` : `
  "recordingId": null,`}
  "summary": "<2-3 sentences for the learner, in Russian>",
  "items": [
    {
      "constructionId": "<id from the list above, copied exactly>",
      "used": true,
      "result": 0,
      "errorTags": ["<tag>"],
      "note": "<one sentence in Russian: what was wrong or good>",
      "quote": "<the learner's own words in English that the note is about>"
    }
  ],
  "strengths": ["<short, in Russian>"],
  "nextFocus": ["<short, in Russian>"]
}`;

const RESULT_RULES = `"result" is an integer: 0 = used but wrong, 1 = used with a clear mistake, 2 = used correctly, 3 = used correctly and naturally. No other numbers, no percentages.
- "used" is true when I tried to use the construction. If I never used it, either leave the item out or write "used": false (then "result" is ignored and the item is only a note, it is not a failed answer). One item per construction: never list the same id twice.`;

/** The text the learner pastes into ChatGPT voice mode. `constructions` are the targets (weak spots, due reviews, or the open ones for free talk). */
export function buildVoicePracticePrompt(o: { topic: PracticeTopic; constructions: PracticeConstruction[] }): string {
  const list = o.constructions.length
    ? o.constructions.map((c) => `- ${c.id}: ${c.pattern} (${c.meaningRu})${c.pitfall ? ` [Russian speakers often: ${c.pitfall}]` : ''}`).join('\n')
    : '- (no target constructions: talk freely)';
  const focus = o.topic === 'weak' ? 'These are my weak spots. Make me use each of them, one at a time.' : o.topic === 'due' ? 'These are due for review. Make me use each of them once.' : 'Free conversation. These are constructions I am learning; steer the talk so I can use them, but do not force it.';
  return `You are my American English speaking partner. Talk to me by voice, in American English.
Level: I understand well, I speak slowly. My native language is Russian.
${focus}
Target constructions:
${list}
Rules:
- Ask short questions about daily life, work in the US and hobbies. One question at a time, then wait for me.
- Do not correct me during the conversation. Keep a private list of what I said.
- Talk for about 5 minutes, then stop and tell me you will write the report.
- At the end write the report as ONLY one JSON object (no text before or after, no markdown fence), exactly this shape:
${schema('voice-practice', false)}
- ${RESULT_RULES}
- "errorTags" only from this list: ${ERROR_TAG_IDS.join(', ')}. Empty array when there is no error.
- Write one item per target construction that I tried to use. Leave out constructions I did not use (or give them "used": false).
- "note", "summary", "strengths" and "nextFocus" are in Russian; "quote" is my exact English.
`;
}

export interface RecordingPromptItem { id: string; file: string; mode?: string; note: string }

/** README.txt of the recordings pack: what the files are and the report to return. */
export function buildRecordingReviewPrompt(o: { recordings: RecordingPromptItem[]; constructions: PracticeConstruction[] }): string {
  const files = o.recordings.map((r) => `- ${r.file} (recording id ${r.id}${r.mode ? `, mode ${r.mode}` : ''}): task text in ${r.note}`).join('\n');
  const list = o.constructions.length ? o.constructions.map((c) => `- ${c.id}: ${c.pattern} (${c.meaningRu})`).join('\n') : '- (see the target constructions in each task text)';
  return `You are checking spoken American English from a Russian-speaking learner.
Listen to the audio files in the audio/ folder. For each one, read its task text in prompts/ and metadata.json (what the learner was asked to say, the measured pace and pauses).
Files:
${files}
Target constructions:
${list}
Check: is the English grammatical and natural? Did the learner use the target constructions? Is the meaning of the task answered?
Do not rate pronunciation with numbers or percentages. Mention clear pronunciation problems in a note if you hear them.
Return ONLY one JSON object (no text before or after, no markdown fence), combining all recordings, exactly this shape:
${schema('audio-analysis', true)}
- ${RESULT_RULES}
- "errorTags" only from this list: ${ERROR_TAG_IDS.join(', ')}.
- One item per target construction the learner tried to use ("used": false for one never used). Copy the recording id or ids exactly from the file list into "recordingId" / "recordingIds". "note", "summary", "strengths" and "nextFocus" are in Russian; "quote" is the learner's exact English.
`;
}
