export const kindLabels = {
  document: 'Documents',
  'business-operation': 'Business operations',
  feature: 'Features',
  'business-rule': 'Business rules',
  screen: 'Screens',
  endpoint: 'Endpoints',
  test: 'Tests',
} as const;

export type Kind = keyof typeof kindLabels;
export type Role = 'owner' | 'agent' | 'reader' | 'reporter';
export type ProposalState = 'pending' | 'accepted' | 'rejected';

export interface Scope {
  repo: string;
  worktree: string;
  product: string;
}

export interface Inventory {
  has_context: boolean;
  scope: Scope;
  inventory_id: number;
  fingerprint: string;
  files: number;
  indexed_at: string;
}

export interface WorkspaceIndex {
  role: Role;
  workspaces: Inventory[];
}

export type Availability = 'local' | 'production' | 'conditional' | 'staging' | 'unknown';

export interface RecordRef {
  kind: Kind;
  key: string;
}

export interface EntryStep {
  title: string;
  summary: string;
  node?: RecordRef | null;
  evidence?: Evidence[];
}

export interface EntryPath {
  key: string;
  title: string;
  summary: string;
  steps: EntryStep[];
}

export interface RevisionEvent {
  reviewed_at: string;
  reviewer: string;
  reason?: string | null;
  commit?: { sha: string; url: string; author: string; committed_at: string } | null;
}

export interface CatalogNode extends RecordRef {
  title: string;
  summary: string;
  outcome?: string | null;
  domain?: string | null;
  audiences?: string[];
  roles?: string[];
  availability?: Availability | null;
  entry_paths?: EntryPath[];
  evidence: Evidence[];
  version: number;
  current_inventory: boolean;
  history?: { created?: RevisionEvent | null; updated?: RevisionEvent | null };
}

export interface CatalogEdge {
  from: RecordRef;
  to: RecordRef;
  relation: string;
  label: string;
  inverse_label: string;
  evidence: Evidence[];
}

export interface Catalog {
  inventory_id: number;
  publication_id: number | null;
  published_inventory_id: number | null;
  published_at: string | null;
  nodes: CatalogNode[];
  edges: CatalogEdge[];
  truncated: boolean;
}

export interface Prompt {
  kind: Kind;
  guidance: string;
  path_count: number;
  sample_paths: string[];
  accepted_records: number;
}

export interface Plan {
  inventory: Inventory;
  prompts: Prompt[];
}

export interface Evidence {
  path: string;
  anchor?: string | null;
  line?: number | null;
}

export interface Draft {
  kind: Kind;
  key: string;
  title: string;
  summary: string;
  evidence: Evidence[];
}

interface KnowledgeItem {
  kind: Kind;
  record_key: string;
  title: string;
  summary: string;
  evidence: Evidence[];
}

export interface Proposal extends KnowledgeItem {
  id: number;
  inventory_id: number;
  base_version: number;
  state: ProposalState;
  review_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface RecordEntry extends KnowledgeItem {
  proposal_id: number;
  version: number;
  reviewed_fingerprint: string;
  reviewed_inventory_id: number;
  current_inventory: boolean;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function workspacePath(scope: Scope, preview = false): string {
  const prefix = preview ? '/api/v1/preview/workspaces/' : '/api/v1/workspaces/';
  return prefix + [scope.repo, scope.worktree, scope.product].map(encodeURIComponent).join('/');
}

export async function getJson<T>(
  path: string,
  options: { signal?: AbortSignal; body?: unknown; receiptCredential?: string } = {},
): Promise<T> {
  const { signal, body } = options;
  const response = await fetch(path, {
    signal,
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(options.receiptCredential ? { Authorization: 'Bearer ' + options.receiptCredential } : {}),
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    const httpError = 'Contexture returned HTTP ' + response.status + '.';
    const contentType = response.headers.get('Content-Type') ?? '';
    if (contentType.includes('application/json')) {
      const error = await response.json().catch(() => null) as {message?: unknown} | null;
      throw new ApiError(response.status, typeof error?.message === 'string' ? error.message : httpError);
    }
    throw new ApiError(response.status, httpError);
  }

  // A successful write may answer with no body.
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** A refresh rewrites the guide for a moment. Writes made meanwhile only need another try. */
export function refreshing(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409 && /refresh in progress/i.test(error.message);
}

export function errorText(error: unknown): string {
  if (refreshing(error)) return 'Contexture is refreshing the guide. Try again in a moment.';
  if (error instanceof ApiError) return error.message;
  return 'Could not reach Contexture. Check that the local service is running and try again.';
}

export function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? value
    : new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(date);
}

const workspaceChange = 'contexture-workspace-changed';
/** Tell open views that a saved change altered the workspace's records, so they read them again. */
export function workspaceChanged() {
  window.dispatchEvent(new Event(workspaceChange));
}
/** Run when a saved change altered the workspace's records. Returns the unsubscribe function. */
export function onWorkspaceChange(listener: () => void): () => void {
  window.addEventListener(workspaceChange, listener);
  return () => window.removeEventListener(workspaceChange, listener);
}
