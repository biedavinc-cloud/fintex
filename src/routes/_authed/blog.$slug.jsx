import { t } from "@/i18n/core";
import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import ReactMarkdown from "react-markdown";
import { ArrowLeft, Loader2 } from "lucide-react";
import { db } from "@/api/client";
import { Image } from "@/components/ui/image";
import { formatDate } from "@/lib/format";
import AppShell from "@/components/app/AppShell";
import { Badge } from "@/components/app/ui";

export const Route = createFileRoute("/_authed/blog/$slug")({
  head: () => ({ meta: [{ title: t("Article · Fintex Capital") }] }),
  component: BlogPostPage,
});

const asList = (result) => (Array.isArray(result) ? result : result?.items ?? []);

function BlogPostPage() {
  const { slug } = Route.useParams();
  const [post, setPost] = useState(undefined);

  useEffect(() => {
    db.entities.BlogPost.filter({ slug, status: "published" }, { limit: 1 })
      .then((rows) => setPost(asList(rows)[0] ?? null))
      .catch(() => setPost(null));
  }, [slug]);

  return (
    <AppShell>
      <Link
        to="/blog"
        className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#9CA3AF] hover:text-[#F9FAFB]"
      >
        <ArrowLeft className="h-3 w-3" /> Tous les articles
      </Link>

      {post === undefined ? (
        <div className="grid place-items-center py-20">
          <Loader2 className="h-4 w-4 animate-spin text-[#10B981]" />
        </div>
      ) : post === null ? (
        <p className="py-20 text-center text-[12px] text-[#6B7280]">Cet article n'existe pas ou n'est plus publié.</p>
      ) : (
        <article className="mt-4 max-w-[760px]">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info">{post.category}</Badge>
            <span className="text-[10px] text-[#6B7280]">
              {post.author} · {formatDate(post.published_at ?? post.created_date)} · {post.read_minutes ?? 3} min
            </span>
          </div>
          <h1 className="mt-2 font-display text-[28px] font-bold leading-tight text-[#F9FAFB]">{post.title}</h1>
          {post.excerpt && <p className="mt-2 text-[12.5px] leading-relaxed text-[#9CA3AF]">{post.excerpt}</p>}

          {post.cover_image && (
            <div className="mt-4 aspect-[16/9] w-full overflow-hidden border border-[#1F2937]">
              <Image src={post.cover_image} alt={post.title} fittingType="fill" className="h-full w-full" />
            </div>
          )}

          <div className="mt-5 border-t border-[#1F2937] pt-5">
            <ReactMarkdown
              components={{
                h1: ({ children }) => <h2 className="mt-6 font-display text-[22px] font-bold text-[#F9FAFB]">{children}</h2>,
                h2: ({ children }) => <h2 className="mt-6 font-display text-[19px] font-bold text-[#F9FAFB]">{children}</h2>,
                h3: ({ children }) => <h3 className="mt-5 text-[14px] font-semibold text-[#F9FAFB]">{children}</h3>,
                p: ({ children }) => <p className="mt-3 text-[12.5px] leading-[1.75] text-[#D1D5DB]">{children}</p>,
                ul: ({ children }) => <ul className="mt-3 space-y-1.5 pl-4 text-[12.5px] leading-relaxed text-[#D1D5DB]">{children}</ul>,
                ol: ({ children }) => <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[12.5px] leading-relaxed text-[#D1D5DB]">{children}</ol>,
                li: ({ children }) => <li className="list-disc marker:text-[#10B981]">{children}</li>,
                strong: ({ children }) => <strong className="font-semibold text-[#F9FAFB]">{children}</strong>,
                blockquote: ({ children }) => (
                  <blockquote className="mt-4 border-l-2 border-[#10B981] bg-[#111827] px-4 py-2 text-[12px] italic text-[#9CA3AF]">
                    {children}
                  </blockquote>
                ),
                a: ({ children, href }) => (
                  <a href={href} className="text-[#10B981] underline" target="_blank" rel="noreferrer">
                    {children}
                  </a>
                ),
                hr: () => <hr className="mt-6 border-[#1F2937]" />,
              }}
            >
              {post.content}
            </ReactMarkdown>
          </div>
        </article>
      )}
    </AppShell>
  );
}