import { useCallback, useEffect, useState } from 'react';
import type { Example } from '../state/examples';
import { docFromHash } from '../state/share';
import { defaultDoc, useLab } from '../state/store';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HazardPage } from './pages/HazardPage';
import { LogicPage } from './pages/LogicPage';
import { PracticePage } from './pages/PracticePage';
import { SequentialPage } from './pages/SequentialPage';
import { TopBar } from './TopBar';

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable ||
    t instanceof HTMLTextAreaElement ||
    t instanceof HTMLSelectElement ||
    (t instanceof HTMLInputElement && !['checkbox', 'range'].includes(t.type)));

export function App() {
  const tab = useLab((s) => s.doc.tab);
  const load = useLab((s) => s.load);
  const revision = useLab((s) => s.revision);
  const projector = useLab((s) => s.projector);
  const toggleProjector = useLab((s) => s.toggleProjector);
  const [example, setExample] = useState<Example | null>(null);
  const [toast, setToast] = useState('');

  const notify = useCallback((text: string) => setToast(text), []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    const read = () => {
      try {
        const doc = docFromHash(window.location.hash);
        if (!doc) return;
        load(doc);
        setExample(null);
      } catch (e) {
        notify((e as Error).message);
      }
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [load, notify]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'p' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!isTyping(e.target)) toggleProjector();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [toggleProjector]);
  useEffect(() => {
    document.documentElement.classList.toggle('projector', projector);
  }, [projector]);

  return (
    <>
      <TopBar onExample={setExample} notify={notify} />
      <main key={revision}>
        {example && (
          <p className="example-note">
            <span>
              <b>{example.name}.</b> {example.about}
            </span>
            <button onClick={() => setExample(null)} aria-label="Dismiss this note">
              ✕
            </button>
          </p>
        )}
        <ErrorBoundary key={tab} onReset={() => load({ ...defaultDoc(), tab })}>
          {tab === 'logic' && <LogicPage />}
          {tab === 'hazards' && <HazardPage />}
          {tab === 'sequential' && <SequentialPage />}
          {tab === 'practice' && <PracticePage />}
        </ErrorBoundary>
      </main>
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}
