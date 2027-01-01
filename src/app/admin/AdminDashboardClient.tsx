"use client";

import { useState } from "react";
import { AdSettings } from "@/components/admin/AdSettings";
import { GameAccessPanel } from "@/components/admin/GameAccessPanel";
import { GamesPanel } from "@/components/admin/GamesPanel";
import { OrdersPanel } from "@/components/admin/OrdersPanel";
import { PartiesPanel } from "@/components/admin/PartiesPanel";
import { PassesPanel } from "@/components/admin/PassesPanel";
import { PlanSettings } from "@/components/admin/PlanSettings";
import { TagsPanel } from "@/components/admin/TagsPanel";
import { useAuth } from "@/providers/AuthProvider";

const TABS = {
  games: "Games",
  tags: "Tags",
  access: "Give games",
  people: "Codes and people",
  orders: "Purchases and refunds",
  settings: "Prices and ads",
  parties: "Parties",
};
type Tab = keyof typeof TABS;

export default function AdminDashboardClient() {
  const { monetization, refreshState } = useAuth();
  const [tab, setTab] = useState<Tab>("games");

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="text-4xl">Admin</h1>
      <nav aria-label="Admin sections" className="mb-8 mt-5 flex flex-wrap gap-2">
        {(Object.keys(TABS) as Tab[]).map((id) => (
          <button
            key={id}
            type="button"
            data-leaves={tab !== id || undefined}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => setTab(id)}
            className={`btn btn-small ${tab === id ? "btn-ink" : ""}`}
          >
            {TABS[id]}
          </button>
        ))}
      </nav>
      {tab === "games" && <GamesPanel />}
      {tab === "tags" && <TagsPanel />}
      {tab === "access" && <GameAccessPanel />}
      {tab === "people" && <PassesPanel onChanged={() => void refreshState()} />}
      {tab === "orders" && <OrdersPanel />}
      {tab === "settings" && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <PlanSettings monetization={monetization} onSaved={refreshState} />
          <AdSettings monetization={monetization} onSaved={refreshState} />
        </div>
      )}
      {tab === "parties" && <PartiesPanel />}
    </div>
  );
}
