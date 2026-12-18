"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, RefreshCw, Trash2, Pencil, Power } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DateTimeText } from "@/components/shared/DateTimeText";
import type { MetaPageRow } from "@/modules/marketing/adapters/meta";
import {
  deleteMetaPageAction,
  testMetaPageConnectionAction,
  toggleMetaPageActiveAction,
  upsertMetaPageAction,
} from "@/modules/marketing/meta-pages-actions";

interface PageWebhookEvent {
  id: string;
  page_id: string | null;
  external_event_id: string | null;
  status: string;
  error_message: string | null;
  received_at: string;
}

export function MetaMultiPageManager({
  pages,
  webhookEvents,
  canManage,
}: {
  pages: MetaPageRow[];
  webhookEvents: PageWebhookEvent[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<MetaPageRow | null>(null);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [selectedPageFilter, setSelectedPageFilter] = React.useState<string>("all");

  const [pageId, setPageId] = React.useState("");
  const [pageName, setPageName] = React.useState("");
  const [pageAccessToken, setPageAccessToken] = React.useState("");
  const [tokenExpiresAt, setTokenExpiresAt] = React.useState("");
  const [adAccountIdsRaw, setAdAccountIdsRaw] = React.useState("");
  const [isActive, setIsActive] = React.useState(true);
  const [webhookStatus, setWebhookStatus] = React.useState<"subscribed" | "unsubscribed" | "error">(
    "unsubscribed"
  );

  const openAdd = () => {
    setEditing(null);
    setPageId("");
    setPageName("");
    setPageAccessToken("");
    setTokenExpiresAt("");
    setAdAccountIdsRaw("");
    setIsActive(true);
    setWebhookStatus("unsubscribed");
    setModalOpen(true);
  };

  const openEdit = (row: MetaPageRow) => {
    setEditing(row);
    setPageId(row.page_id);
    setPageName(row.page_name);
    setPageAccessToken("");
    setTokenExpiresAt(row.token_expires_at ? row.token_expires_at.slice(0, 10) : "");
    setAdAccountIdsRaw((row.ad_account_ids ?? []).join(", "));
    setIsActive(row.is_active);
    setWebhookStatus(row.webhook_subscription_status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId("save");
    setFeedback(null);
    const res = await upsertMetaPageAction({
      id: editing?.id,
      pageId,
      pageName,
      pageAccessToken: pageAccessToken || undefined,
      tokenExpiresAt: tokenExpiresAt || undefined,
      adAccountIdsRaw,
      isActive,
      webhookSubscriptionStatus: webhookStatus,
    });
    setBusyId(null);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setModalOpen(false);
    setFeedback({ type: "ok", text: `Saved Facebook Page "${pageName}" (${pageId}).` });
    router.refresh();
  };

  const handleTest = async (row: MetaPageRow) => {
    setBusyId(row.id);
    setFeedback(null);
    const res = await testMetaPageConnectionAction(row.id);
    setBusyId(null);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({
      type: res.data.ok ? "ok" : "err",
      text: `${row.page_name}: ${res.data.message}`,
    });
    router.refresh();
  };

  const handleToggle = async (row: MetaPageRow) => {
    setBusyId(row.id);
    setFeedback(null);
    const res = await toggleMetaPageActiveAction(row.id, !row.is_active);
    setBusyId(null);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    router.refresh();
  };

  const handleDelete = async (row: MetaPageRow) => {
    setBusyId(row.id);
    setFeedback(null);
    const res = await deleteMetaPageAction(row.id);
    setBusyId(null);
    if (!res.ok) {
      setFeedback({ type: "err", text: res.error });
      return;
    }
    setFeedback({ type: "ok", text: `Removed Page "${row.page_name}".` });
    router.refresh();
  };

  const filteredEvents =
    selectedPageFilter === "all"
      ? webhookEvents
      : webhookEvents.filter((ev) => ev.page_id === selectedPageFilter);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>Connected Facebook Pages & Ad Accounts</CardTitle>
            <CardDescription>
              Each Facebook Page uses its own AES-256-GCM encrypted Page Access Token and independent
              Ad Account IDs. Shared App ID, App Secret &amp; Verify Token remain in App Config below.
            </CardDescription>
          </div>
          {canManage && (
            <Button type="button" size="sm" onClick={openAdd} data-testid="add-meta-page-btn">
              <Plus className="mr-1.5 h-4 w-4" />
              Add Facebook Page
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {feedback && (
            <div
              role={feedback.type === "err" ? "alert" : "status"}
              className={`rounded-lg border px-4 py-2.5 text-sm ${
                feedback.type === "err"
                  ? "border-rose-200 bg-rose-50 text-rose-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="endowit-table w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Facebook Page</th>
                  <th className="px-4 py-3">Ad Accounts</th>
                  <th className="px-4 py-3">Token</th>
                  <th className="px-4 py-3">Connection</th>
                  <th className="px-4 py-3">Webhook</th>
                  <th className="px-4 py-3">Last Event / Error</th>
                  {canManage && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {pages.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                      No Facebook Pages configured yet.
                    </td>
                  </tr>
                ) : (
                  pages.map((row) => (
                    <tr key={row.id} data-testid={`meta-page-row-${row.page_id}`}>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{row.page_name}</div>
                        <div className="font-mono text-xs text-slate-500">ID: {row.page_id}</div>
                      </td>
                      <td className="px-4 py-3">
                        {row.ad_account_ids?.length ? (
                          <div className="flex flex-wrap gap-1">
                            {row.ad_account_ids.map((acc) => (
                              <Badge key={acc} variant="default">
                                {acc}
                              </Badge>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">None linked</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div>{row.token_last4 ? `••••${row.token_last4}` : "Not set"}</div>
                        {row.token_expires_at && (
                          <div className="text-slate-500">
                            Exp: <DateTimeText value={row.token_expires_at} mode="date" />
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            !row.is_active
                              ? "default"
                              : row.connection_status === "connected"
                                ? "success"
                                : row.connection_status === "error" ||
                                    row.connection_status === "token_expired"
                                  ? "danger"
                                  : "warning"
                          }
                        >
                          {row.is_active ? row.connection_status : "disabled"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            row.webhook_subscription_status === "subscribed"
                              ? "success"
                              : row.webhook_subscription_status === "error"
                                ? "danger"
                                : "default"
                          }
                        >
                          {row.webhook_subscription_status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {row.last_webhook_at ? (
                          <div className="text-slate-700">
                            <DateTimeText value={row.last_webhook_at} />
                          </div>
                        ) : (
                          <span className="text-slate-400">No events yet</span>
                        )}
                        {row.last_error && (
                          <div className="mt-0.5 max-w-[240px] truncate text-rose-600" title={row.last_error}>
                            {row.last_error}
                          </div>
                        )}
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right">
                          <div className="flex justify-end gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyId === row.id}
                              onClick={() => handleTest(row)}
                              title="Test Graph API Connection"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyId === row.id}
                              onClick={() => handleToggle(row)}
                              title={row.is_active ? "Disable Page" : "Enable Page"}
                            >
                              <Power className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => openEdit(row)}
                              title="Edit Page"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyId === row.id}
                              onClick={() => handleDelete(row)}
                              title="Remove Page"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Per-Page Webhook Event Logs */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="text-base">Meta Leadgen Webhook Event Logs</CardTitle>
            <CardDescription>Recent incoming webhook deliveries routed by Facebook Page ID.</CardDescription>
          </div>
          <select
            aria-label="Filter webhook logs by Page"
            value={selectedPageFilter}
            onChange={(e) => setSelectedPageFilter(e.target.value)}
            className="rounded-md border border-slate-200 px-3 py-1.5 text-xs"
          >
            <option value="all">All Pages</option>
            {pages.map((p) => (
              <option key={p.page_id} value={p.page_id}>
                {p.page_name} ({p.page_id})
              </option>
            ))}
          </select>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="endowit-table w-full text-left text-xs">
              <thead className="bg-slate-50 font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Received</th>
                  <th className="px-3 py-2.5">Page ID</th>
                  <th className="px-3 py-2.5">Leadgen ID</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredEvents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-5 text-center text-slate-500">
                      No Meta webhook events recorded for this selection yet.
                    </td>
                  </tr>
                ) : (
                  filteredEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td className="px-3 py-2">
                        <DateTimeText value={ev.received_at} />
                      </td>
                      <td className="px-3 py-2 font-mono">{ev.page_id ?? "—"}</td>
                      <td className="px-3 py-2 font-mono">{ev.external_event_id ?? "—"}</td>
                      <td className="px-3 py-2">
                        <Badge
                          variant={
                            ev.status === "processed"
                              ? "success"
                              : ev.status === "failed"
                                ? "danger"
                                : "default"
                          }
                        >
                          {ev.status}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-rose-600">{ev.error_message ?? "OK"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <dialog
            open
            className="static w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h3 className="text-lg font-semibold text-slate-900">
              {editing ? `Edit ${editing.page_name}` : "Add Facebook Page Connection"}
            </h3>
            <form onSubmit={handleSave} className="mt-4 space-y-3 text-sm">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="mp-page-id">
                  Facebook Page ID
                </label>
                <input
                  id="mp-page-id"
                  required
                  value={pageId}
                  onChange={(e) => setPageId(e.target.value)}
                  disabled={Boolean(editing)}
                  placeholder="1531339583389970"
                  className="w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="mp-page-name">
                  Page Display Name
                </label>
                <input
                  id="mp-page-name"
                  required
                  value={pageName}
                  onChange={(e) => setPageName(e.target.value)}
                  placeholder="IMMEK Softech Academy - Tambaram"
                  className="w-full rounded-md border border-slate-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="mp-ad-accts">
                  Associated Ad Account ID(s) (comma-separated)
                </label>
                <input
                  id="mp-ad-accts"
                  value={adAccountIdsRaw}
                  onChange={(e) => setAdAccountIdsRaw(e.target.value)}
                  placeholder="act_111111111, act_222222222"
                  className="w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="mp-token">
                  Page Access Token {editing ? "(leave blank to keep existing encrypted token)" : ""}
                </label>
                <input
                  id="mp-token"
                  type="password"
                  autoComplete="new-password"
                  value={pageAccessToken}
                  onChange={(e) => setPageAccessToken(e.target.value)}
                  placeholder={editing?.token_last4 ? `Current: ••••${editing.token_last4}` : "EAAB..."}
                  className="w-full rounded-md border border-slate-200 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="mp-exp">
                    Token Expiry Date
                  </label>
                  <input
                    id="mp-exp"
                    type="date"
                    value={tokenExpiresAt}
                    onChange={(e) => setTokenExpiresAt(e.target.value)}
                    className="w-full rounded-md border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700" htmlFor="mp-wh-status">
                    Webhook Subscription
                  </label>
                  <select
                    id="mp-wh-status"
                    value={webhookStatus}
                    onChange={(e) =>
                      setWebhookStatus(e.target.value as "subscribed" | "unsubscribed" | "error")
                    }
                    className="w-full rounded-md border border-slate-200 px-3 py-2 text-xs"
                  >
                    <option value="unsubscribed">Unsubscribed</option>
                    <option value="subscribed">Subscribed</option>
                    <option value="error">Error</option>
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2 pt-1 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                Page connection active
              </label>
              <div className="flex justify-end gap-2 pt-3">
                <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={busyId === "save"}>
                  {busyId === "save" ? "Saving..." : "Save Page"}
                </Button>
              </div>
            </form>
          </dialog>
        </div>
      )}
    </div>
  );
}
