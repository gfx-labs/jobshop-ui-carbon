import type { RunResult, Ticket } from "./client";

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function asString(v: unknown): string {
  return typeof v === "string" ? v : "";
}

export interface ExternalRefBadge {
  provider: string;
  label: string;
  url?: string;
}

export interface RunSummary {
  id: string;
  title: string;
  project: string;
  workflow: string;
  state: string;
  requestedBy: string;
  externalRefs: ExternalRefBadge[];
}

export function ticketExternalRefs(metaRaw: unknown): ExternalRefBadge[] {
  const meta = asRecord(metaRaw);
  if (!meta) return [];
  const refs: ExternalRefBadge[] = [];

  const issue = asRecord(meta.issue);
  if (issue && asString(issue.provider) && asString(issue.key)) {
    const scope = asString(issue.scope);
    refs.push({
      provider: asString(issue.provider),
      label: scope ? `${scope}#${asString(issue.key)}` : asString(issue.key),
      url: asString(issue.url) || undefined,
    });
  }

  const pr = asRecord(meta.pr);
  if (pr && asString(pr.provider) && asString(pr.repo) && pr.number) {
    refs.push({
      provider: `${asString(pr.provider)} PR`,
      label: `${asString(pr.repo)}#${String(pr.number)}`,
      url: asString(pr.url) || undefined,
    });
  }

  const linear = asRecord(meta.linear);
  if (linear && asString(linear.issue) && !refs.some((r) => r.provider === "linear")) {
    refs.push({
      provider: "linear",
      label: asString(linear.issue),
      url: asString(linear.url) || undefined,
    });
  }

  const gh = asRecord(meta.github);
  if (gh && asString(gh.repo)) {
    const repo = asString(gh.repo);
    if (gh.pr && !refs.some((r) => r.provider.includes("PR"))) {
      refs.push({
        provider: "github PR",
        label: `${repo}#${String(gh.pr)}`,
        url: `https://github.com/${repo}/pull/${String(gh.pr)}`,
      });
    } else if (gh.issue && !refs.some((r) => r.provider === "github")) {
      refs.push({
        provider: "github",
        label: `${repo}#${String(gh.issue)}`,
        url: `https://github.com/${repo}/issues/${String(gh.issue)}`,
      });
    }
  }

  const forge = asRecord(meta.forge);
  if (forge && asString(forge.provider) && asString(forge.repo) && refs.length === 0) {
    refs.push({
      provider: asString(forge.provider),
      label: asString(forge.repo),
    });
  }

  return refs;
}

export function runSummary(result: RunResult): RunSummary {
  const t = result.run;
  const fields = asRecord(t.fields);
  const meta = asRecord(t.meta);
  const requester = asRecord(meta?.requester);
  return {
    id: t.id,
    title: t.title || t.id,
    project: t.project,
    workflow: asString(fields?.workflow),
    state: asString(fields?.state) || t.status,
    requestedBy: asString(requester?.user) || "",
    externalRefs: ticketExternalRefs(t.meta),
  };
}

export function stepLabel(step: Ticket): string {
  const fields = asRecord(step.fields);
  return asString(fields?.step) || step.title || step.id;
}
