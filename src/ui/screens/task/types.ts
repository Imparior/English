import type { ReactNode } from 'react';
import type { LearnerState } from '../../../engine';
import type { Outcome, ResolvedTask } from '../../../session';
import type { Settings, StoredSession } from '../../../storage';

/** What the host tells a trainer after saving the attempt. */
export interface SaveInfo {
  /** Ladder stage (1..8) of the construction after the attempt, and when it is due again. */
  stage: number;
  nextReview: string;
}

export interface TrainerProps {
  rt: ResolvedTask;
  session: StoredSession;
  learner: LearnerState;
  settings: Settings;
  /** The SessionQueue block for the wide right pane. */
  queue: ReactNode;
  /** Save the attempt (once per task, a repeated call returns the same promise): attempt + learner + session in one transaction. Does not leave the task.
   * Never rejects; a failure is shown by the host with a retry button, and `next()` stays on the task until the attempt is saved. */
  save(o: Outcome): Promise<SaveInfo>;
  /** Move on to the next task (or the summary). */
  next(): Promise<void>;
  /** Skip the task without an attempt (voice tasks: no microphone, no place to talk). */
  skip?(): Promise<void>;
  /** Tell the host the learner has an unchecked answer (Back asks first). */
  setDirty(b: boolean): void;
  /** A save or the move to the next task is running: disable the buttons that would start it again. */
  busy: boolean;
}
