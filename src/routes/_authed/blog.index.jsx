import { t } from "@/i18n/core";
import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { db } from "@/api/client";
import { Image } from "@/components/ui/image";
import { formatDate } from "@/lib/format";
import AppShell from "@/components/app/AppShell";
import PageHeader from "@/components/app/PageHeader";
import { Badge } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/blog/")({
  head: () => ({ meta: [{ title: t("Blog · Fintex Capital") }] }),
  component: BlogIndexPage,
});

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

function BlogIndexPage() {
  const [posts, setPosts] = useState(null);

  useEffect(() => {
    db.entities.BlogPost.filter({ status: "published" }, { sort: "-published_at", limit: 30 })
      .then((rows) => setPosts(asList(rows)))
      .catch(() => setPosts([]));
  }, []);

  return (
    <AppShell>
      <PageHeader
        eyebrow="Éditorial"
        title="Blog Fintex"
        subtitle="Analyses de marché, notes de stratégie et actualités réglementaires publiées par le desk."
      />

      {!posts ? (
        <div className="grid place-items-center py-16">
          <Loader2 className="h-4 w-4 animate-spin text-[#10B981]" />
        </div>
      ) : posts.length === 0 ? (
        <div className="border border-[#1F2937] bg-[#111827] px-4 py-16 text-center">
          <p className="text-[12px] text-[#9CA3AF]">Aucun article publié pour le moment.</p>
          <p className="mt-1 text-[10.5px] text-[#6B7280]">Les nouvelles publications apparaîtront ici.</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((post) => (
            <Link
              key={post.id}
              to="/blog/$slug"
              params={{ slug: post.slug }}
              className="group flex flex-col border border-[#1F2937] bg-[#111827] transition-colors hover:border-[#10B981]/40"
            >
              <div className="aspect-[16/9] w-full overflow-hidden border-b border-[#1F2937] bg-[#0B111C]">
                {post.cover_image ? (
                  <Image
                    src={post.cover_image}
                    alt={post.title}
                    fittingType="fill"
                    className="h-full w-full transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="grid h-full place-items-center">
                    <span className="font-display text-[13px] font-bold uppercase tracking-[0.2em] text-[#1F2937]">
                      Fintex
                    </span>
                  </div>
                )}
              </div>
              <div className="flex flex-1 flex-col p-3.5">
                <div className="flex items-center gap-2">
                  <Badge tone="info">{post.category}</Badge>
                  <span className="text-[9.5px] text-[#6B7280]">{post.read_minutes ?? 3} min</span>
                </div>
                <p className="mt-2 font-display text-[14px] font-bold leading-snug text-[#F9FAFB]">{post.title}</p>
                {post.excerpt && (
                  <p className="mt-1.5 line-clamp-3 text-[10.5px] leading-relaxed text-[#9CA3AF]">{post.excerpt}</p>
                )}
                <p className="mt-auto pt-3 text-[9.5px] text-[#4B5563]">
                  {post.author} · {formatDate(post.published_at ?? post.created_date)}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </AppShell>
  );
}