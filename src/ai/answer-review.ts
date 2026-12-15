// Prompt for an AI (ChatGPT / Claude) that checks saved answers. Pure: text in, text out, no clock, no DOM, no network.
// The learner pastes the prompt into a chatbot and pastes the JSON answer back (src/stats/report.ts validates it).
// Instructions are in Russian (the learner reads them); the JSON schema and every field name are English only.
import { AI_VERDICTS, ERROR_TAGS } from '../engine';
import { REPORT_FORMAT, REPORT_VERSION } from '../stats/report';
import type { ReviewQueueItem } from '../stats/export';

/** Answers per prompt: more makes chatbots drop or merge entries. Slice the queue with this before building. */
export const REVIEW_BATCH = 30;

/** The JSON the AI must return. English only; shown inside the prompt. */
export const ANSWER_REVIEW_SCHEMA = `{
  "format": "${REPORT_FORMAT}",
  "v": ${REPORT_VERSION},
  "source": "answer-review",
  "reviewer": "<name of the AI, e.g. ChatGPT or Claude>",
  "attemptReviews": [
    {
      "id": "<attempt id, copied exactly from the input>",
      "verdict": "${AI_VERDICTS.join(' | ')}",
      "correctedEn": "<natural English version of the learner's answer; omit when verdict is correct>",
      "noteRu": "<short explanation in Russian, max 200 characters>",
      "errorTags": ["<tag from the list below>"]
    }
  ]
}`;

const TAG_LIST = ERROR_TAGS.map((t) => `${t.tag} (${t.ru})`).join(', ');

/** One input line per answer: compact JSON, only the fields the AI needs. */
export function queueLines(queue: ReviewQueueItem[]): string {
  return queue
    .map((q) => {
      const row: Record<string, unknown> = { id: q.id, promptRu: q.promptRu, promptEn: q.promptEn, answerText: q.answerText, steps: q.steps, acceptedSnapshot: q.acceptedSnapshot, autoVerdict: q.autoVerdict, learnerSelfGrade: q.selfGrade, hints: q.hints || undefined };
      for (const k of Object.keys(row)) if (row[k] === undefined) delete row[k];
      return JSON.stringify(row);
    })
    .join('\n');
}

/** Build the whole prompt for a batch of saved answers (see `buildReviewQueue` in stats/export.ts). Never asks for numeric scores. */
export function buildAnswerReviewPrompt(queue: ReviewQueueItem[]): string {
  const n = queue.length;
  return `Ты проверяешь ответы изучающего американский английский (русскоязычный, уровень от A2 до B2). Ниже ${n} сохранённых ответов, по одному JSON-объекту в строке. Для каждого определи, правильно ли и естественно ли звучит ответ в американском английском.

Правила проверки:
- Оценивай именно answerText (то, что человек написал сам). acceptedSnapshot это лишь примеры допустимых вариантов, а не полный список: другой правильный ответ тоже верный; совпадение с примером не доказывает, что ответ хорош, поэтому проверяй и такие.
- promptRu и promptEn показывают, что человека просили сказать. Ответ должен передавать смысл задания, а не просто быть грамматичным.
- Для ответов с steps (задание из нескольких шагов) дай один вердикт на всю запись: incorrect, если неверен хотя бы один шаг, и назови номер шага в noteRu.
- autoVerdict и learnerSelfGrade это прежние оценки (шаблон и сам ученик). Они могут быть ошибочными, не опирайся на них.
- Орфографические опечатки отмечай тегом spelling. Различия в запятых, регистре букв и сокращениях (I'm / I am) не считай ошибкой.
- Не придумывай ошибок: если ответ верный и естественный, верни correct без поправок.

Вердикты (никаких чисел и баллов не нужно):
- correct: верно и естественно.
- acceptable: понятно и грамматически верно, но носитель сказал бы иначе (неестественно, слишком книжно, мелкая неточность). Дай correctedEn.
- incorrect: есть ошибка, которая меняет смысл или нарушает грамматику. Дай correctedEn.

Верни СТРОГО один JSON-объект и ничего больше: без пояснений до и после, без markdown и без блока кода. Только эти поля и ровно эта форма (названия полей и значения вердикта пиши по-английски):

${ANSWER_REVIEW_SCHEMA}

Требования к ответу:
- Одна запись в attemptReviews на каждый id из входа, в том же порядке; id копируй точно, новых id не придумывай.
- verdict строго один из: ${AI_VERDICTS.join(', ')}.
- correctedEn: на английском, только когда verdict не correct; сохрани мысль ученика, исправь минимум.
- noteRu: коротко по-русски (одно-два предложения, до 200 символов): что не так и почему. Для correct можно опустить.
- errorTags: только из списка ниже, пустой массив для correct. Другие теги будут отброшены. Список: ${TAG_LIST}.
- Никаких других полей.

Ответы для проверки:
${queueLines(queue)}
`;
}
