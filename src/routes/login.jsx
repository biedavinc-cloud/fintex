import { t } from "@/i18n/core";
import { createFileRoute } from "@tanstack/react-router";
import { LoginPage } from "@/components/auth/LoginPage";

export const Route = createFileRoute("/login")({
  ssr: false,
  head: () => ({ meta: [{ title: t("Connexion · Fintex Capital") }, { name: "robots", content: "noindex" }] }),
  component: LoginPage,
});
