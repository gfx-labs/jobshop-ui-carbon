import { timestampDate, type Timestamp } from "@bufbuild/protobuf/wkt";
import { ConnectError, createClient, type Interceptor } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import {
  DeskService,
  type AttentionItem as ProtoAttentionItem,
  type ChatSession as ProtoChatSession,
  type Embed as ProtoEmbed,
  type GatewayRecord as ProtoGatewayRecord,
  type MessageOrigin as ProtoMessageOrigin,
  type RoomBinding as ProtoRoomBinding,
  type SessionEvent as ProtoSessionEvent,
} from "./gen/jobshop/desk/v1/desk_pb.js";
import { bytesEqual, createTimedAbortSignal, slimOverviewResponse } from "./liveSnapshots";

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code = "internal") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export interface AttachmentContent {
  name: string;
  mime_type: string;
  data: Uint8Array | string;
}

export interface QuestionOption {
  id: number;
  title: string;
  description?: string;
  recommended?: boolean;
}

export interface AttentionItem {
  kind: string;
  id: string;
  title: string;
  why?: string;
  project?: string;
  repo?: string;
  owner?: string;
  since?: string;
  ref?: string;
  url?: string;
  summary?: string;
  context?: string;
  options?: QuestionOption[];
}

export interface AttentionResult {
  items: AttentionItem[];
}

export interface AttentionChatParams {
  kind: string;
  id: string;
  title?: string;
  why?: string;
}

export interface AttentionAnswerParams {
  expected_title?: string;
  kind: string;
  id: string;
  option: number;
  note?: string;
}

export interface AttentionChatResult {
  kind: string;
  id: string;
  key: string;
  session: string;
  pool: string;
  started?: boolean;
}

export interface MessageOrigin {
  gateway: string;
  channel: string;
  message_id?: string;
  author?: string;
  author_id?: string;
}

