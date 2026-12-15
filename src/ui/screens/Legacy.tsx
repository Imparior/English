// Screens of stages 1-2 (recorder, voice lab, storage) inside the new shell. Their own header is hidden; the shell's TopBar replaces it.
import { type ReactNode } from 'react';
import { IconButton, TopBack, TopRoot } from '../components';
import { useNav } from '../router';
import { Record as RecordScreen } from '../Record';
import { Storage } from '../Storage';
import { VoiceLab } from '../VoiceLab';
import { AppScreen } from './frame';

const Wrap = ({ children }: { children: ReactNode }) => <div className="legacy">{children}</div>;

export function RecordTab() {
  const { go, back } = useNav();
  return <AppScreen top={<TopRoot title="Голос" right={<IconButton name="lab" label="Голосовая лаборатория" onClick={() => go('lab')} />} />} state="idle"><Wrap><RecordScreen onBack={back} /></Wrap></AppScreen>;
}
export function LabScreen() {
  const { back } = useNav();
  return <AppScreen top={<TopBack title="Голосовая лаборатория" onBack={back} />} state="result"><Wrap><VoiceLab onBack={back} /></Wrap></AppScreen>;
}
export function StorageScreen() {
  const { back } = useNav();
  return <AppScreen top={<TopBack title="Хранилище" onBack={back} />} state="normal"><Wrap><Storage onBack={back} /></Wrap></AppScreen>;
}
