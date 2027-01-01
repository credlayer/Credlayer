"use client";

import { useState } from "react";
import Link from "next/link";
import { FaCoins, FaUsers, FaRobot } from "react-icons/fa";
import Image from "next/image";
import credentialsImg from "../../assets/Credentials.jpg";
import activityImg from "../../assets/activity.jpg";
import agentImg from "../../assets/agent.jpg";

const USE_CASES = [
  {
    id: "launchpads",
    title: "Solana Launchpads",
    icon: FaCoins,
    image: activityImg,
    color: "#10b981", // green
    description:
      "Screen participating wallets before token sale or launchpad allocation decisions.",
    features: [
      "Wallet risk screening",
      "Transaction pattern review",
      "Explainable risk evidence",
      "Human allocation review",
    ],
  },
  {
    id: "airdrops",
    title: "Airdrop Platforms",
    icon: FaUsers,
    image: credentialsImg,
    color: "#3b82f6", // blue
    description:
      "Investigate suspicious wallet activity before distribution and route potentially coordinated addresses for review.",
    features: [
      "Individual wallet risk scores",
      "Potential relationship signals",
      "Cluster evidence for human review",
      "Allocation decision support",
    ],
  },
  {
    id: "integrators",
    title: "Platform Integrations",
    icon: FaRobot,
    image: agentImg,
    color: "#8b5cf6", // purple
    description:
      "Add API-based Solana wallet screening to existing launchpad and campaign workflows.",
    features: [
      "Server-side API integration",
      "Configurable review thresholds",
      "Wallet assessment attestations",
      "Documented prototype SDK status",
    ],
  },
];

export function UseCaseTabs() {
  const [activeTab, setActiveTab] = useState("launchpads");
  const activeCase = USE_CASES.find((c) => c.id === activeTab) || USE_CASES[0];
  const Icon = activeCase.icon;

  return (
    <section className="relative py-16 sm:py-24 border-t border-gray-800">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center mb-12">
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white mb-4">
            Built for Your Use Case
          </h2>
          <p className="text-lg text-gray-400 max-w-2xl mx-auto">
            Wallet screening designed for Solana launchpads and airdrop
            platforms
          </p>
        </div>

        {/* Tab Strip */}
        <div className="flex flex-wrap justify-center gap-4 mb-12">
          {USE_CASES.map((useCase) => {
            const TabIcon = useCase.icon;
            return (
              <button
                key={useCase.id}
                onClick={() => setActiveTab(useCase.id)}
                className={`flex items-center gap-3 px-6 py-4 rounded-lg border transition-all ${
                  activeTab === useCase.id
                    ? "bg-cyan-500/10 border-cyan-500 text-white"
                    : "bg-gray-900/50 border-gray-800 text-gray-400 hover:border-gray-700"
                }`}
              >
                <TabIcon className="w-5 h-5" />
                <span className="font-semibold">{useCase.title}</span>
              </button>
            );
          })}
        </div>

        {/* Active Use Case Content */}
        <div className="grid md:grid-cols-2 gap-12 items-center">
          {/* Left: Description & Features */}
          <div className="space-y-6">
            <div
              className="inline-flex items-center justify-center w-16 h-16 rounded-lg"
              style={{
                borderWidth: "1px",
                borderColor: `${activeCase.color}4D`,
                backgroundColor: `${activeCase.color}0D`,
              }}
            >
              <Icon className="w-8 h-8" style={{ color: activeCase.color }} />
            </div>
            <h3 className="text-2xl sm:text-3xl font-bold text-white">
              {activeCase.title}
            </h3>
            <p className="text-lg text-gray-400 leading-relaxed">
              {activeCase.description}
            </p>
            <ul className="space-y-3">
              {activeCase.features.map((feature, index) => (
                <li
                  key={index}
                  className="flex items-start gap-3 text-gray-300"
                >
                  <span className="w-1.5 h-1.5 bg-cyan-400 rounded-full mt-2 flex-shrink-0" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <div className="pt-4">
              <Link
                href="/app"
                className="inline-flex items-center px-6 py-3 bg-cyan-500 hover:bg-cyan-600 text-white font-semibold rounded-lg transition-colors"
              >
                Get started
              </Link>
            </div>
          </div>

          {/* Right: Visual Placeholder */}
          <div className="relative h-96 rounded-lg border border-gray-800 overflow-hidden">
            <Image
              src={activeCase.image}
              alt={activeCase.title}
              fill
              sizes="(max-width: 768px) 100vw, 50vw"
              className="object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
          </div>
        </div>
      </div>
    </section>
  );
}
