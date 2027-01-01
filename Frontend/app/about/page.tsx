"use client";

import { Target, Eye, Zap, Shield, Users } from "lucide-react";
import { Header } from "../components/layout/header";
import { Button } from "../components/ui/button";
import Link from "next/link";

const values = [
  {
    icon: Shield,
    title: "Risk Transparency",
    description:
      "We distinguish observed wallet activity, derived risk signals, and final human decisions.",
  },
  {
    icon: Zap,
    title: "Evidence-Based Review",
    description:
      "Build tools that provide clear evidence for launchpad teams rather than unsupported automated verdicts.",
  },
  {
    icon: Users,
    title: "Launchpad-Focused",
    description:
      "Design workflows for campaign operators, developers, and reviewers responsible for token allocation.",
  },
];

const stats = [
  { value: "MVP", label: "Development Stage" },
  { value: "Solana", label: "Initial Ecosystem" },
  { value: "Open", label: "MIT Licensed" },
  { value: "Review", label: "Human Decision" },
];

const team = [
  {
    role: "Development",
    description: "Building Solana wallet risk and attestation infrastructure",
  },
  {
    role: "Research",
    description: "Evaluating wallet signals and possible coordinated activity",
  },
  {
    role: "Community",
    description: "Inviting transparent community and developer contributions",
  },
];

export default function AboutPage() {
  return (
    <>
      <Header />
      <main className="relative overflow-hidden bg-background min-h-screen pt-20">
        <div className="max-w-7xl mx-auto px-5 py-16 lg:px-10 lg:py-24">
          {/* Page Header */}
          <div className="text-center max-w-3xl mx-auto mb-12">
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold mb-4">
              Wallet Risk Intelligence for Solana Launchpads
            </h1>
            <p className="text-lg text-muted-foreground">
              CredLayer helps launchpad teams assess wallet risk, investigate
              suspicious relationships, and support fair token allocation
              decisions.
            </p>
          </div>

          {/* Mission & Vision */}
          <div className="grid md:grid-cols-2 gap-6 mb-16">
            <div className="rounded-xl border border-border bg-card/80 backdrop-blur-sm p-8 shadow-card">
              <div className="inline-flex items-center justify-center w-12 h-12 bg-primary/10 rounded-lg border border-primary/30 mb-4">
                <Target className="w-6 h-6 text-primary" />
              </div>
              <h2 className="text-2xl font-bold mb-4 text-foreground">
                Our Mission
              </h2>
              <p className="text-muted-foreground">
                To give launchpads explainable wallet risk signals and practical
                review tools that improve the integrity of token distribution.
                CredLayer is designed to support human decisions, not replace
                them.
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card/80 backdrop-blur-sm p-8 shadow-card">
              <div className="inline-flex items-center justify-center w-12 h-12 bg-primary/10 rounded-lg border border-primary/30 mb-4">
                <Eye className="w-6 h-6 text-primary" />
              </div>
              <h2 className="text-2xl font-bold mb-4 text-foreground">
                Our Vision
              </h2>
              <p className="text-muted-foreground">
                A Solana ecosystem where launchpad teams can investigate
                suspicious wallet relationships, review evidence, and make
                allocation decisions with clear distinction between individual
                risk and confirmed cluster activity.
              </p>
            </div>
          </div>

          {/* Values */}
          <div className="mb-16">
            <h2 className="text-3xl font-bold text-center mb-8 text-foreground">
              Our Values
            </h2>
            <div className="grid md:grid-cols-3 gap-6">
              {values.map((value) => {
                const Icon = value.icon;
                return (
                  <div key={value.title} className="text-center">
                    <div className="inline-flex items-center justify-center w-16 h-16 bg-primary/10 rounded-lg border border-primary/30 mb-4">
                      <Icon className="w-8 h-8 text-primary" />
                    </div>
                    <h3 className="text-xl font-semibold mb-3 text-foreground">
                      {value.title}
                    </h3>
                    <p className="text-muted-foreground">{value.description}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Stats */}
          <div className="rounded-xl border border-border bg-card/80 backdrop-blur-sm p-8 mb-16 shadow-card">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
              {stats.map((stat) => (
                <div key={stat.label} className="text-center">
                  <div className="text-3xl md:text-4xl font-bold text-primary mb-2">
                    {stat.value}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {stat.label}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Team */}
          <div className="mb-16">
            <h2 className="text-3xl font-bold text-center mb-8 text-foreground">
              Our Team
            </h2>
            <div className="grid md:grid-cols-3 gap-6">
              {team.map((item) => (
                <div
                  key={item.role}
                  className="rounded-xl border border-border bg-card/80 backdrop-blur-sm p-6 shadow-card"
                >
                  <h3 className="text-xl font-semibold mb-3 text-primary">
                    {item.role}
                  </h3>
                  <p className="text-muted-foreground">{item.description}</p>
                </div>
              ))}
            </div>
          </div>

          {/* CTA */}
          <div className="rounded-xl border border-border bg-card/80 backdrop-blur-sm p-8 shadow-card max-w-2xl mx-auto text-center">
            <h2 className="text-2xl font-bold mb-3 text-foreground">
              Join Our Early Community
            </h2>
            <p className="text-muted-foreground mb-6">
              We&apos;re looking for developers and launchpad contributors to
              help evaluate the Solana wallet risk MVP.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Button href="/contact">Get in Touch</Button>
              <Button href="/app" variant="outline">
                Try CredLayer
              </Button>
            </div>
          </div>

          {/* Back Navigation */}
          <div className="mt-16 text-center">
            <Link
              href="/"
              className="inline-flex items-center text-primary hover:text-primary/80 transition-colors text-sm font-medium"
            >
              ← Back to Home
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
