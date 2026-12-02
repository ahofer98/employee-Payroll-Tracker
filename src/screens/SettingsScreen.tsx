import { useState } from "react";
import { ChangeList } from "../components/ChangeList";
import { useStore } from "../store";
import type { PayrollData, Settings } from "../types";

export function SettingsScreen() {
  const { data, saveSettings, replaceData } = useStore();
  const [form, setForm] = useState<Settings>(data.settings);
  const [message, setMessage] = useState("");

  function update(patch: Partial<Settings>) {
    setForm((current) => ({ ...current, ...patch }));
  }

  function exportBackup() {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "payroll-backup.json";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function importBackup(file: File) {
    try {
      const parsed = JSON.parse(await file.text()) as PayrollData;
      if (!parsed || !Array.isArray(parsed.techs) || !Array.isArray(parsed.orders) || !Array.isArray(parsed.payouts)) {
        setMessage("That file is not a payroll backup.");
        return;
      }
      if (!window.confirm("Replace the techs, repair orders, and payments on this computer with the backup?")) return;
      replaceData(parsed);
      setForm({ ...data.settings, ...parsed.settings, weekStartsOn: 1 });
      setMessage("Backup restored.");
    } catch {
      setMessage("That file could not be read.");
    }
  }

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>Shop settings</h1>
          <p>The shop name prints on the stub. Trip pay, mileage, and commission live on each technician.</p>
        </div>
      </div>
      <form
        className="card form"
        onSubmit={(event) => {
          event.preventDefault();
          saveSettings(form);
          setMessage("Saved. Open and closed repair orders were not changed.");
        }}
      >
        <div className="form-grid">
          <label className="span-2">
            Shop name on the stub
            <input value={form.shopName} onChange={(event) => update({ shopName: event.target.value })} />
          </label>
        </div>
        <div className="formula">
          <p>
            <strong>Flat rate</strong> is earnable hours times that tech’s hourly rate.
          </p>
          <p>
            <strong>Commission</strong> is that tech’s percent of the labor dollars allocated to them. On a split, that
            is their percent of their share of the section. A tech on the whole section is paid on all of its labor.
          </p>
          <p>
            <strong>Trip</strong> is that tech’s local or extended service call, plus extra miles times that tech’s mileage
            rate. Extra miles start at 0. A trip override replaces that math when a ticket does not fit it.
          </p>
          <p>
            <strong>Misc</strong> is reimbursements, such as a parts pickup, and is not part of the trip.
          </p>
          <p>
            Full-time techs are paid for the week together. Part-time techs are paid by the day. An advance on weekly pay
            is deducted from the week check. An advance on daily pay is deducted from that day’s check.
          </p>
          <p>Weeks run Monday through Sunday. A rate change does not recalculate an RO that is already saved.</p>
        </div>
        <div className="row-actions">
          <button type="submit" className="primary">
            Save settings
          </button>
          <button type="button" className="ghost" onClick={exportBackup}>
            Export backup
          </button>
          <label className="file-button">
            Import backup
            <input
              type="file"
              accept="application/json"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importBackup(file);
                event.target.value = "";
              }}
            />
          </label>
        </div>
        {message ? <p className="note">{message}</p> : null}
        <p className="muted">Payroll is saved on this computer. Export a backup before moving computers.</p>
        <h3>Change log</h3>
        <ChangeList entries={data.changelog ?? []} />
      </form>
    </section>
  );
}
