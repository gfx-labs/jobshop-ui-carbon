import { FlowData, View } from "@carbon/icons-react";
import {
  Button,
  DataTable,
  InlineLoading,
  InlineNotification,
  Search,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  Tag,
} from "@carbon/react";
import { useQuery } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { useMemo, useState } from "react";
import { InlineText } from "@/components/InlineText";
import { deskKeys, useDeskLive } from "@/hooks/useDeskLive";
import { deskClient, type Ticket } from "@/lib/client";
import { plainInlineText, type JobshopLinkKind } from "@/lib/jobshopLinks";
import { runSummary, stepLabel, ticketExternalRefs } from "@/lib/runs";
import { timestampSortValue, useTableSort } from "@/lib/tableSort";
import { formatRelativeTime } from "@/lib/utils";
import { inspectedTicketIdAtom } from "@/state/atoms";

interface TicketListResult {
  tickets?: Ticket[];
}

const RUN_HEADERS = [
  { key: "id", header: "Run ID" },
  { key: "title", header: "Title" },
  { key: "project", header: "Project" },
  { key: "workflow", header: "Workflow" },
  { key: "state", header: "State" },
  { key: "steps", header: "Steps" },
  { key: "refs", header: "External refs" },
  { key: "actions", header: "" },
];

const TICKET_HEADERS = [
  { key: "id", header: "Ticket" },
  { key: "kind", header: "Kind" },
  { key: "title", header: "Title" },
  { key: "project", header: "Project" },
  { key: "status", header: "Status" },
  { key: "pool", header: "Pool" },
  { key: "refs", header: "External refs" },
  { key: "updated", header: "Updated" },
];

interface WorkViewProps {
  onJobshopLink: (kind: JobshopLinkKind, id: string) => void;
}

