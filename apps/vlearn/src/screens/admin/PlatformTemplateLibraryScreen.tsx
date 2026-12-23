import { useEffect, useMemo, useState } from "react";
import { ArrowRight, BookCopy, BookOpen, CheckCircle2, Loader2, Search, Sparkles, Trash2, X } from "lucide-react";
import { useRouter } from "../../../../../packages/legacy-shared/src/app/providers/RouterProvider";
import { deletePlatformTemplate, fetchPlatformTemplates, updatePlatformTemplate, type PlatformTemplateSummary } from "../../../../../packages/infrastructure/src/client/platformAdminService";
import { PlatformDeleteModal } from "./components/PlatformDeleteModal";
import { LessonFeatureIcons } from '../../components/project/LessonFeatureIcons';

export function PlatformTemplateLibraryScreen() {
  const { navigate } = useRouter();
  const [templates, setTemplates] = useState<PlatformTemplateSummary[]>([]);
  const [query, setQuery] = useState("");
  const [audience, setAudience] = useState<'creator' | 'learner'>('creator');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingTemplate, setDeletingTemplate] = useState<PlatformTemplateSummary | null>(null);
  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setTemplates(await fetchPlatformTemplates());
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to load example lessons.",
      );
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term
      ? templates.filter((template) => (template.templateMeta?.audience || 'creator') === audience).filter((template) =>
          `${template.title} ${template.description || ""} ${template.templateMeta?.category || ""} ${template.templateMeta?.visibility || ""}`
            .toLowerCase()
            .includes(term),
        )
      : templates.filter(template => (template.templateMeta?.audience || 'creator') === audience);
  }, [query, templates, audience]);
  const showFirstTemplate = !loading && !error && templates.length === 0;
  const editTemplate = async (
    template: PlatformTemplateSummary,
    field: "category" | "audience",
    value: string,
  ) => {
    const reason = window.prompt("Reason for this example lesson change:");
    if (!reason) return;
    try {
      await updatePlatformTemplate(
        template.id,
        field === 'audience' ? { audience: value as 'creator' | 'learner', reason } : { category: value, reason },
      );
      await load();
    } catch (reasonError) {
      setError(
        reasonError instanceof Error
          ? reasonError.message
          : "Unable to update example lesson.",
      );
    }
  };
  return (
    <main className="min-h-screen bg-[#f6f3ee] px-4 py-5 text-[#17231f] sm:px-6 lg:px-8">
      <h1 className="sr-only">Platform example lessons</h1>
      <div className="mx-auto max-w-7xl space-y-5">
        <div>
          <h2 className="text-xl font-bold">Example lessons</h2>
          <p className="mt-2 text-sm text-neutral-600">Platform admins prepare two sets. New creators receive editable copies; new learners receive lessons to take. Publish a lesson before adding it to the learner set.</p>
          <div className="mt-4 flex gap-2" role="group" aria-label="Example lesson audience">
            {(['creator', 'learner'] as const).map(role => <button key={role} type="button" aria-pressed={audience === role} onClick={() => setAudience(role)} className={`rounded-lg border px-4 py-2 text-sm font-semibold ${audience === role ? 'bg-neutral-900 text-white' : 'bg-white text-neutral-900'}`}>{role === 'creator' ? 'Creator examples' : 'Learner examples'}</button>)}
          </div>
        </div>
        {templates.length > 0 && <div className="flex flex-col gap-3 rounded-2xl border border-[#e6e2db] bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs font-bold text-[#69746e]">
            {filtered.length} of {templates.length} example lessons shown
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label className="flex h-10 items-center gap-2 rounded-xl border border-[#dedbd4] bg-[#fbfaf7] px-3 text-[#7d8581]">
              <Search size={14} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search example lessons"
                className="w-full bg-transparent text-xs outline-none sm:w-64"
              />
            </label>
            <button type="button" onClick={() => navigate("/app/projects")} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#fc7303] px-4 text-xs font-extrabold text-white hover:bg-[#e96600]"><BookOpen size={15} /> Browse lessons</button>
          </div>
        </div>}
        {error && (
          <p className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">
            {error}
          </p>
        )}
        {loading ? (
          <div className="flex justify-center rounded-3xl border border-[#e6e2db] bg-white p-12 text-xs font-bold text-[#77817b]">
            <Loader2 size={16} className="mr-2 animate-spin" /> Loading example lesson
            library…
          </div>
        ) : error && templates.length === 0 ? (
          <button type="button" onClick={() => void load()} className="rounded-xl border border-[#dedbd4] bg-white px-4 py-2.5 text-xs font-extrabold text-[#40554d] hover:bg-[#f7f5ef]">Try loading again</button>
        ) : showFirstTemplate ? (
          <section className="overflow-hidden rounded-[2rem] border border-[#e4e7df] bg-white shadow-[0_18px_60px_rgba(25,45,35,0.07)]" data-testid="templates-first-template">
            <div className="grid lg:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
              <div className="flex flex-col justify-center px-6 py-10 sm:px-10 sm:py-14 lg:px-14 lg:py-20">
                <span className="inline-flex w-fit items-center gap-2 rounded-full bg-[#e8f4ee] px-3 py-1.5 text-[11px] font-extrabold text-[#16766a]"><Sparkles size={14} /> Your first example lesson</span>
                <h2 className="mt-6 max-w-xl text-3xl font-black tracking-[-0.045em] text-[#17231f] sm:text-4xl lg:text-5xl">{audience === 'learner' ? 'Give learners head start.' : 'Give creators a head start.'}</h2>
                <p className="mt-4 max-w-lg text-sm leading-7 text-[#66736c] sm:text-base">{audience === 'learner' ? 'Published learner examples with platform visibility appear in the Video lesson library for existing and new learners.' : 'Turn a lesson you have built into a reusable starting point. Creators can then make their own copy and adapt it for their learners.'}</p>
                <button type="button" onClick={() => navigate("/app/projects")} className="mt-8 inline-flex min-h-12 w-full items-center justify-center gap-2 self-start rounded-xl bg-[#fc7303] px-5 text-sm font-extrabold text-white shadow-[0_10px_24px_rgba(252,115,3,0.2)] transition hover:bg-[#e96600] sm:w-auto"><BookOpen size={18} /> Browse your lessons <ArrowRight size={16} /></button>
                <p className="mt-4 text-xs font-medium text-[#86918a]">{audience === 'learner' ? 'Choose “Add to learner video lesson library” from the published video lesson’s actions.' : 'Choose “Add to creator examples” from the video lesson’s actions.'}</p>
              </div>
              <div className="relative overflow-hidden bg-[#17372f] px-6 py-10 text-white sm:px-10 lg:px-9 lg:py-14">
                <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-[#3d9278]/25 blur-3xl" aria-hidden="true" />
                <div className="absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-[#fc7303]/20 blur-3xl" aria-hidden="true" />
                <p className="relative text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#a7d5c4]">From lesson to example lesson</p>
                <div className="relative mt-6 space-y-3">
                  <div className="flex items-start gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#fc7303] text-white"><BookOpen size={19} /></span><div><p className="text-sm font-extrabold">Choose a lesson</p><p className="mt-1 text-xs leading-5 text-white/65">Use an existing lesson or create a new one.</p></div></div>
                  <div className="flex items-start gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#297c68] text-white"><BookCopy size={19} /></span><div><p className="text-sm font-extrabold">Promote it to an example lesson</p><p className="mt-1 text-xs leading-5 text-white/65">Use the lesson’s actions in your project library.</p></div></div>
                  <div className="flex items-start gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#297c68] text-white"><CheckCircle2 size={19} /></span><div><p className="text-sm font-extrabold">Let creators reuse it</p><p className="mt-1 text-xs leading-5 text-white/65">The example lesson appears here once promoted.</p></div></div>
                </div>
              </div>
            </div>
          </section>
        ) : filtered.length === 0 && templates.length > 0 ? (
          <div className="rounded-3xl border border-[#e6e2db] bg-white px-6 py-12 text-center shadow-sm">
            <Search size={22} className="mx-auto text-[#89938c]" />
            <h2 className="mt-3 text-base font-extrabold">{query ? 'No example lessons match your search' : `No ${audience} examples yet`}</h2>
            <p className="mt-1 text-sm text-[#77817b]">{query ? 'Try a lesson title, category, or visibility.' : 'Add one of your lessons, then choose its example set. Learner examples need a published lesson.'}</p>
            {query && <button type="button" onClick={() => setQuery("")} className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl border border-[#d6ddd6] px-4 text-xs font-extrabold text-[#245448] hover:bg-[#f4faf6]"><X size={14} /> Clear search</button>}
          </div>
        ) : (
          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((template) => (
              <article
                key={template.id}
                className="overflow-hidden rounded-3xl border border-[#e6e2db] bg-white shadow-sm"
              >
                <div className="h-28 bg-gradient-to-br from-[#17231f] to-[#3c6255] p-5 text-white">
                  <BookCopy size={20} />
                  <p className="mt-4 truncate text-sm font-black">
                    {template.title || "Untitled example lesson"}
                  </p>
                </div>
                <div className="space-y-3 p-5">
                  <p className="line-clamp-2 min-h-9 text-xs leading-5 text-[#69746e]">
                    {template.description || "No description provided."}
                  </p>
                  <LessonFeatureIcons project={template} />
                  <label className="block text-xs font-semibold">Example set
                    <select aria-label={`Example set for ${template.title}`} value={template.templateMeta?.audience || 'creator'} onChange={event => void editTemplate(template, 'audience', event.target.value)} className="mt-1 h-9 w-full rounded-xl border border-[#dedbd4] bg-white px-2">
                      <option value="creator">Creator examples</option>
                      <option value="learner">Learner examples</option>
                    </select>
                  </label>
                  <div className="flex gap-2">
                    <input
                      aria-label={`Category for ${template.title}`}
                      defaultValue={
                        template.templateMeta?.category || "general"
                      }
                      onBlur={(event) => {
                        if (
                          event.target.value !==
                          (template.templateMeta?.category || "general")
                        )
                          void editTemplate(
                            template,
                            "category",
                            event.target.value,
                          );
                      }}
                      className="h-9 w-28 rounded-xl border border-[#dedbd4] bg-white px-2 text-[11px] font-bold"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeletingTemplate(template)}
                    className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 text-[11px] font-extrabold text-rose-700"
                  >
                    <Trash2 size={13} /> Remove example lesson
                  </button>
                </div>
              </article>
            ))}
          </section>
        )}
      </div>
      <PlatformDeleteModal open={Boolean(deletingTemplate)} title={`Delete ${deletingTemplate?.title || 'example lesson'}?`} description="This removes the example lesson from the set for new accounts. Existing account copies remain available." onClose={() => setDeletingTemplate(null)} onConfirm={async (reason) => { if (!deletingTemplate) return; await deletePlatformTemplate(deletingTemplate.id, reason); await load(); }} />
    </main>
  );
}
