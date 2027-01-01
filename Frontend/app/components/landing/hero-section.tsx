"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { ScrollReveal } from "../ui/scroll-reveal";
import { HeroWaterGrid } from "./hero-water-grid";

export function HeroSection() {
  return (
    <section
      data-hero-water
      className="relative isolate overflow-hidden bg-background px-4 pb-14 pt-24 sm:px-6 sm:pb-20 sm:pt-28 lg:px-8 lg:pb-24 lg:pt-32"
    >
      <HeroWaterGrid />
      <div className="relative z-10 mx-auto flex w-full max-w-5xl flex-col items-start text-left">
        <ScrollReveal direction="up" animateOnLoad>
          <div className="mb-6 inline-flex items-center gap-3 rounded-full border border-primary/25 bg-background/80 px-4 py-2 text-xs font-semibold tracking-[0.08em] text-primary shadow-sm backdrop-blur-sm sm:text-sm">
            <Image
              src="/solana.svg"
              alt="Solana"
              width={22}
              height={18}
              priority
            />
            <span>Solana wallet risk intelligence</span>
          </div>
        </ScrollReveal>

        <ScrollReveal direction="up" delay={0.06} animateOnLoad>
          <h1 className="max-w-4xl text-balance text-[clamp(2.5rem,6vw,5rem)] font-semibold leading-[0.98] tracking-[-0.065em] text-foreground">
            See wallet risk before allocation.
          </h1>
        </ScrollReveal>

        <ScrollReveal direction="up" delay={0.12} animateOnLoad>
          <p className="mt-6 max-w-2xl text-base leading-7 text-muted-foreground sm:mt-7 sm:text-lg sm:leading-8">
            Flag suspicious wallets, detect Sybil activity, and assess on-chain
            trust before distributing tokens or allocating rewards.
          </p>
        </ScrollReveal>

        <ScrollReveal direction="up" delay={0.18} animateOnLoad>
          <div className="mt-8 flex w-full flex-col items-start gap-3 sm:flex-row">
            <Link
              href="/app"
              className="group inline-flex h-13 items-center justify-center gap-3 rounded-full bg-primary px-7 text-sm font-semibold text-primary-foreground shadow-[0_16px_50px_rgba(6,182,212,0.18)] transition-transform hover:-translate-y-0.5"
            >
              <span>Screen a wallet</span>
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <Link
              href="/developers"
              className="inline-flex h-13 items-center justify-center rounded-full border border-border bg-card/70 px-7 text-sm font-semibold text-foreground backdrop-blur-sm transition-colors hover:border-primary/40 hover:bg-card"
            >
              Explore the API
            </Link>
          </div>
        </ScrollReveal>

        <ScrollReveal
          className="mt-12 w-full sm:mt-16"
          direction="up"
          delay={0.24}
          animateOnLoad
        >
          <div className="relative mx-auto w-full max-w-5xl overflow-hidden rounded-2xl border border-border/80 bg-card/80 p-2 shadow-[0_24px_100px_rgba(0,0,0,0.28)] backdrop-blur-sm sm:rounded-3xl sm:p-3">
            <div className="relative aspect-[16/9] overflow-hidden rounded-xl bg-accent sm:rounded-2xl">
              <Image
                src="/credlayer-product.png"
                alt="CredLayer wallet screening dashboard"
                fill
                priority
                sizes="(max-width: 768px) 100vw, 1024px"
                className="object-cover object-top"
              />
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
