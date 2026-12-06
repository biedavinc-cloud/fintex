import { createFileRoute } from "@tanstack/react-router";
import { RegisterPage } from "@/components/auth/RegisterPage";

export const Route = createFileRoute("/register")({
  ssr: false,
  head: () => ({ meta: [{ title: "Ouvrir un compte · Fintex Capital" }, { name: "robots", content: "noindex" }] }),
  component: RegisterPage,
});
