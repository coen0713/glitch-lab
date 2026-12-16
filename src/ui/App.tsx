import { useState } from 'react';

const TABS = ['Expression & K-map', 'Hazards & timing', 'Sequential', 'Practice'];

export function App() {
  const [tab, setTab] = useState(0);
  return (
    <>
      <header className="topbar">
        <h1>Glitch Lab</h1>
        <nav aria-label="Main">
          {TABS.map((t, i) => (
            <button key={t} aria-current={i === tab ? 'page' : undefined} onClick={() => setTab(i)}>
              {t}
            </button>
          ))}
        </nav>
      </header>
      <main>
        <h2>{TABS[tab]}</h2>
      </main>
    </>
  );
}
