import { t } from "@/i18n/core";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "@/lib/toast";
import { Eye, EyeOff, Loader2, PenLine, Plus, Trash2 } from "lucide-react";
import { db } from "@/api/client";
import { useAuth } from "@/lib/AuthContext";
import { formatDateTime } from "@/lib/format";
import AdminShell from "@/components/admin/AdminShell";
import BlogEditor from "@/components/admin/BlogEditor";
import { Badge, GhostButton } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/admin/blog")({
  head: () => ({ meta: [{ title: t("Blog & contenus · Back-office Fintex") }] }),
  component: AdminBlogPage,
});

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

function AdminBlogPage() {
  const { user } = useAuth();
  const [posts, setPosts] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setPosts(asList(await db.entities.BlogPost.list("-created_date", 100)));
  }, []);

  useEffect(() => {
    load().catch(() => setPosts([]));
  }, [load]);

  const save = async (payload) => {
    setBusy(true);
    try {
      const body = {
        ...payload,
        author: payload.author || "Desk Fintex",
        published_at: payload.status === "published" ? new Date().toISOString() : undefined,
      };
      if (draft?.id) await db.entities.BlogPost.update(draft.id, body);
      else await db.entities.BlogPost.create(body);
      toast.success(payload.status === "published" ? "Article publié" : "Brouillon enregistré");
      setDraft(null);
      await load();
    } catch (error) {
      toast.error(error?.message || "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  };

  const toggleStatus = async (post) => {
    try {
      const nextStatus = post.status === "published" ? "draft" : "published";
      await db.entities.BlogPost.update(post.id, {
        status: nextStatus,
        published_at: nextStatus === "published" ? new Date().toISOString() : post.published_at,
      });
      await load();
      toast.success(nextStatus === "published" ? "Article publié" : "Article repassé en brouillon");
    } catch (error) {
      toast.error(error?.message || "Action impossible");
    }
  };

  const remove = async (post) => {
    try {
      await db.entities.BlogPost.delete(post.id);
      await load();
      toast.success("Article supprimé");
    } catch (error) {
      toast.error(error?.message || "Suppression impossible");
    }
  };

  if (user && user.role !== "admin") {
    return (
      <AdminShell>
        <p className="py-16 text-center text-[12px] text-[#9CA3AF]">Accès réservé aux administrateurs.</p>
      </AdminShell>
    );
  }

  return (
    <AdminShell>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#C8A96A]">Éditorial</p>
          <h1 className="mt-1 font-display text-[22px] font-bold text-[#F9FAFB]">Blog & contenus</h1>
          <p className="mt-1 max-w-[620px] text-[11px] leading-relaxed text-[#9CA3AF]">
            Rédigez vos analyses et communiqués, publiez-les sur /blog en un clic, ou gardez-les en brouillon.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDraft({})}
          className="inline-flex items-center gap-1.5 bg-[#C8A96A] px-3 py-2 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#1A1408]"
        >
          <Plus className="h-3.5 w-3.5" /> Nouvel article
        </button>
      </div>

      {draft && (
        <div className="mt-4">
          <BlogEditor post={draft} busy={busy} onSave={save} onCancel={() => setDraft(null)} />
        </div>
      )}

      <div className="mt-4 border border-[#1F2937] bg-[#111827]">
        {!posts ? (
          <div className="grid place-items-center py-12">
            <Loader2 className="h-4 w-4 animate-spin text-[#10B981]" />
          </div>
        ) : posts.length === 0 ? (
          <p className="px-4 py-12 text-center text-[11.5px] text-[#6B7280]">
            Aucun article. Créez le premier avec « Nouvel article ».
          </p>
        ) : (
          posts.map((post) => (
            <div
              key={post.id}
              className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937]/70 px-4 py-3 last:border-0"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={post.status === "published" ? "up" : "neutral"}>
                    {post.status === "published" ? "Publié" : "Brouillon"}
                  </Badge>
                  <span className="text-[9px] font-semibold uppercase tracking-[0.1em] text-[#6B7280]">
                    {post.category}
                  </span>
                  <p className="text-[11.5px] font-semibold text-[#F9FAFB]">{post.title}</p>
                </div>
                <p className="mt-0.5 truncate text-[9.5px] text-[#6B7280]">
                  /blog/{post.slug} · {post.author} ·{" "}
                  {post.published_at ? formatDateTime(post.published_at) : formatDateTime(post.created_date)}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <GhostButton className="inline-flex items-center gap-1 px-2 py-1 text-[9px]" onClick={() => setDraft(post)}>
                  <PenLine className="h-3 w-3" /> Modifier
                </GhostButton>
                <GhostButton className="inline-flex items-center gap-1 px-2 py-1 text-[9px]" onClick={() => toggleStatus(post)}>
                  {post.status === "published" ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  {post.status === "published" ? "Dépublier" : "Publier"}
                </GhostButton>
                <button
                  type="button"
                  onClick={() => remove(post)}
                  className="border border-[#1F2937] px-2 py-1 text-[9px] font-semibold uppercase text-[#9CA3AF] hover:text-[#EF4444]"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </AdminShell>
  );
}