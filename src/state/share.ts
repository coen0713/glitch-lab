import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string';
import { PROBLEM_KINDS, type ProblemKind } from '../engine/problems/problems';
import { defaultDoc, type LabDoc } from './store';
import { readDoc } from './validate';

const VERSION = 1;
/** Far above any real document, but small enough to reject junk quickly. */
const MAX_TEXT = 2_000_000;

export const docToJson = (doc: LabDoc) =>
  JSON.stringify({ app: 'glitch-lab', version: VERSION, doc });

/** Parses a saved file or link. Throws an error with a readable message when it is not valid. */
export function docFromJson(text: string): LabDoc {
  if (text.length > MAX_TEXT) throw new Error('This file is too large to be a Glitch Lab file.');
  let data: { app?: unknown; version?: unknown; doc?: unknown } | null;
  try {
    data = JSON.parse(text) as typeof data;
  } catch {
    throw new Error('This is not a Glitch Lab file.');
  }
  if (data?.app !== 'glitch-lab') throw new Error('This is not a Glitch Lab file.');
  if (data.version !== VERSION)
    throw new Error('This was saved by a different version of Glitch Lab.');
  return readDoc(data.doc);
}

const page = () => window.location.href.split('#')[0];
export const docLink = (doc: LabDoc) =>
  `${page()}#s=${compressToEncodedURIComponent(docToJson(doc))}`;
export const practiceLink = (kind: ProblemKind, seed: number) =>
  `${page()}#practice=${kind}.${seed}`;

/** Reads the part of the address after #. Returns null when it holds no shared state. */
export function docFromHash(hash: string): LabDoc | null {
  const practice = /^#practice=([a-z]+)\.(\d{1,9})$/.exec(hash);
  if (practice) {
    const kind = PROBLEM_KINDS.find((k) => k === practice[1]);
    if (!kind) throw new Error('This link names a problem type that does not exist.');
    return { ...defaultDoc(), tab: 'practice', practice: { kind, seed: Number(practice[2]) } };
  }
  if (!hash.startsWith('#s=')) return null;
  const text = decompressFromEncodedURIComponent(hash.slice(3));
  if (!text) throw new Error('This link is damaged or incomplete.');
  return docFromJson(text);
}
