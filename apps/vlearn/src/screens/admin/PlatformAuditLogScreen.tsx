import { useEffect, useMemo, useState } from "react";
import { ClipboardList, Loader2, Search, ShieldCheck, Trash2 } from "lucide-react";
import { fetchPlatformOverview, deletePlatformAuditEvent, type PlatformOverview } from "../../../../../packages/infrastructure/src/client/platformAdminService";
import { PlatformDeleteModal } from "./components/PlatformDeleteModal";

const formatDate = (value: number) =>
  value
    ? new Date(value).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "Date unavailable";

export function PlatformAuditLogScreen() {
  const [events, setEvents] = useState<PlatformOverview["auditEvents"]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingEvent, setDeletingEvent] = useState<PlatformOverview["auditEvents"][number] | null>(null);
  const load = async () => {
    setLoading(true); setError(null);
    try { setEvents((await fetchPlatformOverview()).auditEvents); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to load the audit log."); }
    finally { setLoading(false); }
  };
  useEffect(() => {
    void load();
  }, []);
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return events.filter((event) => {
      return !term || `${event.action} ${event.organizationId} ${event.reason} ${event.actor?.email || ""}`.toLowerCase().includes(term);
    });
  }, [events, query]);

  return (
    <main className="min-h-screen bg-[#f6f3ee] px-4 py-5 text-[#17231f] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-5">
        <header className="rounded-[2rem] bg-[#17231f] p-6 text-white shadow-xl sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.13em] text-[#a8ded1]">
                <ShieldCheck size={13} /> Platform administration
              </span>
              <h1 className="mt-3 text-3xl font-black tracking-tight">
                Audit log
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-white/65">
                Important security, access, organization, billing, and content
                changes. Routine API traffic is retained separately for 3 days.
              </p>
            </div>
          </div>
        </header>
        <div className="rounded-2xl border border-[#e6e2db] bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <p className="text-xs font-bold text-[#69746e]">{filtered.length} of {events.length} audited records shown</p>
            <label className="flex h-10 items-center gap-2 rounded-xl border border-[#dedbd4] bg-[#fbfaf7] px-3 text-[#7d8581]">
              <Search size={14} />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search action, actor, reason" className="w-full bg-transparent text-xs outline-none sm:w-64" />
            </label>
          </div>
          {query && <button type="button" onClick={() => setQuery("")} className="mt-3 h-9 rounded-lg border-t border-[#efebe5] px-2.5 text-[11px] font-extrabold text-[#c35a23] hover:bg-[#fff0e5]">Clear search</button>}
        </div>
        {error && (
          <p className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">
            {error}
          </p>
        )}
        {loading ? (
          <div className="flex justify-center rounded-3xl border border-[#e6e2db] bg-white p-12 text-xs font-bold text-[#77817b]">
            <Loader2 size={16} className="mr-2 animate-spin" /> Loading audit
            events…
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#d9d5ce] bg-white p-12 text-center">
            <ClipboardList size={24} className="mx-auto text-[#a2a7a4]" />
            <p className="mt-3 text-sm font-bold">No audit events found</p>
            <p className="mt-1 text-xs text-[#858c87]">
              Server-recorded changes will appear here when platform operations
              occur.
            </p>
          </div>
        ) : (
          <section className="overflow-hidden rounded-3xl border border-[#e6e2db] bg-white shadow-sm">
            <div className="divide-y divide-[#efebe5]">
              {filtered.map((event) => (
                <article
                  key={event.id}
                  className="grid gap-3 p-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f3f7f4] text-[#28715a]">
                      <ClipboardList size={17} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold capitalize">
                        {event.action.replaceAll(".", " ")}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-[#69746e]">
                        {event.reason || "No reason recorded"}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-bold text-[#78817c]">
                        <span className="rounded-full bg-[#fff0e5] px-2 py-0.5 text-[#c35a23]">Important event</span>
                        <span className="rounded-full bg-[#f5f3ee] px-2 py-0.5">
                          Actor:{" "}
                          {event.actor?.email || "Platform administrator"}
                        </span>
                        <span className="rounded-full bg-[#f5f3ee] px-2 py-0.5">
                          Organization: {event.organizationId || "Platform"}
                        </span>
                        {event.actor?.role && <span className="rounded-full bg-[#f5f3ee] px-2 py-0.5">Role: {event.actor.role}</span>}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 lg:justify-end"><time className="text-[10px] text-[#8a918d]">{formatDate(event.createdAt)}</time><button type="button" onClick={() => setDeletingEvent(event)} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-200 px-3 text-[11px] font-extrabold text-rose-700 hover:bg-rose-50"><Trash2 size={13} />Delete</button></div>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
      <PlatformDeleteModal open={Boolean(deletingEvent)} title={`Delete ${deletingEvent?.action.replaceAll('.', ' ') || 'audit event'}?`} description="This removes the selected audit event. A new audit record documenting this deletion will be retained for accountability." onClose={() => setDeletingEvent(null)} onConfirm={async (reason) => { if (!deletingEvent) return; await deletePlatformAuditEvent(deletingEvent.id, reason); await load(); }} />
    </main>
  );
}
