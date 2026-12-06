import { useState } from "react";
import { PrimaryButton, GhostButton, SelectField, TextAreaField, TextField } from "@/components/app/ui";

const CATEGORIES = ["Marché", "Analyse", "Éducation", "Actualités", "Produit"];

const slugify = (value) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 80);

export default function BlogEditor({ post, busy, onSave, onCancel }) {
  const [slugTouched, setSlugTouched] = useState(Boolean(post?.slug));
  const [form, setForm] = useState({
    title: post?.title ?? "",
    slug: post?.slug ?? "",
    excerpt: post?.excerpt ?? "",
    content: post?.content ?? "",
    cover_image: post?.cover_image ?? "",
    category: post?.category ?? "Marché",
    author: post?.author ?? "Desk Fintex",
    read_minutes: post?.read_minutes ?? 3,
  });

  const set = (key) => (event) => {
    const value = event.target.value;
    setForm((previous) => {
      const next = { ...previous, [key]: value };
      if (key === "title" && !slugTouched) next.slug = slugify(value);
      return next;
    });
  };

  return (
    <div className="border border-[#1F2937] bg-[#111827]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2937] px-4 py-2.5">
        <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
          {post?.id ? "Modifier l'article" : "Nouvel article"}
        </p>
        <p className="text-[9.5px] text-[#4B5563]">Markdown pris en charge (##, **gras**, listes, liens)</p>
      </div>

      <div className="grid gap-3 px-4 py-3">
        <div className="grid gap-3 sm:grid-cols-[1.6fr_1fr]">
          <TextField label="Titre" value={form.title} onChange={set("title")} placeholder="Analyse hebdomadaire de l'or" />
          <TextField
            label="Lien (slug)"
            value={form.slug}
            onChange={(event) => {
              setSlugTouched(true);
              setForm((previous) => ({ ...previous, slug: slugify(event.target.value) }));
            }}
            placeholder="analyse-hebdomadaire-or"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <SelectField label="Catégorie" value={form.category} onChange={set("category")}>
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>{category}</option>
            ))}
          </SelectField>
          <TextField label="Auteur" value={form.author} onChange={set("author")} />
          <TextField
            label="Temps de lecture (min)"
            type="number"
            min="1"
            max="60"
            value={form.read_minutes}
            onChange={set("read_minutes")}
          />
        </div>

        <TextField
          label="Image de couverture (URL)"
          value={form.cover_image}
          onChange={set("cover_image")}
          placeholder="https://…"
        />

        <TextAreaField
          label="Accroche"
          value={form.excerpt}
          onChange={set("excerpt")}
          placeholder="Deux phrases affichées dans la liste du blog."
        />

        <div>
          <span className="mb-1 block text-[9.5px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
            Contenu (Markdown)
          </span>
          <textarea
            value={form.content}
            onChange={set("content")}
            rows={16}
            placeholder={"## Introduction\n\nVotre analyse…\n\n- point 1\n- point 2"}
            className="w-full border border-[#1F2937] bg-[#0B111C] px-3 py-2 font-mono text-[11.5px] leading-relaxed text-[#F9FAFB] placeholder:text-[#4B5563] focus:border-[#10B981]/60 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PrimaryButton
            disabled={busy || !form.title.trim() || !form.content.trim()}
            onClick={() => onSave({ ...form, read_minutes: Number(form.read_minutes) || 3, status: "published" })}
          >
            {busy ? "Publication…" : "Publier"}
          </PrimaryButton>
          <GhostButton
            disabled={busy || !form.title.trim() || !form.content.trim()}
            onClick={() => onSave({ ...form, read_minutes: Number(form.read_minutes) || 3, status: "draft" })}
          >
            Enregistrer en brouillon
          </GhostButton>
          <GhostButton onClick={onCancel}>Fermer</GhostButton>
        </div>
      </div>
    </div>
  );
}