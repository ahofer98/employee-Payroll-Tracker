import { useState } from "react";
import { PayoutDialog } from "./components/PayoutDialog";
import { StubSheet } from "./components/Stub";
import { buildStub, stubPdfName } from "./calc";
import { downloadStubPdf } from "./downloadStubPdf";
import { todayIso } from "./dates";
import { uid } from "./id";
import { CalendarScreen } from "./screens/CalendarScreen";
import { OrderScreen } from "./screens/OrderScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { TechsScreen } from "./screens/TechsScreen";
import { WeekScreen } from "./screens/WeekScreen";
import { useStore } from "./store";
import type { PayMethod, Payout, PayoutKind } from "./types";

type Route =
  | { name: "week"; anchor: string; focusOrderId?: string }
  | { name: "calendar" }
  | { name: "order"; id?: string }
  | { name: "techs" }
  | { name: "settings" };

type PayoutRequest = {
  techId: string;
  weekStart: string;
  kind: "daily" | "week" | "advance";
  orderId?: string;
};

export function App() {
  const { ready, saveError, data, addPayouts } = useStore();
  const [route, setRoute] = useState<Route>({ name: "week", anchor: todayIso() });
  const [stubTech, setStubTech] = useState<{ techId: string; weekStart: string } | null>(null);
  const [payout, setPayout] = useState<PayoutRequest | null>(null);
  const stubTechRecord = stubTech ? data.techs.find((tech) => tech.id === stubTech.techId) : undefined;
  const pdfName = stubTech && stubTechRecord ? stubPdfName(stubTechRecord, stubTech.weekStart, data.orders) : "";

  if (!ready) return <div className="boot">Loading payroll…</div>;

  const stub = stubTech && stubTechRecord ? buildStub(data, stubTechRecord, stubTech.weekStart) : null;
  const payoutTech = payout ? data.techs.find((tech) => tech.id === payout.techId) : undefined;
  const payoutStub = payoutTech && payout ? buildStub(data, payoutTech, payout.weekStart) : null;

  function record(result: {
    paidOn: string;
    method: PayMethod;
    confirmation: string;
    entries: { orderId: string; amount: number; kind: PayoutKind }[];
  }) {
    if (!payoutTech) return;
    const payouts: Payout[] = result.entries.map((entry) => ({
      id: uid(),
      techId: payoutTech.id,
      orderId: entry.orderId,
      amount: entry.amount,
      method: result.method,
      confirmation: result.confirmation,
      paidOn: result.paidOn,
      kind: entry.kind,
    }));
    addPayouts(payouts);
    setPayout(null);
  }

  return (
    <div className="app">
      <header className="top">
        <div>
          <p className="brand">{data.settings.shopName}</p>
          <strong>Payroll</strong>
        </div>
        <nav>
          <button type="button" className={route.name === "week" ? "nav on" : "nav"} onClick={() => setRoute({ name: "week", anchor: todayIso() })}>
            Week
          </button>
          <button type="button" className={route.name === "calendar" ? "nav on" : "nav"} onClick={() => setRoute({ name: "calendar" })}>
            Calendar
          </button>
          <button type="button" className={route.name === "order" ? "nav on" : "nav"} onClick={() => setRoute({ name: "order" })}>
            New RO
          </button>
          <button type="button" className={route.name === "techs" ? "nav on" : "nav"} onClick={() => setRoute({ name: "techs" })}>
            Technicians
          </button>
          <button type="button" className={route.name === "settings" ? "nav on" : "nav"} onClick={() => setRoute({ name: "settings" })}>
            Settings
          </button>
        </nav>
      </header>
      {saveError ? <p className="banner">{saveError}</p> : null}
      <main>
        {route.name === "week" ? (
          <WeekScreen
            anchor={route.anchor}
            focusOrderId={route.focusOrderId}
            onAnchor={(iso) => setRoute({ name: "week", anchor: iso })}
            onOpenOrder={(id) => setRoute({ name: "order", id })}
            onOpenStub={(techId, weekStart) => setStubTech({ techId, weekStart })}
            onOpenPayout={(techId, weekStart, kind, orderId) => setPayout({ techId, weekStart, kind, orderId })}
          />
        ) : null}
        {route.name === "calendar" ? (
          <CalendarScreen
            onOpenWeek={(iso) => setRoute({ name: "week", anchor: iso })}
            onOpenOrder={(id) => setRoute({ name: "order", id })}
          />
        ) : null}
        {route.name === "order" ? (
          <OrderScreen orderId={route.id} onClose={() => setRoute({ name: "week", anchor: todayIso() })} />
        ) : null}
        {route.name === "techs" ? <TechsScreen onOpenWeek={(iso) => setRoute({ name: "week", anchor: iso })} /> : null}
        {route.name === "settings" ? <SettingsScreen /> : null}
      </main>
      {stub && stubTech ? (
        <div className="modal-back" role="presentation">
          <div className="modal stub-modal" role="dialog" aria-labelledby="stub-title">
            <header className="modal-head no-print">
              <h2 id="stub-title">Weekly stub</h2>
              <div className="row-actions">
                <button type="button" className="ghost" onClick={() => stub && void downloadStubPdf(stub, pdfName)}>
                  Save PDF
                </button>
                <button type="button" className="primary" onClick={() => setStubTech(null)}>
                  Close
                </button>
              </div>
            </header>
            <StubSheet stub={stub} />
          </div>
        </div>
      ) : null}
      {payout && payoutTech && payoutStub ? (
        <PayoutDialog
          tech={payoutTech}
          kind={payout.kind}
          preselectId={payout.orderId}
          rows={payoutStub.rows.map((row) => ({
            orderId: row.orderId,
            roNumber: row.roNumber,
            customerName: row.customerName,
            remaining: row.remaining,
          }))}
          onClose={() => setPayout(null)}
          onConfirm={record}
        />
      ) : null}
    </div>
  );
}
