import { useRef, type ReactNode } from 'react';
import { EXAMPLES, type Example } from '../state/examples';
import { docFromJson, docLink, docToJson } from '../state/share';
import { defaultDoc, useLab, type Tab } from '../state/store';
import { download } from '../utils/exportImage';
import { copyLink } from './copyLink';

const TABS: [Tab, string][] = [
  ['logic', 'Expression & K-map'],
  ['hazards', 'Hazards & timing'],
  ['sequential', 'Sequential'],
  ['practice', 'Practice'],
];

interface Props {
  onExample: (e: Example | null) => void;
  /** Shows a short message at the bottom of the window. */
  notify: (text: string) => void;
}

/** A dropdown that closes after a choice. */
function Menu({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const close = () => {
    if (ref.current) ref.current.open = false;
  };
  return (
    <details
      className="menu"
      ref={ref}
      onClick={(e) => {
        if ((e.target as Element).closest('button')) close();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        close();
        ref.current?.querySelector('summary')?.focus();
      }}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <summary>{label}</summary>
      <div>{children}</div>
    </details>
  );
}

export function TopBar({ onExample, notify }: Props) {
  const tab = useLab((s) => s.doc.tab);
  const setTab = useLab((s) => s.setTab);
  const load = useLab((s) => s.load);
  const projector = useLab((s) => s.projector);
  const toggleProjector = useLab((s) => s.toggleProjector);
  const file = useRef<HTMLInputElement>(null);

  const share = async () => {
    const ok = await copyLink(docLink(useLab.getState().doc));
    notify(ok ? 'Link copied.' : 'Copying was blocked. The link is now in the address bar.');
  };
  const open = async (f: File | undefined) => {
    if (!f) return;
    try {
      load(docFromJson(await f.text()));
      onExample(null);
      notify(`Opened ${f.name}.`);
    } catch (e) {
      notify((e as Error).message);
    }
  };

  return (
    <header className="topbar">
      <h1>Glitch Lab</h1>
      <nav aria-label="Main">
        {TABS.map(([id, name]) => (
          <button
            key={id}
            aria-current={id === tab ? 'page' : undefined}
            onClick={() => {
              setTab(id);
              onExample(null);
            }}
          >
            {name}
          </button>
        ))}
      </nav>
      <Menu label="Examples">
        {EXAMPLES.map((e) => (
          <button
            key={e.id}
            onClick={() => {
              load(e.doc());
              onExample(e);
            }}
          >
            {e.name}
          </button>
        ))}
      </Menu>
      <Menu label="File">
        <button onClick={() => void share()}>Copy share link</button>
        <button
          onClick={() =>
            download('glitch-lab.json', docToJson(useLab.getState().doc), 'application/json')
          }
        >
          Save to file
        </button>
        <button onClick={() => file.current?.click()}>Open file…</button>
        <button
          onClick={() => {
            load({ ...defaultDoc(), tab });
            onExample(null);
            history.replaceState(null, '', window.location.pathname);
          }}
        >
          Start over
        </button>
      </Menu>
      <button aria-pressed={projector} onClick={toggleProjector} title="Keyboard shortcut: P">
        Projector
      </button>
      <input
        ref={file}
        type="file"
        accept=".json,application/json"
        hidden
        aria-label="Open a Glitch Lab file"
        onChange={(e) => {
          void open(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </header>
  );
}
