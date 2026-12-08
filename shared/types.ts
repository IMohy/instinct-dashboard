// The contract between the collector that pushes and the page that renders.
// Both sides import this file: the browser bundle compiles it, and the agent
// scripts type-check against it with JSDoc, so a shape change breaks the build
// instead of the page.

export type StreamState = 'working' | 'waiting' | 'quiet' | 'stopped';

export interface StreamLink {
  label: string;
  url: string;
}

export interface Stream {
  slug: string;
  name: string;
  state: StreamState | string;
  state_label?: string;
  summary?: string | null;
  note?: string | null;
  last_active?: string | null;
  updates_window?: number | null;
  links?: StreamLink[];
}

export interface Todo {
  title: string;
  owner?: string;
  age_minutes?: number;
}

export interface ActivityItem {
  ts: string;
  who?: string;
  text: string;
  kind?: string;
}

export interface TimelineBucket {
  label: string;
  count: number;
}

export interface UsageStream {
  name: string;
  percent_used?: number | null;
  units_used?: number | null;
  units_total?: number | null;
}

export interface Usage {
  percent_used?: number | null;
  percent_remaining?: number | null;
  streams?: UsageStream[];
  updated_at?: string | null;
  day_end?: string | null;
}

export interface Counts {
  streams?: number;
  working?: number;
  waiting?: number;
  open_todos?: number;
  updates?: number;
}

export interface StatusPayload {
  generated_at: string;
  window_hours?: number;
  counts?: Counts;
  streams?: Stream[];
  todos?: Todo[];
  activity?: ActivityItem[];
  timeline?: TimelineBucket[];
  usage?: Usage;
}

export interface StatusResponse {
  payload: StatusPayload | null;
  age_seconds?: number | null;
  received_at?: string | null;
  stale?: boolean;
  paused?: Record<string, boolean>;
}

export type CommandState =
  | 'received'
  | 'running'
  | 'needs_confirmation'
  | 'done'
  | 'failed'
  | 'canceled';

export interface CommandOutcome {
  message?: string;
}

export interface Command {
  id: string;
  text: string;
  state: CommandState | string;
  created_at: string;
  outcome?: CommandOutcome | null;
}

export interface CommandsResponse {
  commands: Command[];
  paused?: Record<string, boolean>;
}

export interface PrItem {
  number: number;
  title: string;
  draft?: boolean;
  updated_at?: string | null;
}

export interface RepoPrs {
  open?: number;
  merged?: number;
  items?: PrItem[];
}

export interface Commit {
  sha: string;
  message: string;
  date?: string | null;
}

export interface RepoInfo {
  repo: string;
  error?: string;
  commits?: Commit[];
  prs?: RepoPrs;
}

export interface GithubData {
  repos: RepoInfo[];
}
