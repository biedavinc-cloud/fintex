import { t } from "@/i18n/core";
import { createFileRoute } from "@tanstack/react-router";
import { ForgotPasswordPage } from "@/components/auth/ForgotPasswordPage";

export const Route = createFileRoute("/forgot-password")({
  ssr: false,
  head: () => ({ meta: [{ title: t("Mot de passe oublié · Fintex Capital") }, { name: "robots", content: "noindex" }] }),
  component: ForgotPasswordPage,
});
