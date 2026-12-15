// A short Russian message the learner sends back to the chatbot when its report did not pass the import check. Pure.
import { ANSWER_REVIEW_SCHEMA } from './answer-review';

export function buildFixRequest(problems: string[]): string {
  const list = problems.length ? problems.map((p) => `- ${p}`).join('\n') : '- ответ не удалось прочитать как JSON';
  return `Твой отчёт не прошёл автоматическую проверку приложения. Проблемы:
${list}

Верни отчёт ещё раз: СТРОГО один JSON-объект, без текста до и после, без markdown и блока кода. Копируй id точно из входных данных, verdict только correct, acceptable или incorrect, errorTags только из списка, без чисел и баллов. Форма (для проверки ответов):

${ANSWER_REVIEW_SCHEMA}
`;
}
