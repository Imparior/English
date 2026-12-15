// «Скоро»: placeholder for screens that later stages build (F, G, H trainings; stats, library, AI, backup, history ...).
import { Block, BlockBody, Button, Buttons, Row, Rows, TopBack, TopRoot } from '../components';
import type { IconName } from '../icons';
import { useNav } from '../router';
import { AppScreen } from './frame';

export interface StubTile { icon: IconName; title: string; sub: string; to?: string }

export function Soon({ title, what, flow, tab, tiles = [] }: { title: string; what?: string; flow?: boolean; tab?: boolean; tiles?: StubTile[] }) {
  const { back, go } = useNav();
  return (
    <AppScreen flow={flow} top={tab ? <TopRoot title={title} /> : <TopBack title={title} onBack={back} />} state="soon">
      <div className="board enter">
        <Block head="СКОРО">
          <BlockBody tight>
            <p className="title">Скоро</p>
            <p className="sec">{what ?? 'Этот раздел появится в одном из следующих обновлений.'}</p>
            {!tab && <Buttons><Button kind="p" onClick={back}>Назад</Button></Buttons>}
          </BlockBody>
        </Block>
        {tiles.length > 0 && <Block head="ЧТО БУДЕТ"><Rows>{tiles.map((t) => <Row key={t.title} lead={t.icon} title={t.title} sub={t.sub} {...(t.to ? { onClick: () => go(t.to!) } : {})} />)}</Rows></Block>}
      </div>
    </AppScreen>
  );
}
