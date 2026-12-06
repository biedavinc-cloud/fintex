import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function CtaBand() {
  return (
    <section className="bg-cream pb-16 lg:pb-24">
      <div className="mx-auto max-w-[1240px] px-5 lg:px-8">
        <div className="relative overflow-hidden rounded-3xl bg-navy px-7 py-12 text-white lg:px-12 lg:py-16">
          <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-brand/30 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 right-24 h-52 w-52 rounded-full bg-[#c9a37c]/20 blur-3xl" />
          <div className="relative max-w-[640px]">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-white/40">
              CMA Cat. 1 · Licence 20200000258
            </p>
            <h2 className="mt-4 font-display text-[30px] font-extrabold leading-tight tracking-[-0.025em] sm:text-[42px]">
              Les marchés n'attendent pas. Vous non plus.
            </h2>
            <p className="mt-4 max-w-[460px] text-[13.5px] leading-relaxed text-white/55">
              Ouvrez votre compte, faites vérifier votre identité et passez votre premier ordre — un seul accès, sur web et mobile.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button
                asChild
                className="h-11 rounded-full bg-card px-6 text-[13px] font-semibold text-ink hover:bg-card/90"
              >
                <Link to="/terminal">
                  Ouvrir un compte réel
                  <ArrowUpRight className="ml-1.5 h-4 w-4" />
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="h-11 rounded-full border-white/25 bg-transparent px-6 text-[13px] font-semibold text-white hover:bg-card/10 hover:text-white"
              >
                <Link to="/accounts">Comparer les comptes</Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}