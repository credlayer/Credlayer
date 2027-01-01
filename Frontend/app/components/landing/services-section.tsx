"use client";

import {
  Target,
  Layers,
  TrendingUp,
  Shield,
  Zap,
  Database,
} from "lucide-react";
import Link from "next/link";
import { ServiceCard } from "./service-card";
import {
  ScrollReveal,
  StaggerContainer,
  StaggerItem,
} from "../ui/scroll-reveal";

const CORE_SERVICES = [
  {
    icon: Shield,
    title: "WALLET RISK SCREENING",
    description:
      "Review individual Solana wallets using explainable activity and risk signals for launchpad allocation decisions.",
    href: "/app",
  },
  {
    icon: Database,
    title: "SOLANA ATTESTATIONS",
    description:
      "Publish and verify a wallet risk assessment on Solana when the attestation workflow is configured.",
    href: "/app",
  },
  {
    icon: Zap,
    title: "LAUNCHPAD API",
    description:
      "Integrate wallet screening into launchpad and airdrop review workflows through server-side API endpoints.",
    href: "/developers",
  },
  {
    icon: Target,
    title: "SYBIL SIGNALS",
    description:
      "Investigate unusual wallet behavior and potentially coordinated relationships. Human review remains required.",
    href: "/app",
  },
  {
    icon: Layers,
    title: "CLUSTER REVIEW",
    description:
      "Review groups of potentially related wallets and retain a clear distinction from an individual wallet risk score.",
    href: "/app",
  },
  {
    icon: TrendingUp,
    title: "ALLOCATION REVIEW",
    description:
      "Use wallet-level evidence to support fairer allocation decisions and document escalation for manual review.",
    href: "/app",
  },
];

export function ServicesSection() {
  return (
    <section className="relative mx-auto max-w-7xl px-5 py-16 lg:px-10 lg:py-24 border-t border-border bg-background">
      {/* Decorative elements */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-px h-16 bg-gradient-to-b from-primary/50 to-transparent" />

      <div className="relative">
        {/* Section Header */}
        <ScrollReveal direction="up">
          <div className="mb-12 text-center">
            <div className="inline-block mb-3">
              <h2 className="font-mono text-[10px] uppercase tracking-widest text-primary mb-2 flex items-center gap-2 justify-center">
                <div className="w-8 h-px bg-gradient-to-r from-transparent to-primary" />
                CORE SERVICES
                <div className="w-8 h-px bg-gradient-to-l from-transparent to-primary" />
              </h2>
            </div>
            <h3 className="text-2xl sm:text-3xl font-bold text-foreground mb-3">
              Solana Launchpad Risk Tools
            </h3>
            <p className="text-sm text-muted-foreground max-w-2xl mx-auto">
              Wallet screening, risk evidence, and API integration for airdrop
              and token allocation workflows
            </p>
          </div>
        </ScrollReveal>

        {/* Service Cards Grid */}
        <StaggerContainer staggerDelay={0.1}>
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {CORE_SERVICES.map((service) => (
              <StaggerItem key={service.title}>
                <ServiceCard {...service} />
              </StaggerItem>
            ))}
          </div>
        </StaggerContainer>

        {/* Bottom CTA */}
        <ScrollReveal direction="up" delay={0.3}>
          <div className="mt-12 text-center">
            <div className="inline-flex flex-col sm:flex-row items-center gap-2 text-sm text-gray-400">
              <span>Looking for custom solutions?</span>
              <Link
                href="/contact"
                className="text-primary hover:text-primary/80 underline underline-offset-4 transition-colors"
              >
                Talk to our team
              </Link>
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
