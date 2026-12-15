// AppScreen: Screen + the numbers the shell shows (due badge, weak count).
import { type ReactNode } from 'react';
import { dueStates, isWeak } from '../../engine';
import { Screen } from '../components';
import { useApp } from '../app-data';
import { useRoute } from '../router';

export function AppScreen({ top, flow, children, layers, state }: { top: ReactNode; flow?: boolean; children: ReactNode; layers?: ReactNode; state?: string }) {
  const route = useRoute();
  const app = useApp();
  const due = dueStates(app.learner.skills, Date.now()).length;
  const weak = Object.values(app.learner.progress).filter(isWeak).length;
  return <Screen route={route} top={top} flow={flow} layers={layers} due={due} weakCount={weak} state={state}>{children}</Screen>;
}
