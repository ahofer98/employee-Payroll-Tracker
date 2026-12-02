import { useState } from "react";
import { PayoutDialog } from "./components/PayoutDialog";
import { StubSheet } from "./components/Stub";
import { buildStub, paidAmount, payForTech, remainingAmount, stubPdfName, trackAdvances } from "./calc";
import { downloadStubPdf } from "./downloadStubPdf";
import { todayIso } from "./dates";
import { uid } from "./id";
import { sumMoney } from "./money";
import { CalendarScreen } from "./screens/CalendarScreen";
import { OrderScreen } from "./screens/OrderScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { TechsScreen } from "./screens/TechsScreen";
import { WeekScreen, type PayoutRequest } from "./screens/WeekScreen";
import { useStore } from "./store";
import type { PayMethod, Payout, PayoutKind } from "./types";

type Route =
  | { name: "week"; anchor: string; focusOrderId?: string }
  | { name: "calendar" }
  | { name: "order"; id?: string }
  | { name: "techs" }
  | { name: "settings" };

export function App() {
  const { ready, saveError, data, addPayouts, consumeAdvances } = useStore();
  const [route, setRoute] = useState<Route>({ name: "week", anchor: todayIso() });
  const [stubTech, setStubTech] = useState<{ techId: string; weekStart: string } | null>(null);
  const [payout, setPayout] = useState<PayoutRequest | null>(null);
  const stubTechRecord = stubTech ? data.techs.find((tech) => tech.id === stubTech.techId) : undefined;
  const pdfName = stubTech && stubTechRecord ? stubPdfName(stubTechRecord, stubTech.weekStart, data.orders) : "";

  if (!ready) return <div className="boot">Loading payroll…</div>;

  const stub = stubTech && stubTechRecord ? buildStub(data, stubTechRecord, stubTech.weekStart) : null;
  const payoutTech = payout ? data.techs.find((tech) => tech.id === payout.techId) : undefined;

  function record(result: {
    paidOn: string;
    method: PayMethod;
    confirmation: string;
    entries: { orderId: string; amount: number; kind: PayoutKind }[];
    deduct: number;
  }) {
    if (!payoutTech || !payout) return;
    if (payout.kind === "advance") {
      const amount = result.entries[0]?.amount ?? 0;
      if (amount <= 0) return;
      addPayouts([
        {
          id: uid(),
          techId: payoutTech.id,
          orderId: "",
          amount,
          method: result.method,
          confirmation: result.confirmation,
          paidOn: result.paidOn,
          kind: "advance",
          weekOf: payout.weekStart,
          dayOf: payout.day,
          includedInSettlement: false,
        },
      ]);
      setPayout(null);
      return;
    }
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
    if (result.deduct > 0) {
      consumeAdvances(payoutTech.id, payout.weekStart, payout.kind === "daily" ? payout.day : undefined, result.deduct);
    }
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
            onOpenPayout={(request) => setPayout(request)}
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
                <button type="button" className="ghost" onClick={() => stub && downloadStubPdf(stub, pdfName)}>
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
      {payout && payoutTech ? (
        <PayoutDialog
          tech={payoutTech}
          kind={payout.kind}
          day={payout.day}
          preselectId={payout.orderId}
          deduction={sumMoney(
            trackAdvances(data.payouts, payoutTech.id, payout.weekStart, payout.kind === "daily" ? payout.day : undefined)
              .filter((row) => !row.includedInSettlement)
              .map((row) => row.amount),
          )}
          rows={payout.orderIds.flatMap((orderId) => {
            const order = data.orders.find((item) => item.id === orderId);
            if (!order) return [];
            const pay = payForTech(order, payoutTech, data);
            if (!pay) return [];
            return [
              {
                orderId: order.id,
                roNumber: order.roNumber,
                customerName: order.customerName,
                remaining: remainingAmount(pay.total, paidAmount(data.payouts, payoutTech.id, order.id)),
              },
            ];
          })}
          onClose={() => setPayout(null)}
          onConfirm={record}
        />
      ) : null}
    </div>
  );
}
