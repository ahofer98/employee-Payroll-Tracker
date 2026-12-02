import type { StubModel } from "../calc";
import { money } from "../money";

export function StubSheet({ stub }: { stub: StubModel }) {
  return (
    <article className="stub">
      <h2>{stub.shopName}</h2>
      <p className="stub-kicker">Weekly pay stub</p>
      <p className="stub-name">{stub.techName}</p>
      {stub.address ? <p className="stub-address">{stub.address}</p> : null}
      <p>Payment method: {stub.payMethodLabel}</p>
      <p>
        Week: {stub.weekStart} to {stub.weekEnd}
      </p>
      {stub.rows.length === 0 ? <p>No repair orders this week.</p> : null}
      {stub.rows.map((row) => (
        <section key={row.orderId} className="stub-ro">
          <h3>
            #{row.roNumber} {row.completedOn} {row.statusLine}
          </h3>
          {row.customerName ? <p>{row.customerName}</p> : null}
          {row.vehicle ? <p>{row.vehicle}</p> : null}
          <p>Job groups: {row.jobGroups || "—"}</p>
          {row.reimbursementLine ? <p>{row.reimbursementLine}</p> : null}
          {row.advanceLines.map((line) => (
            <p key={line}>{line}</p>
          ))}
          <table>
            <thead>
              <tr>
                <th>Hours</th>
                <th>Flat rate</th>
                <th>Commission</th>
                <th>Trip</th>
                <th>Misc</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{row.componentsKnown ? row.hours.toFixed(2) : "—"}</td>
                <td>{row.componentsKnown ? `$${money(row.flat)}` : "—"}</td>
                <td>{row.componentsKnown ? row.commissionLabel : "—"}</td>
                <td>{row.componentsKnown ? `$${money(row.trip)}` : "—"}</td>
                <td>{row.componentsKnown ? `$${money(row.misc)}` : "—"}</td>
                <td>${money(row.total)}</td>
              </tr>
            </tbody>
          </table>
        </section>
      ))}
      {stub.settlementNote ? <p>{stub.settlementNote}</p> : null}
      <dl className="stub-totals">
        <div>
          <dt>Hours</dt>
          <dd>{stub.hoursKnown ? stub.hours.toFixed(2) : "—"}</dd>
        </div>
        <div>
          <dt>Flat rate</dt>
          <dd>{stub.hoursKnown ? `$${money(stub.flat)}` : "—"}</dd>
        </div>
        <div>
          <dt>Commission</dt>
          <dd>{stub.hoursKnown ? `$${money(stub.commission)}` : "—"}</dd>
        </div>
        <div>
          <dt>Trip</dt>
          <dd>{stub.hoursKnown ? `$${money(stub.trip)}` : "—"}</dd>
        </div>
        <div>
          <dt>Misc</dt>
          <dd>{stub.hoursKnown ? `$${money(stub.misc)}` : "—"}</dd>
        </div>
        <div>
          <dt>Week total</dt>
          <dd>${money(stub.total)}</dd>
        </div>
        <div>
          <dt>Already paid</dt>
          <dd>${money(stub.paid)}</dd>
        </div>
        <div>
          <dt>Remaining</dt>
          <dd>${money(stub.remaining)}</dd>
        </div>
        {stub.openAdvance > 0 ? (
          <div>
            <dt>Check after advances</dt>
            <dd>${money(stub.checkDue)}</dd>
          </div>
        ) : null}
        {stub.overpaid > 0 ? (
          <div>
            <dt>Overpaid</dt>
            <dd>${money(stub.overpaid)}</dd>
          </div>
        ) : null}
      </dl>
    </article>
  );
}
