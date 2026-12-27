import { describe, expect, it } from "vitest";
import { runSummary, ticketExternalRefs } from "./runs";

describe("runs & external refs", () => {
  it("extracts Azure DevOps, GitHub, and Linear external refs from ticket meta", () => {
    const azdoRefs = ticketExternalRefs({
      issue: {
        provider: "azdo",
        scope: "myorg/myproj",
        key: "42",
        url: "https://dev.azure.com/myorg/myproj/_workitems/edit/42",
      },
      pr: {
        provider: "azdo",
        repo: "myorg/myproj/service",
        number: 17,
        url: "https://dev.azure.com/myorg/myproj/_git/service/pullrequest/17",
      },
    });
    expect(azdoRefs).toEqual([
      {
        provider: "azdo",
        label: "myorg/myproj#42",
        url: "https://dev.azure.com/myorg/myproj/_workitems/edit/42",
      },
      {
        provider: "azdo PR",
        label: "myorg/myproj/service#17",
        url: "https://dev.azure.com/myorg/myproj/_git/service/pullrequest/17",
      },
    ]);

    const ghRefs = ticketExternalRefs({
      github: { repo: "gfx-labs/jobshop", pr: 99 },
      linear: { issue: "ENG-42", url: "https://linear.app/gfx/issue/ENG-42" },
    });
    expect(ghRefs).toEqual([
      { provider: "linear", label: "ENG-42", url: "https://linear.app/gfx/issue/ENG-42" },
      {
        provider: "github PR",
        label: "gfx-labs/jobshop#99",
        url: "https://github.com/gfx-labs/jobshop/pull/99",
      },
    ]);
  });

  it("summarizes a RunResult with external refs", () => {
    const s = runSummary({
      run: {
        id: "run-1",
        project: "core",
        kind: "run",
        title: "Fix pipeline",
        status: "in_progress",
        fields: { workflow: "pr-review", state: "running" },
        meta: {
          requester: { user: "alice" },
          pr: { provider: "azdo", repo: "org/proj/repo", number: 8 },
        },
      },
    });
    expect(s.workflow).toBe("pr-review");
    expect(s.state).toBe("running");
    expect(s.requestedBy).toBe("alice");
    expect(s.externalRefs).toHaveLength(1);
    expect(s.externalRefs[0]?.provider).toBe("azdo PR");
  });
});
