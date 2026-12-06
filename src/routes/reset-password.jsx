import { createFileRoute } from "@tanstack/react-router";
import { ResetPasswordPage } from "@/components/auth/ResetPasswordPage";

export const Route = createFileRoute("/reset-password")({
  ssr: false,
  head: () => ({ meta: [{ title: "Nouveau mot de passe · Fintex Capital" }, { name: "robots", content: "noindex" }] }),
  component: ResetPasswordPage,
});