export interface RoomBinding {
  gateway: string;
  channel: string;
  session: string;
  label?: string;
  direction: "bidirectional" | "inbound" | "outbound" | string;
  relay_humans: boolean;
  source?: string;
  meta?: Record<string, string>;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

export interface BindRoomParams {
  session: string;
  gateway: string;
  channel: string;
  label?: string;
  direction?: "bidirectional" | "inbound" | "outbound" | string;
  relay_humans?: boolean;
  meta?: Record<string, string>;
}

export interface GatewayRecord {
  name: string;
  kind: string;
  label?: string;
  enabled: boolean;
  config?: Record<string, unknown>;
  status?: string;
  error?: string;
  source?: string;
  last_seen_at?: string;
  updated_by?: string;
  updated_at?: string;
}

export interface UpsertGatewayParams {
  name: string;
  kind: string;
  label?: string;
  enabled?: boolean;
  config?: Record<string, unknown>;
  status?: string;
  error?: string;
}

export interface Embed {
  id: string;
  label: string;
  url: string;
  sandbox?: string;
  allow?: string;
}

export interface PromptMessage {
  id: string;
  from: string;
  text: string;
  origin?: MessageOrigin;
  passive?: boolean;
}

export interface SessionImage {
  mime_type: string;
  data: string;
}

export interface ToolSummary {
  id: string;
  title?: string;
  status: string;
  input?: string;
  output?: string;
  target?: string;
  intent?: string;
}

export interface Usage {
  used: number;
  size: number;
}

export interface SessionEvent {
  session: string;
  seq?: number;
  first?: number;
  time?: string;
  type: string;
  text?: string;
  images?: SessionImage[];
  context?: string;
  messages?: PromptMessage[];
  raw_prompt?: string;
  tool?: ToolSummary;
  stop_reason?: string;
  error?: string;
  status?: string;
  resolution?: string;
  usage?: Usage;
}

export interface Ticket {
  id: string;
  project: string;
  kind: string;
  title: string;
  body?: string;
  status: string;
  resolution?: string;
  priority?: number;
  fence?: number;
  revision?: number;
  pool?: string;
  holder?: string;
  parent_id?: string;
  labels?: string[];
  fields?: Record<string, unknown>;
  meta?: Record<string, unknown>;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
  closed_at?: string;
}

export interface Edge {
  from: string;
  to: string;
  kind: string;
}

export interface Comment {
  id: number;
  ticket_id: string;
  author: string;
  body: string;
  created_at: string;
}

export interface HistoryEntry {
  seq: number;
  ticket_id: string;
  at: string;
  actor: string;
  op: string;
  revision: number;
  diff?: Record<string, unknown>;
}

export interface ShowResult {
  ticket: Ticket;
  edges?: Edge[];
  comments?: Comment[];
  history?: HistoryEntry[];
}

export interface HolderInfo {
  id: string;
  pool?: string;
  alive?: boolean;
  busy?: boolean;
  tool?: string;
}

export interface TraceNode {
  id: string;
  kind?: string;
  title: string;
  status: string;
  resolution?: string;
  pool?: string;
  holder?: string;
  session?: HolderInfo;
  children?: TraceNode[];
}

export interface GraphResult {
  root: string;
  requested?: string;
  nodes?: Ticket[];
  edges?: Edge[];
}

export interface RunResult {
  run: Ticket;
  steps?: Ticket[];
  state?: string;
}

export interface SessionInfo {
  id: string;
  display_name?: string;
  ticket?: Ticket;
  alive: boolean;
  busy?: boolean;
}

export interface SessionSendResult {
  session: string;
  message: { id: string };
  started?: boolean;
}

export interface SessionCancelResult {
  id: string;
  cancelled: boolean;
}

export interface SystemStatus {
  last_tick?: string;
  tick_seconds: number;
  steps?: Record<string, number>;
  p95_seconds: number;
  samples: number;
}

export interface PoolScale {
  name: string;
  project?: string;
  labels?: string[];
  min: number;
  max: number;
  priority?: number;
  target?: number;
  desired: number;
  open: number;
  working: number;
  idle: number;
  cordoned: number;
  drained?: boolean;
  parked?: number;
}

export interface PoolStatusResult {
  quarantined?: Record<string, string>;
  paused?: Record<string, string>;
  outages?: Record<string, { identity?: string; last?: string; since?: string }>;
  pools?: PoolScale[];
  host_max?: number;
  disabled?: string[];
}

export interface ResourceUse {
  key: string;
  capacity?: number;
  held: number;
  waiting: number;
}

export interface ResourceListResult {
  slots?: Array<{ key: string; holder?: string; ticket?: string; since?: string }>;
  use?: ResourceUse[];
}

export interface IngestWorker {
  worker: string;
  last_seen?: string;
  claimed?: number;
  admitted?: number;
}

export interface IngestWorkersResult {
  mode: string;
  workers?: IngestWorker[];
  counts?: Record<string, number>;
}

export interface SystemViewResponse {
  status: SystemStatus;
  pools: PoolStatusResult;
  resources: ResourceListResult;
  sessions: SessionInfo[];
  ingest: IngestWorkersResult;
  automation?: {
    triggers?: Array<{ name: string; kind?: string; state?: string; last_run?: string }>;
    invocations?: Array<{
      key: string;
      state?: string;
      trigger?: string;
      run?: string;
      error?: string;
    }>;
  };
}

export interface Learning {
  id: number;
  kind: string;
  summary: string;
  fix?: string;
  scope: string;
  ticket?: string;
  session?: string;
  source: string;
  status: string;
  pr?: string;
  gate?: string;
  created_at: string;
  duplicate_of?: number;
  duplicates?: number;
}

export interface MemoryEdit {
  id: number;
  pr?: string;
  path?: string;
  learnings?: number[];
  pools?: string[];
  merged_at?: string;
  state: string;
  reason?: string;
  evaluated_at?: string;
  created_at: string;
}

export interface ImprovementsResponse {
  learnings: Learning[];
  edits: MemoryEdit[];
}

export interface DeskWhoami {
  user?: string;
  role?: "viewer" | "operator" | "admin" | string;
  projects?: string[];
  tags?: string[];
  chat_pools?: string[];
  api_version?: string;
}

export interface ChatSession {
  id: string;
  key: string;
  pool?: string;
  title?: string;
  alive: boolean;
  state: "working" | "idle" | "suspended" | "archived" | string;
  named?: boolean;
  room?: boolean;
  reply_mode?: "always" | "mention" | string;
  prompt?: string;
  parent_session?: string;
  root_seq?: number;
  root_message?: string;
  thread_count?: number;
  bindings?: RoomBinding[];
  updated: string;
}

export interface ChatListResponse {
  pool: string;
  pools?: string[];
  sessions: ChatSession[];
}

export interface OverviewResponse {
  runs: RunResult[];
  truncated: boolean;
}

export interface SessionEventsPage {
  events: SessionEvent[];
  first: number;
}

export interface TicketViewResponse extends ShowResult {
  inspected?: Ticket;
  inspection?: ShowResult;
  graph?: GraphResult;
  run?: RunResult;
  trace?: TraceNode;
  sessions?: Record<string, HolderInfo>;
}

export interface ChatSendBody {
  session?: string;
  key?: string;
  text: string;
  interrupt?: boolean;
  no_reply?: boolean;
  reply?: boolean;
  refs?: string[];
  attachments?: AttachmentContent[];
}

export interface ChatManageBody {
  action: string;
  id?: string;
  pool?: string;
  key?: string;
  name?: string;
  text?: string;
  context?: string;
  prompt?: string;
  reply_mode?: string;
  parent_session?: string;
  root_seq?: number;
  root_message?: string;
  refs?: string[];
  attachments?: AttachmentContent[];
}

export type StreamState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "ended"
  | "error"
  | "closed";

export interface LiveSnapshotEvent {
  kind:
    | "attention"
    | "overview"
    | "system"
    | "chats"
    | "improvements"
    | "improvementsRaw"
    | "embeds"
    | "desk"
    | "scheduler"
    | "trace";
  data: unknown;
}

export interface RpcListResponse {
  methods: string[];
}

export function canWrite(whoami: DeskWhoami | null | undefined): boolean {
  if (!whoami?.user) return true;
  return whoami.role !== "viewer";
}

export function isAdmin(whoami: DeskWhoami | null | undefined): boolean {
  if (!whoami?.user) return true;
  return whoami.role === "admin";
}

export function isProjectLimited(whoami: DeskWhoami | null | undefined): boolean {
  return !!whoami?.projects?.length;
}

export function resolveDeskBaseURL(): string {
  if (typeof document !== "undefined" && document.baseURI) {
    return document.baseURI;
  }
  if (typeof window !== "undefined") {
    return window.location.href;
  }
  return "http://127.0.0.1:7480/";
}

export interface DeskClientOptions {
  baseURL?: string;
  fetch?: typeof globalThis.fetch;
  useBinaryFormat?: boolean;
}

const decoder = new TextDecoder();
const encoder = new TextEncoder();

const DEFAULT_RPC_TIMEOUT_MS = 20_000;
const LIVE_STREAM_STALL_TIMEOUT_MS = 45_000;
const HEALTHY_STREAM_MS = 10_000;

function decodeJSON<T>(bytes: Uint8Array, fallback: T): T {
  if (!bytes || bytes.length === 0) return fallback;
  return JSON.parse(decoder.decode(bytes)) as T;
}

export function decodeImprovementsJson(bytes: Uint8Array): ImprovementsResponse {
  return decodeJSON<ImprovementsResponse>(bytes, { learnings: [], edits: [] });
}

async function withTimeout<T>(
  signal: AbortSignal | undefined,
  fn: (timedSignal: AbortSignal) => Promise<T>,
  timeoutMs = DEFAULT_RPC_TIMEOUT_MS,
): Promise<T> {
  const { signal: timedSignal, cleanup } = createTimedAbortSignal(signal, timeoutMs);
  try {
    return await fn(timedSignal);
  } finally {
    cleanup();
  }
}

function jitteredBackoff(ms: number): number {
  const factor = 0.85 + Math.random() * 0.3;
  return Math.round(ms * factor);
}

function toISOString(ts?: Timestamp): string {
  return ts ? timestampDate(ts).toISOString() : "";
}

function toBytes(data: Uint8Array | string): Uint8Array {
  if (data instanceof Uint8Array) return data;
  const bin = atob(data);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function fromProtoOrigin(o?: ProtoMessageOrigin): MessageOrigin | undefined {
  if (!o || !o.gateway) return undefined;
  return {
    gateway: o.gateway,
    channel: o.channel,
    message_id: o.messageId || undefined,
    author: o.author || undefined,
    author_id: o.authorId || undefined,
  };
}

function fromProtoRoomBinding(b: ProtoRoomBinding): RoomBinding {
  return {
    gateway: b.gateway,
    channel: b.channel,
    session: b.session,
    label: b.label || undefined,
    direction: b.direction || "bidirectional",
    relay_humans: b.relayHumans,
    source: b.source || undefined,
    meta: Object.keys(b.meta).length ? { ...b.meta } : undefined,
    created_by: b.createdBy || undefined,
    created_at: b.createdAt ? toISOString(b.createdAt) : undefined,
    updated_at: b.updatedAt ? toISOString(b.updatedAt) : undefined,
  };
}

function fromProtoGateway(g: ProtoGatewayRecord): GatewayRecord {
  return {
    name: g.name,
    kind: g.kind,
    label: g.label || undefined,
    enabled: g.enabled,
    config: g.configJson.length ? decodeJSON<Record<string, unknown>>(g.configJson, {}) : undefined,
    status: g.status || undefined,
    error: g.error || undefined,
    source: g.source || undefined,
    last_seen_at: g.lastSeenAt ? toISOString(g.lastSeenAt) : undefined,
    updated_by: g.updatedBy || undefined,
    updated_at: g.updatedAt ? toISOString(g.updatedAt) : undefined,
  };
}

function fromProtoEmbed(e: ProtoEmbed): Embed {
  return {
    id: e.id,
    label: e.label,
    url: e.url,
    sandbox: e.sandbox || undefined,
    allow: e.allow || undefined,
  };
}

function fromProtoChat(cs: ProtoChatSession): ChatSession {
  return {
    id: cs.id,
    key: cs.key,
    pool: cs.pool || undefined,
    title: cs.title || undefined,
    alive: cs.alive,
    state: cs.state || "idle",
    named: cs.named || undefined,
    room: cs.room || undefined,
    reply_mode: cs.replyMode || undefined,
    prompt: cs.prompt || undefined,
    parent_session: cs.parentSession || undefined,
    root_seq: cs.rootSeq ? Number(cs.rootSeq) : undefined,
    root_message: cs.rootMessage || undefined,
    thread_count: cs.threadCount || undefined,
    bindings: cs.bindings.length ? cs.bindings.map(fromProtoRoomBinding) : undefined,
    updated: toISOString(cs.updatedAt),
  };
}

function fromProtoAttentionItem(it: ProtoAttentionItem): AttentionItem {
  return {
    kind: it.kind,
    id: it.id,
    title: it.title,
    why: it.why || undefined,
    repo: it.repo || undefined,
    owner: it.owner || undefined,
    since: it.since ? toISOString(it.since) : undefined,
    ref: it.ref || undefined,
    url: it.url || undefined,
    summary: it.summary || undefined,
    context: it.context || undefined,
    options: it.options.length
      ? it.options.map((o) => ({
          id: o.id,
          title: o.title,
          description: o.description || undefined,
          recommended: o.recommended || undefined,
        }))
      : undefined,
  };
}

function fromProtoSessionEvent(ev: ProtoSessionEvent): SessionEvent {
  return {
    session: ev.session,
    seq: ev.seq ? Number(ev.seq) : undefined,
    first: ev.first ? Number(ev.first) : undefined,
    time: ev.time ? toISOString(ev.time) : undefined,
    type: ev.type,
    text: ev.text || undefined,
    images: ev.images.length
      ? ev.images.map((img) => ({ mime_type: img.mimeType, data: img.data }))
      : undefined,
    context: ev.context || undefined,
    messages: ev.messages.length
      ? ev.messages.map((m) => ({
          id: m.id,
          from: m.from,
          text: m.text,
          origin: fromProtoOrigin(m.origin),
          passive: m.passive || undefined,
        }))
      : undefined,
    raw_prompt: ev.rawPrompt || undefined,
    tool: ev.tool
      ? {
          id: ev.tool.id,
          title: ev.tool.title || undefined,
          status: ev.tool.status,
          input: ev.tool.input || undefined,
          output: ev.tool.output || undefined,
          target: ev.tool.target || undefined,
          intent: ev.tool.intent || undefined,
        }
      : undefined,
    stop_reason: ev.stopReason || undefined,
    error: ev.error || undefined,
    status: ev.status || undefined,
    resolution: ev.resolution || undefined,
    usage: ev.usage ? { used: ev.usage.used, size: ev.usage.size } : undefined,
  };
}

function toApiError(err: unknown): never {
  if (err instanceof ConnectError) {
    throw new ApiError(err.rawMessage || err.message, err.code, String(err.code));
  }
  throw err;
}

const csrfInterceptor: Interceptor = (next) => async (req) => {
  req.header.set("X-Jobshop-Desk", "1");
  return next(req);
};

export function createDeskClient(opts: DeskClientOptions = {}) {
  const baseURL = opts.baseURL || resolveDeskBaseURL();
  const base = new URL(baseURL);
  if (base.protocol !== "http:" && base.protocol !== "https:") {
    throw new TypeError("baseURL must use HTTP or HTTPS");
  }
  if (!base.pathname.endsWith("/")) {
    const slash = base.pathname.lastIndexOf("/");
    base.pathname = slash >= 0 ? base.pathname.slice(0, slash + 1) : "/";
  }
  base.search = "";
  base.hash = "";

  const url = (path: string) => {
    const target = new URL(path.replace(/^\/+/, ""), base);
    if (target.origin !== base.origin || !target.pathname.startsWith(base.pathname)) {
      throw new TypeError("path must stay under baseURL");
    }
    return target.href;
  };

  const transport = createConnectTransport({
    baseUrl: base.href.replace(/\/$/, ""),
    useBinaryFormat: opts.useBinaryFormat ?? true,
    fetch: opts.fetch,
    interceptors: [csrfInterceptor],
  });
  const rpc = createClient(DeskService, transport);

  return {
    url,
    rpc,
    whoami: async (signal?: AbortSignal): Promise<DeskWhoami> => {
      try {
        const res = await withTimeout(signal, (sig) => rpc.getWhoami({}, { signal: sig }));
        return {
          user: res.user || undefined,
          role: res.role || undefined,
          projects: res.projects.length ? res.projects : undefined,
          tags: res.tags.length ? res.tags : undefined,
          chat_pools: res.chatPools.length ? res.chatPools : undefined,
          api_version: res.apiVersion || undefined,
        };
      } catch (err) {
        toApiError(err);
      }
    },
    embeds: async (signal?: AbortSignal): Promise<Embed[]> => {
      try {
        const res = await withTimeout(signal, (sig) => rpc.listEmbeds({}, { signal: sig }));
        return res.embeds.map(fromProtoEmbed);
      } catch (err) {
        toApiError(err);
      }
    },
    rpcList: async (signal?: AbortSignal): Promise<RpcListResponse> => {
      try {
        const res = await withTimeout(signal, (sig) => rpc.listAdminMethods({}, { signal: sig }));
        return { methods: res.methods };
      } catch (err) {
        toApiError(err);
      }
    },
    call: async <T>(method: string, params?: unknown, signal?: AbortSignal): Promise<T> => {
      try {
        const res = await withTimeout(signal, (sig) =>
          rpc.callAdminMethod(
            {
              method,
              paramsJson: encoder.encode(JSON.stringify(params ?? {})),
            },
            { signal: sig },
          ),
        );
        return decodeJSON<T>(res.resultJson, {} as T);
      } catch (err) {
        toApiError(err);
      }
    },
    chats: async (signal?: AbortSignal): Promise<ChatListResponse> => {
      try {
        const res = await withTimeout(signal, (sig) => rpc.listChats({}, { signal: sig }));
        return {
          pool: res.defaultPool,
          pools: res.pools.length ? res.pools : undefined,
          sessions: res.sessions.map(fromProtoChat),
        };
      } catch (err) {
        toApiError(err);
      }
    },
    overview: async (signal?: AbortSignal): Promise<OverviewResponse> => {
      try {
        const res = await withTimeout(signal, (sig) => rpc.getOverview({}, { signal: sig }));
        return slimOverviewResponse(
          decodeJSON<OverviewResponse>(res.overviewJson, { runs: [], truncated: false }),
        );
      } catch (err) {
        toApiError(err);
      }
    },
    system: async (signal?: AbortSignal): Promise<SystemViewResponse> => {
      try {
        const res = await withTimeout(signal, (sig) => rpc.getSystem({}, { signal: sig }));
        return decodeJSON<SystemViewResponse>(res.systemJson, {
          status: { tick_seconds: 0, p95_seconds: 0, samples: 0 },
          pools: {},
          resources: {},
          sessions: [],
          ingest: { mode: "internal" },
        });
      } catch (err) {
        toApiError(err);
      }
    },
    improvements: async (signal?: AbortSignal): Promise<ImprovementsResponse> => {
      try {
        const res = await withTimeout(signal, (sig) => rpc.getImprovements({}, { signal: sig }));
        return decodeImprovementsJson(res.improvementsJson);
      } catch (err) {
        toApiError(err);
      }
    },
    sendChat: async (body: ChatSendBody, signal?: AbortSignal): Promise<SessionSendResult> => {
      try {
        const res = await withTimeout(
          signal,
          (sig) =>
            rpc.sendChat(
              {
                session: body.session || "",
                key: body.key || "",
                text: body.text,
                interrupt: !!body.interrupt,
                noReply: !!body.no_reply,
                reply: !!body.reply,
                refs: body.refs || [],
                attachments: (body.attachments || []).map((a) => ({
                  name: a.name,
                  mimeType: a.mime_type,
                  data: toBytes(a.data),
                })),
              },
              { signal: sig },
            ),
          30_000,
        );
        return {
          session: res.session,
          message: { id: res.messageId },
          started: res.started,
        };
      } catch (err) {
        toApiError(err);
      }
    },
    cancelChat: async (session: string, signal?: AbortSignal): Promise<SessionCancelResult> => {
      try {
        const res = await withTimeout(signal, (sig) =>
          rpc.cancelChat({ session }, { signal: sig }),
        );
        return { id: res.id, cancelled: res.cancelled };
      } catch (err) {
        toApiError(err);
      }
    },
    manageChat: async (body: ChatManageBody, signal?: AbortSignal): Promise<SessionInfo> => {
      try {
        const res = await withTimeout(
          signal,
          (sig) =>
            rpc.manageChat(
              {
                action: body.action,
                id: body.id || "",
                pool: body.pool || "",
                key: body.key || "",
                name: body.name || "",
                text: body.text || "",
                context: body.context || "",
                prompt: body.prompt || "",
                replyMode: body.reply_mode || "",
                parentSession: body.parent_session || "",
                rootSeq: body.root_seq ? BigInt(body.root_seq) : 0n,
                rootMessage: body.root_message || "",
                refs: body.refs || [],
                attachments: (body.attachments || []).map((a) => ({
                  name: a.name,
                  mimeType: a.mime_type,
                  data: toBytes(a.data),
                })),
              },
              { signal: sig },
            ),
          30_000,
        );
        if (res.sessionInfoJson.length > 0) {
          return decodeJSON<SessionInfo>(res.sessionInfoJson, {
            id: res.session?.id || "",
            alive: !!res.session?.alive,
          });
        }
        return {
          id: res.session?.id || "",
          display_name: res.session?.title,
          alive: !!res.session?.alive,
          busy: res.session?.state === "working",
        };
      } catch (err) {
        toApiError(err);
      }
    },
    listGateways: async (kind = "", signal?: AbortSignal): Promise<GatewayRecord[]> => {
      try {
        const res = await withTimeout(signal, (sig) => rpc.listGateways({ kind }, { signal: sig }));
        return res.gateways.map(fromProtoGateway);
      } catch (err) {
        toApiError(err);
      }
    },
    upsertGateway: async (
      params: UpsertGatewayParams,
      signal?: AbortSignal,
    ): Promise<GatewayRecord> => {
      try {
        const res = await withTimeout(signal, (sig) =>
          rpc.upsertGateway(
            {
              name: params.name,
              kind: params.kind,
              label: params.label || "",
              enabled: params.enabled,
              configJson: params.config
                ? encoder.encode(JSON.stringify(params.config))
                : new Uint8Array(),
              status: params.status || "",
              error: params.error || "",
            },
            { signal: sig },
          ),
        );
        if (!res.gateway) {
          throw new ApiError("empty gateway response", 500);
        }
        return fromProtoGateway(res.gateway);
      } catch (err) {
        toApiError(err);
      }
    },
    deleteGateway: async (name: string, signal?: AbortSignal): Promise<{ removed: boolean }> => {
      try {
        const res = await withTimeout(signal, (sig) =>
          rpc.deleteGateway({ name }, { signal: sig }),
        );
        return { removed: res.removed };
      } catch (err) {
        toApiError(err);
      }
    },
    listRoomBindings: async (
      filter: { session?: string; gateway?: string; channel?: string } = {},
      signal?: AbortSignal,
    ): Promise<RoomBinding[]> => {
      try {
        const res = await withTimeout(signal, (sig) =>
          rpc.listRoomBindings(
            {
              session: filter.session || "",
              gateway: filter.gateway || "",
              channel: filter.channel || "",
            },
            { signal: sig },
          ),
        );
        return res.bindings.map(fromProtoRoomBinding);
      } catch (err) {
        toApiError(err);
      }
    },
    bindRoom: async (params: BindRoomParams, signal?: AbortSignal): Promise<RoomBinding> => {
      try {
        const res = await withTimeout(signal, (sig) =>
          rpc.bindRoom(
            {
              session: params.session,
              gateway: params.gateway,
              channel: params.channel,
              label: params.label || "",
              direction: params.direction || "bidirectional",
              relayHumans: params.relay_humans,
              meta: params.meta || {},
            },
            { signal: sig },
          ),
        );
        if (!res.binding) {
          throw new ApiError("empty binding response", 500);
        }
        return fromProtoRoomBinding(res.binding);
      } catch (err) {
        toApiError(err);
      }
    },
    unbindRoom: async (
      params: { gateway: string; channel: string; session?: string },
      signal?: AbortSignal,
    ): Promise<{ removed: boolean }> => {
      try {
        const res = await withTimeout(signal, (sig) =>
          rpc.unbindRoom(
            {
              gateway: params.gateway,
              channel: params.channel,
              session: params.session || "",
            },
            { signal: sig },
          ),
        );
        return { removed: res.removed };
      } catch (err) {
        toApiError(err);
      }
    },
    attention: async (signal?: AbortSignal): Promise<AttentionResult> => {
      try {
        const res = await withTimeout(signal, (sig) => rpc.listAttention({}, { signal: sig }));
        return { items: res.items.map(fromProtoAttentionItem) };
      } catch (err) {
        toApiError(err);
      }
    },
    openAttentionChat: async (
      body: AttentionChatParams,
      signal?: AbortSignal,
    ): Promise<AttentionChatResult> => {
      try {
        const res = await withTimeout(
          signal,
          (sig) =>
            rpc.openAttentionChat(
              {
                kind: body.kind,
                id: body.id,
                title: body.title || "",
                why: body.why || "",
              },
              { signal: sig },
            ),
          30_000,
        );
        return {
          kind: res.kind,
          id: res.id,
          key: res.key,
          session: res.session,
          pool: res.pool,
          started: res.started,
        };
      } catch (err) {
        toApiError(err);
      }
    },
    answerAttention: async (
      body: AttentionAnswerParams,
      signal?: AbortSignal,
    ): Promise<AttentionChatResult> => {
      try {
        const res = await withTimeout(
          signal,
          (sig) =>
            rpc.answerAttention(
              {
                expectedTitle: body.expected_title || "",
                kind: body.kind,
                id: body.id,
                option: body.option,
                note: body.note || "",
              },
              { signal: sig },
            ),
          30_000,
        );
        return {
          kind: res.kind,
          id: res.id,
          key: res.key,
          session: res.session,
          pool: res.pool,
          started: res.started,
        };
      } catch (err) {
        toApiError(err);
      }
    },
    sessionEvents: async (
      id: string,
      before: number,
      limit = 200,
      signal?: AbortSignal,
    ): Promise<SessionEventsPage> => {
      try {
        const res = await withTimeout(signal, (sig) =>
          rpc.listSessionEvents({ id, before: BigInt(before), limit }, { signal: sig }),
        );
        return {
          events: res.events.map(fromProtoSessionEvent),
          first: Number(res.first),
        };
      } catch (err) {
        toApiError(err);
      }
    },
    traceView: async (ref: string, signal?: AbortSignal): Promise<TicketViewResponse> => {
      try {
        const res = await withTimeout(signal, (sig) => rpc.getTrace({ ref }, { signal: sig }));
        return decodeJSON<TicketViewResponse>(res.traceJson, {
          ticket: { id: ref, project: "", kind: "", title: ref, status: "" },
        });
      } catch (err) {
        toApiError(err);
      }
    },
    live: (
      onEvent: (ev: LiveSnapshotEvent) => void,
      liveOpts: {
        signal?: AbortSignal;
        onState?: (state: StreamState, detail?: { error?: string }) => void;
      } = {},
    ): (() => void) => {
      if (liveOpts.signal?.aborted) return () => {};
      const onState = liveOpts.onState || (() => {});
      const ctrl = new AbortController();
      let closed = false;
      const close = () => {
        if (closed) return;
        closed = true;
        ctrl.abort();
        liveOpts.signal?.removeEventListener("abort", close);
        onState("closed");
      };
      liveOpts.signal?.addEventListener("abort", close, { once: true });

      void (async () => {
        let backoff = 500;
        let lastOverviewBytes: Uint8Array | null = null;
        let lastSystemBytes: Uint8Array | null = null;
        let lastImprovementsBytes: Uint8Array | null = null;

        while (!closed) {
          const attemptCtrl = new AbortController();
          const onOuterAbort = () => attemptCtrl.abort();
          ctrl.signal.addEventListener("abort", onOuterAbort, { once: true });

          let stallTimer: ReturnType<typeof setTimeout> | null = null;
          let stalled = false;
          const resetStallTimer = () => {
            if (stallTimer) clearTimeout(stallTimer);
            stallTimer = setTimeout(() => {
              stalled = true;
              attemptCtrl.abort();
            }, LIVE_STREAM_STALL_TIMEOUT_MS);
          };

          let connectedAt = 0;
          try {
            onState(backoff === 500 ? "connecting" : "reconnecting");
            resetStallTimer();
            for await (const msg of rpc.streamLive({}, { signal: attemptCtrl.signal })) {
              if (closed) return;
              resetStallTimer();
              if (connectedAt === 0) {
                connectedAt = Date.now();
                onState("connected");
              } else if (Date.now() - connectedAt >= HEALTHY_STREAM_MS) {
                backoff = 500;
              }
              switch (msg.payload.case) {
                case "keepalive":
                  break;
                case "chats":
                  onEvent({
                    kind: "chats",
                    data: {
                      pool: msg.payload.value.defaultPool,
                      pools: msg.payload.value.pools,
                      sessions: msg.payload.value.sessions.map(fromProtoChat),
                    } satisfies ChatListResponse,
                  });
                  break;
                case "attention":
                  onEvent({
                    kind: "attention",
                    data: {
                      items: msg.payload.value.items.map(fromProtoAttentionItem),
                    } satisfies AttentionResult,
                  });
                  break;
                case "overviewJson":
                  if (!bytesEqual(lastOverviewBytes, msg.payload.value)) {
                    lastOverviewBytes = msg.payload.value;
                    onEvent({
                      kind: "overview",
                      data: slimOverviewResponse(
                        decodeJSON<OverviewResponse>(msg.payload.value, {
                          runs: [],
                          truncated: false,
                        }),
                      ),
                    });
                  }
                  break;
                case "systemJson":
                  if (!bytesEqual(lastSystemBytes, msg.payload.value)) {
                    lastSystemBytes = msg.payload.value;
                    onEvent({ kind: "system", data: decodeJSON(msg.payload.value, {}) });
                  }
                  break;
                case "improvementsJson":
                  if (!bytesEqual(lastImprovementsBytes, msg.payload.value)) {
                    lastImprovementsBytes = msg.payload.value;
                    onEvent({ kind: "improvementsRaw", data: msg.payload.value });
                  }
                  break;
                case "embeds":
                  onEvent({
                    kind: "embeds",
                    data: msg.payload.value.embeds.map(fromProtoEmbed),
                  });
                  break;
                case "deskEventJson":
                  onEvent({ kind: "desk", data: decodeJSON(msg.payload.value, {}) });
                  break;
                case "schedulerEventJson":
                  onEvent({ kind: "scheduler", data: decodeJSON(msg.payload.value, {}) });
                  break;
                case "error":
                  onState("error", { error: msg.payload.value });
                  break;
              }
            }
          } catch (err) {
            if (closed) return;
            if (!stalled) {
              const message =
                err instanceof ConnectError ? err.rawMessage || err.message : String(err);
              onState("error", { error: message });
            }
          } finally {
            if (stallTimer) clearTimeout(stallTimer);
            ctrl.signal.removeEventListener("abort", onOuterAbort);
          }

          if (closed) return;
          if (connectedAt > 0 && Date.now() - connectedAt >= HEALTHY_STREAM_MS) {
            backoff = 500;
          }
          onState("reconnecting");
          const delay = stalled ? 250 : jitteredBackoff(backoff);
          await new Promise<void>((resolve) => {
            const t = setTimeout(resolve, delay);
            ctrl.signal.addEventListener(
              "abort",
              () => {
                clearTimeout(t);
                resolve();
              },
              { once: true },
            );
          });
          backoff = Math.min(backoff * 2, 10_000);
        }
      })();
      return close;
    },
    sessionStream: (
      id: string,
      onEvent: (data: unknown, kind: string) => void,
      sessionOpts: {
        tail?: number;
        since?: number;
        signal?: AbortSignal;
        onState?: (state: StreamState, detail?: { error?: string }) => void;
      } = {},
    ): (() => void) => {
      if (sessionOpts.signal?.aborted) return () => {};
      const onState = sessionOpts.onState || (() => {});
      const ctrl = new AbortController();
      let closed = false;
      const close = () => {
        if (closed) return;
        closed = true;
        ctrl.abort();
        sessionOpts.signal?.removeEventListener("abort", close);
        onState("closed");
      };
      sessionOpts.signal?.addEventListener("abort", close, { once: true });

      void (async () => {
        let lastSeq = sessionOpts.since ?? 0;
        let backoff = 500;
        while (!closed) {
          let connectedAt = 0;
          try {
            onState(backoff === 500 ? "connecting" : "reconnecting");
            for await (const msg of rpc.streamSession(
              {
                id,
                sinceSeq: BigInt(lastSeq),
                tail: BigInt(lastSeq > 0 ? 0 : (sessionOpts.tail ?? 200)),
              },
              { signal: ctrl.signal },
            )) {
              if (closed) return;
              if (connectedAt === 0) {
                connectedAt = Date.now();
                onState("connected");
              } else if (Date.now() - connectedAt >= HEALTHY_STREAM_MS) {
                backoff = 500;
              }
              if (msg.payload.case === "event") {
                const ev = fromProtoSessionEvent(msg.payload.value);
                if (ev.seq && ev.seq > lastSeq) lastSeq = ev.seq;
                onEvent(ev, "session");
              } else if (msg.payload.case === "end") {
                onEvent(
                  {
                    seq: Number(msg.payload.value.seq),
                    closed: msg.payload.value.closed,
                    resolution: msg.payload.value.resolution,
                  },
                  "end",
                );
                close();
                return;
              } else if (msg.payload.case === "error") {
                onState("error", { error: msg.payload.value });
              }
            }
          } catch (err) {
            if (closed) return;
            const message =
              err instanceof ConnectError ? err.rawMessage || err.message : String(err);
            onState("error", { error: message });
          }
          if (closed) return;
          if (connectedAt > 0 && Date.now() - connectedAt >= HEALTHY_STREAM_MS) {
            backoff = 500;
          }
          onState("reconnecting");
          const delay = jitteredBackoff(backoff);
          await new Promise<void>((resolve) => {
            const t = setTimeout(resolve, delay);
            ctrl.signal.addEventListener(
              "abort",
              () => {
                clearTimeout(t);
                resolve();
              },
              { once: true },
            );
          });
          backoff = Math.min(backoff * 2, 10_000);
        }
      })();
      return close;
    },
  };
}

export type DeskClient = ReturnType<typeof createDeskClient>;

export const deskClient = createDeskClient();
