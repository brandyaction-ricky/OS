import type { KnowledgeActor } from "./access";
import type { KnowledgeDocument } from "../types";
import type { WorkMapTable } from "./work-map";

export type CanonListDocument = Pick<KnowledgeDocument, "id" | "title" | "folder" | "steward_id" | "review_due_on" | "current_version" | "updated_at"> & { library?: boolean };
/** A role of the 업무 표 with its document; `issue` says why that document is not usable canon (title only for admins). */
/** An AI job pastes a role's canon whole up to 40,000 letters; past this the history belongs in a record document. */
export const LONG_CANON_LETTERS = 30_000;
export interface CanonRole { key: string; id: string; scope: string; issue: string | null; title?: string; letters?: number }
export interface CanonListSnapshot {
  documents: CanonListDocument[];
  people: Array<{ id: string; display_name: string }>;
  proposalDocumentIds: string[];
  actor: KnowledgeActor;
  roles?: CanonRole[];
  /** 작업 지도 tables whose document this person can read as company canon. */
  maps?: WorkMapTable[];
}
