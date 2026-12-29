import { Light, Renew } from "@carbon/icons-react";
import {
  Button,
  DataTable,
  InlineLoading,
  InlineNotification,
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
import { InlineText } from "@/components/InlineText";
import { deskKeys } from "@/hooks/useDeskLive";
import { deskClient } from "@/lib/client";
import type { JobshopLinkKind } from "@/lib/jobshopLinks";
import { formatRelativeTime } from "@/lib/utils";
import { inspectedTicketIdAtom } from "@/state/atoms";

const LEARNING_HEADERS = [
  { key: "id", header: "ID" },
  { key: "kind", header: "Kind" },
  { key: "summary", header: "Summary" },
  { key: "scope", header: "Scope" },
  { key: "status", header: "Status" },
  { key: "ticket", header: "Ticket" },
  { key: "created", header: "Created" },
];

const EDIT_HEADERS = [
  { key: "id", header: "ID" },
  { key: "path", header: "Path" },
  { key: "state", header: "State" },
  { key: "pr", header: "PR" },
  { key: "reason", header: "Reason" },
  { key: "created", header: "Created" },
];

interface ImprovementsViewProps {
  onJobshopLink: (kind: JobshopLinkKind, id: string) => void;
}

export function ImprovementsView({ onJobshopLink }: ImprovementsViewProps) {
  const setInspectTicket = useSetAtom(inspectedTicketIdAtom);

  const impQ = useQuery({
    queryKey: deskKeys.improvements,
    queryFn: ({ signal }) => deskClient.improvements(signal),
    staleTime: 20_000,
  });

  const learnings = impQ.data?.learnings ?? [];
  const edits = impQ.data?.edits ?? [];

  return (
    <>
      <div className="js-page-header">
        <div className="js-page-header-left">
          <Light size={18} />
          <h1 className="js-page-title">Learnings &amp; Memory Edits</h1>
          <Tag type="teal" size="sm">
            {learnings.length} learnings
          </Tag>
        </div>
        <div className="js-page-header-right">
          <Button kind="ghost" size="sm" renderIcon={Renew} onClick={() => void impQ.refetch()}>
            Refresh
          </Button>
        </div>
      </div>

      <div className="js-page-scroll">
        {impQ.isLoading ? (
          <InlineLoading description="Loading improvements…" />
        ) : impQ.isError ? (
          <InlineNotification
            kind="error"
            lowContrast
            title="Could not load learnings"
            subtitle={impQ.error instanceof Error ? impQ.error.message : String(impQ.error)}
            hideCloseButton
          />
        ) : (
          <Tabs>
            <TabList aria-label="Improvement tables">
              <Tab>Learnings ({learnings.length})</Tab>
              <Tab>Memory Edits ({edits.length})</Tab>
            </TabList>
            <TabPanels>
              <TabPanel>
                <DataTable
                  rows={learnings.map((l) => ({ id: String(l.id) }))}
                  headers={LEARNING_HEADERS}
                  size="md"
                >
                  {({ headers, getHeaderProps, getTableProps }) => (
                    <TableContainer>
                      <Table {...getTableProps()}>
                        <TableHead>
                          <TableRow>
                            {headers.map((header) => (
                              <TableHeader {...getHeaderProps({ header })} key={header.key}>
                                {header.header}
                              </TableHeader>
                            ))}
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {learnings.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={headers.length}>
                                <span className="js-muted">No learnings recorded yet.</span>
                              </TableCell>
                            </TableRow>
                          ) : (
                            learnings.map((l) => (
                              <TableRow key={l.id}>
                                <TableCell className="js-mono">#{l.id}</TableCell>
                                <TableCell>
                                  <Tag type="cool-gray" size="sm">
                                    {l.kind}
                                  </Tag>
                                </TableCell>
                                <TableCell>
                                  <div style={{ fontWeight: 500 }}>
                                    <InlineText text={l.summary} onJobshopLink={onJobshopLink} />
                                  </div>
                                  {l.fix && (
                                    <div className="js-muted" style={{ fontSize: "0.75rem" }}>
                                      Fix: <InlineText text={l.fix} onJobshopLink={onJobshopLink} />
                                    </div>
                                  )}
                                </TableCell>
                                <TableCell>{l.scope}</TableCell>
                                <TableCell>
                                  <Tag
                                    type={
                                      l.status === "applied" || l.status === "merged"
                                        ? "green"
                                        : "blue"
                                    }
                                    size="sm"
                                  >
                                    {l.status}
                                  </Tag>
                                </TableCell>
                                <TableCell>
                                  {l.ticket ? (
                                    <Button
                                      kind="ghost"
                                      size="sm"
                                      onClick={() => setInspectTicket(l.ticket!)}
                                    >
                                      <span className="js-mono">{l.ticket}</span>
                                    </Button>
                                  ) : (
                                    "—"
                                  )}
                                </TableCell>
                                <TableCell className="js-muted">
                                  {formatRelativeTime(l.created_at)}
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  )}
                </DataTable>
              </TabPanel>

              <TabPanel>
                <DataTable
                  rows={edits.map((e) => ({ id: String(e.id) }))}
                  headers={EDIT_HEADERS}
                  size="md"
                >
                  {({ headers, getHeaderProps, getTableProps }) => (
                    <TableContainer>
                      <Table {...getTableProps()}>
                        <TableHead>
                          <TableRow>
                            {headers.map((header) => (
                              <TableHeader {...getHeaderProps({ header })} key={header.key}>
                                {header.header}
                              </TableHeader>
                            ))}
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {edits.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={headers.length}>
                                <span className="js-muted">No memory edits recorded yet.</span>
                              </TableCell>
                            </TableRow>
                          ) : (
                            edits.map((e) => (
                              <TableRow key={e.id}>
                                <TableCell className="js-mono">#{e.id}</TableCell>
                                <TableCell className="js-mono">{e.path || "—"}</TableCell>
                                <TableCell>
                                  <Tag type={e.state === "merged" ? "green" : "blue"} size="sm">
                                    {e.state}
                                  </Tag>
                                </TableCell>
                                <TableCell className="js-mono">{e.pr || "—"}</TableCell>
                                <TableCell className="js-muted">
                                  {e.reason ? (
                                    <InlineText text={e.reason} onJobshopLink={onJobshopLink} />
                                  ) : (
                                    "—"
                                  )}
                                </TableCell>
                                <TableCell className="js-muted">
                                  {formatRelativeTime(e.created_at)}
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  )}
                </DataTable>
              </TabPanel>
            </TabPanels>
          </Tabs>
        )}
      </div>
    </>
  );
}
