"use client";

import {
  FaShieldAlt,
  FaDatabase,
  FaCode,
  FaBrain,
  FaLock,
  FaBolt,
  FaCodeBranch,
  FaGlobe,
  FaChartBar,
} from "react-icons/fa";
import Link from "next/link";
import Image from "next/image";
import {
  ScrollReveal,
  StaggerContainer,
  StaggerItem,
} from "../ui/scroll-reveal";
import agentImg from "../../assets/agent.jpg";
import credentialsImg from "../../assets/Credentials.jpg";
import developersImg from "../../assets/Developers.png";

const PILLARS = [
  {
    id: "wallet-risk",
    eyebrow: "SOLANA WALLET RISK",
    headline: "Screen Wallet Activity Before Allocation",
    description:
      "CredLayer evaluates publicly observable Solana wallet activity to surface risk signals for launchpad review. Individual wallet scores support investigation; they do not by themselves prove Sybil behavior.",
    image: agentImg,
    cta: {
      primary: { text: "Try Analysis", href: "/app/analysis" },
      secondary: { text: "Learn More", href: "/services" },
    },
    cards: [
      {
        icon: FaShieldAlt,
        title: "Wallet Risk Score",
        description:
          "Review an individual wallet's available risk signals and supporting assessment context",
        href: "/app/analysis",
        color: "#C13A24",
        colorDark: "#06b6d4",
      },
      {
        icon: FaBrain,
        title: "Suspicious Signals",
        description:
          "Identify unusual or repeated activity patterns that may warrant further investigation",
        href: "/app/analysis",
        color: "#C13A24",
        colorDark: "#06b6d4",
      },
      {
        icon: FaChartBar,
        title: "Human Review",
        description:
          "Use explainable evidence to support, not replace, launchpad team judgment",
        href: "/app/analysis",
        color: "#C13A24",
        colorDark: "#06b6d4",
      },
    ],
  },
  {
    id: "sybil-clusters",
    eyebrow: "SYBIL DETECTION",
    headline: "Investigate Potential Wallet Clusters",
    description:
      "A wallet score and a coordinated cluster are different outputs. Cluster review brings potentially related wallets together for evidence-based investigation, with final decisions reserved for human reviewers.",
    image: credentialsImg,
    cta: {
      primary: { text: "Issue Credentials", href: "/app/credentials" },
      secondary: { text: "View Docs", href: "/developers/docs" },
    },
    cards: [
      {
        icon: FaLock,
        title: "Relationship Signals",
        description:
          "Surface potentially shared behavior or activity patterns across wallet addresses",
        href: "/app/credentials",
        color: "#C13A24",
        colorDark: "#06b6d4",
      },
      {
        icon: FaGlobe,
        title: "Solana-First Review",
        description:
          "Start with Solana launchpad and airdrop activity in the current MVP",
        href: "/app/credentials",
        color: "#C13A24",
        colorDark: "#06b6d4",
      },
      {
        icon: FaDatabase,
        title: "Evidence Trail",
        description:
          "Keep observed facts separate from derived risk signals and final allocation decisions",
        href: "/app/credentials",
        color: "#C13A24",
        colorDark: "#06b6d4",
      },
    ],
  },
  {
    id: "developer-platform",
    eyebrow: "DEVELOPER PLATFORM",
    headline: "Integrate Wallet Screening Into Your Platform",
    description:
      "Use the server-side API and SDK tooling to add Solana wallet checks to launchpad or airdrop workflows. The public SDK remains a prototype and should not be treated as a production security boundary.",
    image: developersImg,
    cta: {
      primary: { text: "Get API Key", href: "/developers" },
      secondary: { text: "View SDK", href: "/developers/sdk" },
    },
    cards: [
      {
        icon: FaBolt,
        title: "REST API",
        description:
          "Request wallet risk data from server-side application code",
        href: "/developers/docs",
        color: "#C13A24",
        colorDark: "#06b6d4",
      },
      {
        icon: FaCode,
        title: "Solana SDK",
        description:
          "Prototype on-chain reading tools are available, with limitations documented",
        href: "/developers/sdk",
        color: "#C13A24",
        colorDark: "#06b6d4",
      },
      {
        icon: FaCodeBranch,
        title: "Risk Workflows",
        description:
          "Design API-driven screening and review steps around your launchpad policies",
        href: "/developers/docs",
        color: "#C13A24",
        colorDark: "#06b6d4",
      },
    ],
  },
];

