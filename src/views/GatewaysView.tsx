import { Add, Edit, Renew, Settings, TrashCan } from "@carbon/icons-react";
import {
  Button,
  ComposedModal,
  DataTable,
  InlineLoading,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Select,
  SelectItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
  TextArea,
  TextInput,
  Toggle,
} from "@carbon/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { deskKeys, useDeskWhoami } from "@/hooks/useDeskLive";
import { deskClient, type GatewayRecord, type RoomBinding } from "@/lib/client";
import { timestampSortValue, useTableSort } from "@/lib/tableSort";
import { formatRelativeTime } from "@/lib/utils";

const GATEWAY_HEADERS = [
  { key: "name", header: "Name" },
  { key: "kind", header: "Kind" },
  { key: "label", header: "Label" },
  { key: "status", header: "Status" },
  { key: "seen", header: "Last seen" },
  { key: "actions", header: "" },
];

const BINDING_HEADERS = [
  { key: "gateway", header: "Gateway" },
  { key: "channel", header: "External channel" },
  { key: "session", header: "Room session" },
  { key: "direction", header: "Direction" },
  { key: "relay", header: "Relay humans" },
  { key: "actions", header: "" },
];

export function GatewaysView() {
  const queryClient = useQueryClient();
  const { admin } = useDeskWhoami();

  const gatewaysQ = useQuery({
    queryKey: deskKeys.gateways,
    queryFn: ({ signal }) => deskClient.listGateways("", signal),
    staleTime: 15_000,
  });

  const bindingsQ = useQuery({
    queryKey: deskKeys.bindings(),
    queryFn: ({ signal }) => deskClient.listRoomBindings({}, signal),
    staleTime: 15_000,
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [gwName, setGwName] = useState("");
  const [gwKind, setGwKind] = useState("matrix");
  const [gwLabel, setGwLabel] = useState("");
  const [gwEnabled, setGwEnabled] = useState(true);
  const [gwConfigText, setGwConfigText] = useState("{}");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function openNew() {
    setGwName("");
    setGwKind("matrix");
    setGwLabel("");
    setGwEnabled(true);
    setGwConfigText("{}");
    setError("");
    setModalOpen(true);
  }

  function openEdit(g: GatewayRecord) {
    setGwName(g.name);
    setGwKind(g.kind);
    setGwLabel(g.label || "");
    setGwEnabled(g.enabled);
    setGwConfigText(g.config ? JSON.stringify(g.config, null, 2) : "{}");
    setError("");
    setModalOpen(true);
  }

  async function handleSaveGateway() {
    if (!gwName.trim()) return;
    setSaving(true);
    setError("");
    try {
      const parsed = gwConfigText.trim()
        ? (JSON.parse(gwConfigText) as Record<string, unknown>)
        : {};
      await deskClient.upsertGateway({
        name: gwName.trim(),
        kind: gwKind.trim(),
        label: gwLabel.trim() || undefined,
        enabled: gwEnabled,
        config: parsed,
      });
      setModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: deskKeys.gateways });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteGateway(name: string) {
    setError("");
    try {
      await deskClient.deleteGateway(name);
      await queryClient.invalidateQueries({ queryKey: deskKeys.gateways });
      await queryClient.invalidateQueries({ queryKey: deskKeys.bindings() });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleUnbind(b: RoomBinding) {
    setError("");
    try {
      await deskClient.unbindRoom({
        gateway: b.gateway,
        channel: b.channel,
        session: b.session,
      });
      await queryClient.invalidateQueries({ queryKey: deskKeys.bindings() });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const gateways = useMemo(() => gatewaysQ.data ?? [], [gatewaysQ.data]);
  const bindings = useMemo(() => bindingsQ.data ?? [], [bindingsQ.data]);

  const gatewaySortAccessors = useMemo(
    () => ({
      name: (g: GatewayRecord) => g.name,
      kind: (g: GatewayRecord) => g.kind,
      label: (g: GatewayRecord) => g.label || "",
      status: (g: GatewayRecord) =>
        g.enabled ? (g.error ? "error" : g.status || "enabled") : "disabled",
      seen: (g: GatewayRecord) => timestampSortValue(g.last_seen_at),
    }),
    [],
  );
  const { sorted: sortedGateways, headerSortProps: gatewayHeaderSortProps } = useTableSort(
    gateways,
    gatewaySortAccessors,
  );

  const bindingSortAccessors = useMemo(
    () => ({
      gateway: (b: RoomBinding) => b.gateway,
      channel: (b: RoomBinding) => (b.label ? `${b.channel} ${b.label}` : b.channel),
      session: (b: RoomBinding) => b.session,
      direction: (b: RoomBinding) => b.direction,
      relay: (b: RoomBinding) => b.relay_humans,
    }),
    [],
  );
  const { sorted: sortedBindings, headerSortProps: bindingHeaderSortProps } = useTableSort(
    bindings,
    bindingSortAccessors,
  );

  return (
    <>
      <div className="js-page-header">
        <div className="js-page-header-left">
          <Settings size={18} />
          <h1 className="js-page-title">Gateways &amp; Room Bindings</h1>
        </div>
        <div className="js-page-header-right">
          <Button
            kind="ghost"
            size="sm"
            renderIcon={Renew}
            onClick={() => {
              void gatewaysQ.refetch();
              void bindingsQ.refetch();
            }}
          >
            Refresh
          </Button>
          {admin && (
            <Button kind="primary" size="sm" renderIcon={Add} onClick={openNew}>
              Configure gateway
            </Button>
          )}
        </div>
      </div>

      <div className="js-page-scroll">
        <div className="js-stack" style={{ gap: "1rem" }}>
          {error && (
            <InlineNotification
              kind="error"
              lowContrast
              title="Gateway action failed"
              subtitle={error}
              onCloseButtonClick={() => setError("")}
            />
          )}

          {/* Gateways table */}
          <div>
            <h2 className="js-section-heading" style={{ marginBottom: "0.75rem" }}>
              Configured Gateways ({gateways.length})
            </h2>
            {gatewaysQ.isLoading ? (
              <InlineLoading description="Loading gateways…" />
            ) : (
              <DataTable
                rows={sortedGateways.map((g) => ({ id: g.name }))}
                headers={GATEWAY_HEADERS}
                size="sm"
              >
                {({ headers, getHeaderProps, getTableProps }) => (
                  <TableContainer>
                    <Table {...getTableProps()} isSortable>
                      <TableHead>
                        <TableRow>
                          {headers.map((header) => (
                            <TableHeader
                              {...getHeaderProps({ header })}
                              {...gatewayHeaderSortProps(header.key)}
                              key={header.key}
                            >
                              {header.header}
                            </TableHeader>
                          ))}
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {sortedGateways.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={headers.length}>
                              <span className="js-muted">No gateways configured.</span>
                            </TableCell>
                          </TableRow>
                        ) : (
                          sortedGateways.map((g) => (
                            <TableRow key={g.name}>
                              <TableCell style={{ fontWeight: 600 }}>{g.name}</TableCell>
                              <TableCell>
                                <Tag type="purple" size="sm">
                                  {g.kind}
                                </Tag>
                              </TableCell>
                              <TableCell>{g.label || "—"}</TableCell>
                              <TableCell>
                                <div className="js-row">
                                  <Tag type={g.enabled ? "green" : "gray"} size="sm">
                                    {g.enabled ? g.status || "enabled" : "disabled"}
                                  </Tag>
                                  {g.error && (
                                    <Tag type="red" size="sm" title={g.error}>
                                      error
                                    </Tag>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell className="js-muted">
                                {formatRelativeTime(g.last_seen_at) || "—"}
                              </TableCell>
                              <TableCell>
                                {admin && (
                                  <div className="js-row">
                                    <Button
                                      kind="ghost"
                                      size="sm"
                                      hasIconOnly
                                      renderIcon={Edit}
                                      iconDescription="Edit gateway"
                                      onClick={() => openEdit(g)}
                                    />
                                    <Button
                                      kind="danger--ghost"
                                      size="sm"
                                      hasIconOnly
                                      renderIcon={TrashCan}
                                      iconDescription="Delete gateway"
                                      onClick={() => void handleDeleteGateway(g.name)}
                                    />
                                  </div>
                                )}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )}
              </DataTable>
            )}
          </div>

          {/* Room Bindings table */}
          <div>
            <h2 className="js-section-heading" style={{ marginBottom: "0.75rem" }}>
              Room Bindings ({bindings.length})
            </h2>
            {bindingsQ.isLoading ? (
              <InlineLoading description="Loading room bindings…" />
            ) : (
              <DataTable
                rows={sortedBindings.map((b) => ({ id: `${b.gateway}:${b.channel}:${b.session}` }))}
                headers={BINDING_HEADERS}
                size="sm"
              >
                {({ headers, getHeaderProps, getTableProps }) => (
                  <TableContainer>
                    <Table {...getTableProps()} isSortable>
                      <TableHead>
                        <TableRow>
                          {headers.map((header) => (
                            <TableHeader
                              {...getHeaderProps({ header })}
                              {...bindingHeaderSortProps(header.key)}
                              key={header.key}
                            >
                              {header.header}
                            </TableHeader>
                          ))}
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {sortedBindings.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={headers.length}>
                              <span className="js-muted">No external channels bound yet.</span>
                            </TableCell>
                          </TableRow>
                        ) : (
                          sortedBindings.map((b) => (
                            <TableRow key={`${b.gateway}:${b.channel}:${b.session}`}>
                              <TableCell>
                                <Tag type="purple" size="sm">
                                  {b.gateway}
                                </Tag>
                              </TableCell>
                              <TableCell className="js-mono">
                                {b.channel} {b.label ? `(${b.label})` : ""}
                              </TableCell>
                              <TableCell className="js-mono">{b.session}</TableCell>
                              <TableCell>
                                <Tag type="cool-gray" size="sm">
                                  {b.direction}
                                </Tag>
                              </TableCell>
                              <TableCell>{b.relay_humans ? "yes" : "no"}</TableCell>
                              <TableCell>
                                {admin && (
                                  <Button
                                    kind="danger--ghost"
                                    size="sm"
                                    hasIconOnly
                                    renderIcon={TrashCan}
                                    iconDescription="Unbind channel"
                                    onClick={() => void handleUnbind(b)}
                                  />
                                )}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )}
              </DataTable>
            )}
          </div>
        </div>
      </div>

      {/* Upsert Gateway Modal */}
      <ComposedModal open={modalOpen} onClose={() => setModalOpen(false)} size="md">
        <ModalHeader label="Gateways" title="Configure external gateway" />
        <ModalBody hasForm>
          <div className="js-stack">
            <div className="js-two-col" style={{ marginBottom: 0 }}>
              <TextInput
                id="js-gw-name"
                labelText="Gateway name"
                placeholder="e.g. matrix-ops"
                value={gwName}
                onChange={(e) => setGwName(e.target.value)}
              />
              <Select
                id="js-gw-kind"
                labelText="Kind"
                value={gwKind}
                onChange={(e) => setGwKind(e.target.value)}
              >
                <SelectItem value="matrix" text="matrix" />
                <SelectItem value="slack" text="slack" />
                <SelectItem value="discord" text="discord" />
                <SelectItem value="webhook" text="webhook" />
              </Select>
            </div>
            <TextInput
              id="js-gw-label"
              labelText="Display label (optional)"
              placeholder="Matrix Ops Bridge"
              value={gwLabel}
              onChange={(e) => setGwLabel(e.target.value)}
            />
            <Toggle
              id="js-gw-enabled"
              size="sm"
              labelText="Enabled"
              labelA="Disabled"
              labelB="Enabled"
              toggled={gwEnabled}
              onToggle={(checked) => setGwEnabled(checked)}
            />
            <TextArea
              id="js-gw-config"
              labelText="Config JSON"
              rows={6}
              value={gwConfigText}
              onChange={(e) => setGwConfigText(e.target.value)}
            />
          </div>
        </ModalBody>
        <ModalFooter>
          <Button kind="secondary" onClick={() => setModalOpen(false)}>
            Cancel
          </Button>
          <Button
            kind="primary"
            disabled={!gwName.trim() || saving}
            onClick={() => void handleSaveGateway()}
          >
            {saving ? "Saving…" : "Save gateway"}
          </Button>
        </ModalFooter>
      </ComposedModal>
    </>
  );
}
