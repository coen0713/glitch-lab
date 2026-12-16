import { useLab, type Tab } from '../state/store';
import { HazardPage } from './pages/HazardPage';
import { LogicPage } from './pages/LogicPage';
import { SequentialPage } from './pages/SequentialPage';

const TABS: [Tab, string][] = [
  ['logic', 'Expression & K-map'],
  ['hazards', 'Hazards & timing'],
  ['sequential', 'Sequential'],
  ['practice', 'Practice'],
];

export function App() {
  const tab = useLab((s) => s.doc.tab);
  const setTab = useLab((s) => s.setTab);
  return (
    <>
      <header className="topbar">
        <h1>Glitch Lab</h1>
        <nav aria-label="Main">
          {TABS.map(([id, name]) => (
            <button
              key={id}
              aria-current={id === tab ? 'page' : undefined}
              onClick={() => setTab(id)}
            >
              {name}
            </button>
          ))}
        </nav>
      </header>
      <main>
        {tab === 'logic' && <LogicPage />}
        {tab === 'hazards' && <HazardPage />}
        {tab === 'sequential' && <SequentialPage />}
      </main>
    </>
  );
}
