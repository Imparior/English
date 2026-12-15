// AiProvider: how a prompt reaches an AI and how its answer comes back. Pure types + the Manual provider (copy / paste by the learner).
// An API provider (a later stage) implements the same interface and returns `reply` directly. This layer never does network calls.

export type AiTask = 'answer-review' | 'voice-practice' | 'recording-review';

export interface AiRequest {
  task: AiTask;
  /** The full text for the AI (built by this layer's prompt builders). */
  prompt: string;
  /** Attempt ids (answer-review) or recording ids the answer must refer to. */
  refs?: string[];
  /** Files that go with the prompt (the recordings pack): names only, the UI attaches the bytes. */
  attachments?: string[];
}

/** `handoff`: the learner carries the prompt to a chatbot and pastes the reply back (Manual). `reply`: the provider answered itself (API). */
export type AiSubmission =
  | { status: 'handoff'; provider: string; prompt: string; steps: string[] }
  | { status: 'reply'; provider: string; text: string };

export interface AiProvider {
  readonly id: string;
  /** manual = a person moves the text; api = the provider calls a model (needs network, a key and the learner's consent). */
  readonly kind: 'manual' | 'api';
  submit(req: AiRequest): Promise<AiSubmission>;
}

const STEPS: Record<AiTask, string[]> = {
  'answer-review': ['Скопируй промпт', 'Вставь его в ChatGPT или Claude', 'Скопируй ответ целиком', 'Вставь ответ во вкладку «Импорт отчёта»'],
  'voice-practice': ['Скопируй промпт', 'Вставь его в голосовой режим ChatGPT и поговори', 'Попроси отчёт JSON в конце', 'Вставь отчёт во вкладку «Импорт отчёта»'],
  'recording-review': ['Скачай архив записей', 'Приложи файлы к чату и вставь промпт из README.txt', 'Скопируй ответ целиком', 'Вставь ответ во вкладку «Импорт отчёта»'],
};

/** The provider used now: nothing leaves the device by itself. */
export const manualProvider: AiProvider = {
  id: 'manual', kind: 'manual',
  async submit(req) { return { status: 'handoff', provider: 'manual', prompt: req.prompt, steps: STEPS[req.task] }; },
};