export function PillarSections() {
  return (
    <>
      {PILLARS.map((pillar, index) => {
        const isReversed = index % 2 === 1;

        return (
          <section
            key={pillar.id}
            className="relative py-12 lg:py-16 border-t border-border bg-background"
          >
            <div className="mx-auto max-w-7xl px-5 lg:px-10">
              <div
                className={`grid lg:grid-cols-2 gap-8 lg:gap-12 items-center ${
                  isReversed ? "lg:grid-flow-dense" : ""
                }`}
              >
                {/* Content */}
                <div className={isReversed ? "lg:col-start-2" : ""}>
                  <ScrollReveal direction={isReversed ? "right" : "left"}>
                    <div className="space-y-3">
                      <div className="text-xs font-mono uppercase tracking-widest text-primary font-semibold">
                        {pillar.eyebrow}
                      </div>
                      <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-foreground leading-tight">
                        {pillar.headline}
                      </h2>
                      <p className="text-sm text-muted-foreground leading-relaxed">
                        {pillar.description}
                      </p>

                      {/* CTA Buttons */}
                      <div className="flex flex-wrap gap-2 pt-2">
                        <Link
                          href={pillar.cta.primary.href}
                          className="inline-flex items-center justify-center px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-full transition-colors text-sm"
                        >
                          {pillar.cta.primary.text}
                        </Link>
                        <Link
                          href={pillar.cta.secondary.href}
                          className="inline-flex items-center justify-center px-4 py-2 border-2 border-primary text-primary hover:bg-primary/10 font-semibold rounded-full transition-colors text-sm"
                        >
                          {pillar.cta.secondary.text}
                        </Link>
                      </div>
                    </div>
                  </ScrollReveal>

                  {/* Feature Cards - Grid Layout */}
                  <StaggerContainer staggerDelay={0.1}>
                    <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {pillar.cards.map((card) => {
                        const CardIcon = card.icon;
                        return (
                          <StaggerItem key={card.title}>
                            <Link
                              href={card.href}
                              className="group relative p-4 rounded-xl border border-border bg-card backdrop-blur-sm hover:shadow-lg transition-all duration-300 overflow-hidden block h-full"
                            >
                              {/* Hover gradient effect */}
                              <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

                              <div className="relative flex flex-col h-full gap-3">
                                {/* Icon with glow effect */}
                                <div className="relative inline-flex items-center justify-center w-10 h-10 rounded-lg border border-primary/30 bg-primary/10 group-hover:bg-primary/20 group-hover:border-primary/50 transition-all duration-300">
                                  <CardIcon className="w-5 h-5 text-primary relative z-10" />
                                  <div className="absolute inset-0 bg-primary/20 blur-md opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                                </div>

                                {/* Content */}
                                <div className="flex-1">
                                  <h3 className="text-sm font-semibold text-foreground mb-1.5 group-hover:text-primary transition-colors duration-300">
                                    {card.title}
                                  </h3>
                                  <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3">
                                    {card.description}
                                  </p>
                                </div>

                                {/* Arrow indicator */}
                                <div className="flex items-center text-primary text-xs font-medium opacity-0 group-hover:opacity-100 transform translate-x-0 group-hover:translate-x-1 transition-all duration-300">
                                  <span>Learn more</span>
                                  <svg
                                    className="w-4 h-4 ml-1"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                  >
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      strokeWidth={2}
                                      d="M9 5l7 7-7 7"
                                    />
                                  </svg>
                                </div>
                              </div>
                            </Link>
                          </StaggerItem>
                        );
                      })}
                    </div>
                  </StaggerContainer>
                </div>

                {/* Visual */}
                <ScrollReveal
                  direction={isReversed ? "left" : "right"}
                  delay={0.2}
                  className={isReversed ? "lg:col-start-1" : ""}
                >
                  <div className="relative h-[300px] lg:h-[350px] rounded-xl border border-white/10 overflow-hidden shadow-[0_4px_20px_rgba(0,0,0,0.5)]">
                    <Image
                      src={pillar.image}
                      alt={pillar.headline}
                      fill
                      sizes="(max-width: 1024px) 100vw, 50vw"
                      className="object-cover"
                      priority={index === 0}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-background/80 via-background/20 to-transparent" />
                  </div>
                </ScrollReveal>
              </div>
            </div>
          </section>
        );
      })}
    </>
  );
}