export function WorkView({ onJobshopLink }: WorkViewProps) {
  const { runs, runsTruncated } = useDeskLive();
  const setInspectTicket = useSetAtom(inspectedTicketIdAtom);

  const [query, setQuery] = useState("");
  const [ticketStatus, setTicketStatus] = useState<"open" | "in_progress" | "closed">("open");

  const ticketsQ = useQuery({
    queryKey: deskKeys.tickets(ticketStatus),
    queryFn: ({ signal }) =>
      deskClient.call<TicketListResult>(
        "ticket.list",
        { status: ticketStatus, limit: 150 },
        signal,
      ),
    staleTime: 15_000,
    retry: 1,
  });

  const filteredRuns = useMemo(() => {
    const q = query.trim().toLowerCase();
    return runs.filter((r) => {
      if (!q) return true;
      const s = runSummary(r);
      return [s.id, s.title, s.project, s.workflow, s.state, ...s.externalRefs.map((e) => e.label)]
        .filter(Boolean)
        .some((v) => v.toLowerCase().includes(q));
    });
  }, [runs, query]);

  const filteredTickets = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = ticketsQ.data?.tickets ?? [];
    if (!q) return list;
    return list.filter((t) => {
      const refs = ticketExternalRefs(t.meta);
      return [t.id, t.title, t.kind, t.project, t.pool, ...refs.map((r) => r.label)]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q));
    });
  }, [ticketsQ.data, query]);

  const runSortAccessors = useMemo(
    () => ({
      id: (r: (typeof filteredRuns)[number]) => runSummary(r).id,
      title: (r: (typeof filteredRuns)[number]) => plainInlineText(runSummary(r).title),
      project: (r: (typeof filteredRuns)[number]) => runSummary(r).project || "",
      workflow: (r: (typeof filteredRuns)[number]) => runSummary(r).workflow || "",
      state: (r: (typeof filteredRuns)[number]) => runSummary(r).state || "",
      steps: (r: (typeof filteredRuns)[number]) => r.steps?.length ?? 0,
      refs: (r: (typeof filteredRuns)[number]) =>
        runSummary(r)
          .externalRefs.map((e) => `${e.provider}: ${e.label}`)
          .join(", "),
    }),
    [],
  );
  const { sorted: sortedRuns, headerSortProps: runHeaderSortProps } = useTableSort(
    filteredRuns,
    runSortAccessors,
  );

  const ticketSortAccessors = useMemo(
    () => ({
      id: (t: Ticket) => t.id,
      kind: (t: Ticket) => t.kind || "",
      title: (t: Ticket) => plainInlineText(t.title),
      project: (t: Ticket) => t.project || "",
      status: (t: Ticket) => t.status || "",
      pool: (t: Ticket) => t.pool || "",
      refs: (t: Ticket) =>
        ticketExternalRefs(t.meta)
          .map((r) => `${r.provider}: ${r.label}`)
          .join(", "),
      updated: (t: Ticket) => timestampSortValue(t.updated_at),
    }),
    [],
  );
  const { sorted: sortedTickets, headerSortProps: ticketHeaderSortProps } = useTableSort(
    filteredTickets,
    ticketSortAccessors,
  );

  return (
    <>
      <div className="js-page-header">
        <div className="js-page-header-left">
          <FlowData size={18} />
          <h1 className="js-page-title">Runs &amp; Tickets</h1>
          <Tag type="blue" size="sm">
            {runs.length} runs
          </Tag>
        </div>
        <div className="js-page-header-right" style={{ width: "18rem" }}>
          <Search
            size="sm"
            labelText="Filter runs and tickets"
            placeholder="Filter by ID, project, PR, title…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="js-page-scroll">
        {runsTruncated && (
          <div style={{ marginBottom: "1rem" }}>
            <InlineNotification
              kind="warning"
              lowContrast
              title="Run list truncated"
              subtitle="Showing the most recent active runs returned by the controller."
              hideCloseButton
            />
          </div>
        )}

        <Tabs>
          <TabList aria-label="Work sections">
            <Tab>Active Runs ({filteredRuns.length})</Tab>
            <Tab>Tickets ({filteredTickets.length})</Tab>
          </TabList>
          <TabPanels>
            {/* Active Runs Tab */}
            <TabPanel>
              <DataTable
                rows={sortedRuns.map((r) => ({ id: r.run.id }))}
                headers={RUN_HEADERS}
                size="md"
              >
                {({ headers, getHeaderProps, getTableProps }) => (
                  <TableContainer>
                    <Table {...getTableProps()} isSortable>
                      <TableHead>
                        <TableRow>
                          {headers.map((header) => (
                            <TableHeader
                              {...getHeaderProps({ header })}
                              {...runHeaderSortProps(header.key)}
                              key={header.key}
                            >
                              {header.header}
                            </TableHeader>
                          ))}
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {sortedRuns.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={headers.length}>
                              <span className="js-muted">No matching active runs.</span>
                            </TableCell>
                          </TableRow>
                        ) : (
                          sortedRuns.map((r) => {
                            const info = runSummary(r);
                            return (
                              <TableRow
                                key={info.id}
                                style={{ cursor: "pointer" }}
                                onClick={() => setInspectTicket(info.id)}
                              >
                                <TableCell>
                                  <span className="js-mono">{info.id}</span>
                                </TableCell>
                                <TableCell style={{ fontWeight: 500 }}>
                                  <InlineText text={info.title} onJobshopLink={onJobshopLink} />
                                </TableCell>
                                <TableCell>{info.project || "—"}</TableCell>
                                <TableCell>{info.workflow || "—"}</TableCell>
                                <TableCell>
                                  <Tag type="blue" size="sm">
                                    {info.state}
                                  </Tag>
                                </TableCell>
                                <TableCell>
                                  <div className="js-row">
                                    {(r.steps || []).slice(0, 4).map((st) => (
                                      <Tag
                                        key={st.id}
                                        size="sm"
                                        type={
                                          st.status === "closed"
                                            ? "green"
                                            : st.status === "in_progress"
                                              ? "cyan"
                                              : "gray"
                                        }
                                      >
                                        {stepLabel(st)}
                                      </Tag>
                                    ))}
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <div className="js-row">
                                    {info.externalRefs.map((ref) => (
                                      <Tag
                                        key={`${ref.provider}:${ref.label}`}
                                        type="purple"
                                        size="sm"
                                      >
                                        {ref.provider}: {ref.label}
                                      </Tag>
                                    ))}
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <Button
                                    kind="ghost"
                                    size="sm"
                                    hasIconOnly
                                    renderIcon={View}
                                    iconDescription="Inspect run"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setInspectTicket(info.id);
                                    }}
                                  />
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )}
              </DataTable>
            </TabPanel>

            {/* Tickets Tab */}
            <TabPanel>
              <div className="js-row" style={{ marginBottom: "0.75rem" }}>
                {(["open", "in_progress", "closed"] as const).map((st) => (
                  <Button
                    key={st}
                    size="sm"
                    kind={ticketStatus === st ? "primary" : "tertiary"}
                    onClick={() => setTicketStatus(st)}
                  >
                    {st}
                  </Button>
                ))}
              </div>

              {ticketsQ.isLoading ? (
                <InlineLoading description="Loading tickets…" />
              ) : ticketsQ.isError ? (
                <InlineNotification
                  kind="info"
                  lowContrast
                  title="Ticket listing unavailable"
                  subtitle={
                    ticketsQ.error instanceof Error
                      ? ticketsQ.error.message
                      : "Admin RPC access may be required."
                  }
                  hideCloseButton
                />
              ) : (
                <DataTable
                  rows={sortedTickets.map((t) => ({ id: t.id }))}
                  headers={TICKET_HEADERS}
                  size="md"
                >
                  {({ headers, getHeaderProps, getTableProps }) => (
                    <TableContainer>
                      <Table {...getTableProps()} isSortable>
                        <TableHead>
                          <TableRow>
                            {headers.map((header) => (
                              <TableHeader
                                {...getHeaderProps({ header })}
                                {...ticketHeaderSortProps(header.key)}
                                key={header.key}
                              >
                                {header.header}
                              </TableHeader>
                            ))}
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {sortedTickets.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={headers.length}>
                                <span className="js-muted">No matching tickets.</span>
                              </TableCell>
                            </TableRow>
                          ) : (
                            sortedTickets.map((t) => {
                              const refs = ticketExternalRefs(t.meta);
                              return (
                                <TableRow
                                  key={t.id}
                                  style={{ cursor: "pointer" }}
                                  onClick={() => setInspectTicket(t.id)}
                                >
                                  <TableCell>
                                    <span className="js-mono">{t.id}</span>
                                  </TableCell>
                                  <TableCell>
                                    <Tag type="cool-gray" size="sm">
                                      {t.kind}
                                    </Tag>
                                  </TableCell>
                                  <TableCell style={{ fontWeight: 500 }}>
                                    <InlineText text={t.title} onJobshopLink={onJobshopLink} />
                                  </TableCell>
                                  <TableCell>{t.project || "—"}</TableCell>
                                  <TableCell>
                                    <Tag
                                      size="sm"
                                      type={
                                        t.status === "closed"
                                          ? "green"
                                          : t.status === "in_progress"
                                            ? "blue"
                                            : "gray"
                                      }
                                    >
                                      {t.status}
                                    </Tag>
                                  </TableCell>
                                  <TableCell>{t.pool || "—"}</TableCell>
                                  <TableCell>
                                    <div className="js-row">
                                      {refs.map((ref) => (
                                        <Tag
                                          key={`${ref.provider}:${ref.label}`}
                                          type="purple"
                                          size="sm"
                                        >
                                          {ref.provider}: {ref.label}
                                        </Tag>
                                      ))}
                                    </div>
                                  </TableCell>
                                  <TableCell className="js-muted">
                                    {formatRelativeTime(t.updated_at)}
                                  </TableCell>
                                </TableRow>
                              );
                            })
                          )}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  )}
                </DataTable>
              )}
            </TabPanel>
          </TabPanels>
        </Tabs>
      </div>
    </>
  );
}
