"use client";

import { ArrowRight, Activity, Network, ShieldCheck } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { ScrollReveal } from "../ui/scroll-reveal";
import heroBackground from "../../assets/background.jpeg";

export function HeroSection() {
  return (
    <section className="relative flex min-h-[calc(100vh-5rem)] items-center overflow-hidden bg-background px-4 pb-10 pt-28 sm:px-6 lg:px-8 lg:pb-14 lg:pt-32">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0"
      >
        <Image
          src={heroBackground}
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover object-[10%_center] sm:object-[20%_center] lg:object-center"
        />
        <div className="absolute inset-0 bg-background/55 light:bg-background/85 lg:bg-linear-to-r lg:from-background lg:via-background/65 lg:to-background/5 light:lg:via-background/90 light:lg:to-background/25" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-7xl">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-12 xl:gap-16">
          <div className="relative z-10 min-w-0 max-w-147.5 text-left">
            <ScrollReveal direction="up" animateOnLoad>
              <div className="mb-6 inline-flex">
                <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/[0.07] px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
                  <span className="relative flex size-2">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-50" />
                    <span className="relative inline-flex size-2 rounded-full bg-primary" />
                  </span>
                  Solana wallet risk intelligence
                </span>
              </div>
            </ScrollReveal>

            <ScrollReveal direction="up" delay={0.06} animateOnLoad>
              <h1 className="text-[clamp(2.5rem,4.7vw,5.5rem)] font-semibold leading-[0.96] tracking-[-0.065em]">
                <span className="block text-foreground">See wallet risk</span>
                <span className="mt-1 block bg-linear-to-r from-primary to-primary/80 bg-clip-text text-transparent">
                  before allocation.
                </span>
              </h1>
            </ScrollReveal>

            <ScrollReveal direction="up" delay={0.12} animateOnLoad>
              <p className="mt-6 max-w-130 text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
                Flag suspicious wallets, detect Sybil activity, and assess
                on-chain trust before distributing tokens or allocating rewards.
              </p>
            </ScrollReveal>

            <ScrollReveal direction="up" delay={0.18} animateOnLoad>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link
                  href="/app"
                  className="group inline-flex h-13 items-center justify-center gap-3 rounded-full bg-primary px-7 text-sm font-semibold text-primary-foreground shadow-[0_16px_50px_rgba(6,182,212,0.18)] transition-transform hover:-translate-y-0.5"
                >
                  <span>Screen a wallet</span>
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                </Link>
                <Link
                  href="/developers"
                  className="inline-flex h-13 items-center justify-center rounded-full border border-border bg-card/40 px-7 text-sm font-semibold text-foreground backdrop-blur-sm transition-colors hover:border-primary/40 hover:bg-card"
                >
                  Explore the API
                </Link>
              </div>
            </ScrollReveal>

            <ScrollReveal direction="up" delay={0.24} animateOnLoad>
              <div className="mt-8 grid gap-x-5 gap-y-3 border-t border-border/60 pt-5 text-xs text-muted-foreground sm:grid-cols-2 sm:text-sm">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4 shrink-0 text-primary" />
                  <span>Explainable risk evidence</span>
                </div>
                <div className="flex items-center gap-2">
                  <Network className="size-4 shrink-0 text-primary" />
                  <span>Wallet relationship review</span>
                </div>
                <div className="flex items-center gap-2 sm:col-span-2">
                  <Activity className="size-4 shrink-0 text-primary" />
                  <span>Decision support, not an automated Sybil verdict</span>
                </div>
              </div>
            </ScrollReveal>
          </div>

          <ScrollReveal
            className="relative z-0 w-full min-w-0"
            direction="right"
            delay={0.2}
            animateOnLoad
          >
            <div className="relative mx-auto flex min-h-107.5 w-full max-w-155 items-center justify-center sm:min-h-120 lg:min-h-140 lg:max-w-175">
              <div className="hero-graphic-stage relative aspect-[1.28/1] w-full max-w-[760px]">
                <div className="hero-orbit hero-orbit-one" />
                <div className="hero-orbit hero-orbit-two" />
              </div>
            </div>
          </ScrollReveal>
        </div>
      </div>
    </section>
  );
}
