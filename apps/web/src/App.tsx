import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  civilToday,
  commitMigration,
  createShift,
  describeHoursStanding,
  describeStubPickup,
  describeTipshare,
  dollarsToCents,
  formatCents,
  formatDeposit,
  formatHours,
  formatLongDate,
  formatRange,
  hoursToHundredths,
  matchStubTipshare,
  monthRollup,
  payWeekForDate,
  previewMigration,
  quoteForShift,
  replaceWeekHoursFromStub,
  stubPickupStatus,
  updateShiftHours,
  upsertWeekStub,
  weeklySummaries,
  type WeekStubRecord,
  type AccountSnapshot,
  type MigrationPreview,
  type PayStub,
  type TipshareConfig,
} from "@tip-tracker/domain";
import { accountStore, loadPreview, PREVIEW_USER, savePreview } from "./browserStore";
import sampleExport from "../../../packages/domain/fixtures/sample-shifts.json";

type Tab = "shifts" | "weeks" | "stub" | "import" | "settings";

const SAMPLE_STUB = {
  date: "2026-01-15",
  nonCash: "1000",
  transfer: "0",
  tipShare: "100",
  hours: "30",
  health: "100",
  net: "700",
};

export function App() {
  const [snapshot, setSnapshot] = useState<AccountSnapshot | null>(null);
  const [tab, setTab] = useState<Tab>("shifts");
  const [error, setError] = useState("");
  const today = civilToday("America/Chicago");

  useEffect(() => {
    loadPreview().then(setSnapshot).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : "Could not open saved data");
    });
  }, []);

  async function update(next: AccountSnapshot) {
    setSnapshot(next);
    await savePreview(next);
  }

  if (!snapshot) {
    return <main className="shell"><p>{error || "Opening Tip Tracker…"}</p></main>;
  }

  return (
    <main className="shell">
      <header className="top">
        <h1>Tip Tracker</h1>
        <p className="banner">
          Sample data for Example Server. Every number is made up. Tipshare is {describeTipshare(snapshot.tipshare)}. Cash tips are outside that formula.
        </p>
      </header>
      <nav className="tabs">
        {(["shifts", "weeks", "stub", "import", "settings"] as const).map((name) => (
          <button key={name} className={tab === name ? "active" : ""} type="button" onClick={() => { setTab(name); setError(""); }}>
            {name[0].toUpperCase() + name.slice(1)}
          </button>
        ))}
      </nav>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {tab === "shifts" ? <Shifts snapshot={snapshot} today={today} onError={setError} onSave={update} /> : null}
      {tab === "weeks" ? <Weeks snapshot={snapshot} today={today} /> : null}
      {tab === "stub" ? <StubPanel snapshot={snapshot} onError={setError} onSave={update} /> : null}
      {tab === "import" ? <ImportPanel snapshot={snapshot} onError={setError} onSave={update} /> : null}
      {tab === "settings" ? <Settings snapshot={snapshot} onSave={update} /> : null}
    </main>
  );
}

function Shifts({
  snapshot,
  today,
  onError,
  onSave,
}: {
  snapshot: AccountSnapshot;
  today: string;
  onError: (message: string) => void;
  onSave: (next: AccountSnapshot) => Promise<void>;
}) {
  const [date, setDate] = useState(today);
  const [cash, setCash] = useState("");
  const [card, setCard] = useState("");
  const [transfer, setTransfer] = useState("");
  const [hours, setHours] = useState("");
  const [note, setNote] = useState("");

  const shifts = [...snapshot.shifts].sort((a, b) => (a.date < b.date ? 1 : -1));

  async function saveShift(event: FormEvent) {
    event.preventDefault();
    onError("");
    if (!hours.trim()) {
      onError("Hours are required");
      return;
    }
    try {
      const shift = createShift({
        id: crypto.randomUUID(),
        date,
        cashTipsCents: dollarsToCents(Number(cash || 0)),
        cardTipsCents: dollarsToCents(Number(card || 0)),
        transferTipCents: dollarsToCents(Number(transfer || 0)),
        hoursHundredths: hoursToHundredths(Number(hours)),
        note,
      });
      await onSave({ ...snapshot, shifts: [...snapshot.shifts, shift] });
      setCash("");
      setCard("");
      setTransfer("");
      setHours("");
      setNote("");
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not save the shift");
    }
  }

  async function remove(id: string) {
    await onSave({ ...snapshot, shifts: snapshot.shifts.filter((shift) => shift.id !== id) });
  }

  return (
    <section>
      <form className="card" onSubmit={saveShift}>
        <h2>Log A Shift</h2>
        <label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
        <div className="row">
          <label>Cash tips<input inputMode="decimal" value={cash} onChange={(event) => setCash(event.target.value)} placeholder="0.00" /></label>
          <label>Card tips<input inputMode="decimal" value={card} onChange={(event) => setCard(event.target.value)} placeholder="0.00" /></label>
        </div>
        <div className="row">
          <label>Transfer tip<input inputMode="decimal" value={transfer} onChange={(event) => setTransfer(event.target.value)} placeholder="0.00" /></label>
          <label>Hours<input inputMode="decimal" value={hours} onChange={(event) => setHours(event.target.value)} placeholder="Required" required /></label>
        </div>
        <label>Note<input value={note} onChange={(event) => setNote(event.target.value)} /></label>
        <p className="hint">Cash is not tipshared. Card and transfer use {describeTipshare(snapshot.tipshare)}.</p>
        <button type="submit">Save shift</button>
      </form>
      {shifts.length === 0 ? <p className="empty">No shifts yet.</p> : null}
      <ul className="list">
        {shifts.map((shift) => {
          const quote = quoteForShift(shift, snapshot.tipshare);
          return (
            <li key={shift.id} className="card shift">
              <div>
                <strong>{shift.date}</strong>
                <p>
                  Cash {formatCents(shift.cashTipsCents)} · Card {formatCents(shift.cardTipsCents)} · Transfer {formatCents(shift.transferTipCents)}
                </p>
                <p>
                  <label>
                    Hours
                    <input
                      aria-label={`Hours for ${shift.date}`}
                      defaultValue={formatHours(shift.hoursHundredths)}
                      key={`${shift.id}-${shift.hoursHundredths}`}
                      onBlur={(event) => {
                        onError("");
                        try {
                          const next = updateShiftHours(shift, hoursToHundredths(Number(event.target.value)));
                          void onSave({
                            ...snapshot,
                            shifts: snapshot.shifts.map((item) => (item.id === shift.id ? next : item)),
                          });
                        } catch (reason) {
                          onError(reason instanceof Error ? reason.message : "Hours are required");
                        }
                      }}
                    />
                  </label>
                  {shift.hoursSource === "stub" ? " from pay stub." : shift.hoursEstimated ? " Placeholder, estimated." : ""}
                  {shift.note ? ` · ${shift.note}` : ""}
                </p>
              </div>
              <div className="end">
                <strong>Tipshare {formatCents(quote.amountCents)}</strong>
                <button type="button" className="ghost" onClick={() => remove(shift.id)}>Delete</button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Weeks({ snapshot, today }: { snapshot: AccountSnapshot; today: string }) {
  const weeks = useMemo(
    () => weeklySummaries(snapshot.shifts, snapshot.stubs, {
      today,
      hoursTargetHundredths: snapshot.weeklyHoursTargetHundredths,
      tipshare: snapshot.tipshare,
      weekStubs: snapshot.weekStubs,
    }),
    [snapshot, today],
  );
  return (
    <section>
      <p className="hint">Target {formatHours(snapshot.weeklyHoursTargetHundredths)} hours. Change it in Settings.</p>
      {weeks.map((week) => {
        const stub = snapshot.stubs.find((item) => item.confirmed && item.periodStart === week.week.start);
        const match = stub ? matchStubTipshare(stub, snapshot.tipshare) : null;
        const standing = week.hoursStanding;
        return (
          <article key={week.week.start} className="card">
            <header className="split">
              <h2>{week.label}</h2>
              <span>{week.shifts.length} shifts</span>
            </header>
            <p>{formatDeposit(week.week)}</p>
            {snapshot.weekStubs.find((item) => item.periodStart === week.week.start)?.adviceDate ? (
              <p className="hint">Advice date {formatLongDate(snapshot.weekStubs.find((item) => item.periodStart === week.week.start)!.adviceDate!)}</p>
            ) : null}
            {describeStubPickup(stubPickupStatus(week.week, today, week.cardSource === "stub"), week.week) ? (
              <p className="hint">{describeStubPickup(stubPickupStatus(week.week, today, week.cardSource === "stub"), week.week)}</p>
            ) : null}
            <p className={standing.state === "short" ? "flag" : ""}>
              {standing.state === "short" ? "Under the hours target. " : ""}
              {describeHoursStanding(standing)} · {week.hoursSourceLabel}
            </p>
            {week.hoursEstimated ? (
              <p className="hint">Placeholder hours, estimated. A stub for this week replaces them.</p>
            ) : null}
            <p>
              Card tips {formatCents(week.cardTipsCents)} ({week.cardSource === "stub" ? "from pay stub" : "entered"})
              {week.cardSource === "stub"
                ? ` · entered ${formatCents(week.enteredCardTipsCents)} · difference ${formatCents(week.cardDifferenceCents)}`
                : ""}
            </p>
            <p>
              Tipshare {formatCents(week.tipshareCents)} ({week.tipshareLabel})
              {week.tipshareSource === "stub"
                ? ` · estimate ${formatCents(week.tipshareEstimateCents)} · difference ${formatCents(week.tipshareDifferenceCents)}`
                : ""}
            </p>
            {week.duplicateDay ? (
              <p className="flag">Provisional: more than one shift shares a date. Both were kept.</p>
            ) : null}
            <p>Healthcare {formatCents(week.healthcareCents)}{week.cardSource === "stub" ? " from pay stub" : ""}</p>
            {match ? (
              <p className="gap">
                Stub tipshare {formatCents(match.stubTipshareCents)} · Calculated {formatCents(match.calculatedCents)} · Difference {formatCents(match.differenceCents)}
              </p>
            ) : null}
          </article>
        );
      })}
      <NovemberCoverage snapshot={snapshot} today={today} />
      {snapshot.parkedLegacyStubs.filter((stub) => !snapshot.weekStubs.some((week) => week.periodStart === stub.periodStart)).map((stub) => (
        <article key={stub.id} className="card">
          <h2>{formatRange(stub.periodStart, stub.periodEnd)}</h2>
          <p className="hint">
            Legacy stub parked on this pay week, not confirmed. It had been saved on later shifts. Net {formatCents(stub.netCents ?? 0)}, tipshare {formatCents(stub.tipshareCents ?? 0)}, health {formatCents(stub.healthCents ?? 0)}, taxes {formatCents(stub.taxesCents ?? 0)}.
          </p>
        </article>
      ))}
    </section>
  );
}

function NovemberCoverage({ snapshot, today }: { snapshot: AccountSnapshot; today: string }) {
  if (snapshot.shifts.length === 0 && snapshot.weekStubs.length === 0) return null;
  const november = monthRollup(2026, 1, snapshot.shifts, snapshot.weekStubs, snapshot.tipshare, today);
  return (
    <section className="card">
      <h2>January 2026</h2>
      <p>
        Card {formatCents(november.cardTipsCents)} · Tipshare {formatCents(november.tipshareCents)} · Hours {formatHours(november.hoursHundredths)} · Cash {formatCents(november.cashTipsCents)}
      </p>
      <p className="hint">Sample month. Includes a stub-only week with no shifts. Gaps stay empty.</p>
      <ul className="list">
        {november.gaps.map((gap) => (
          <li key={gap.week.start}>{gap.label}: {gap.reason}</li>
        ))}
      </ul>
    </section>
  );
}

function StubPanel({
  snapshot,
  onError,
  onSave,
}: {
  snapshot: AccountSnapshot;
  onError: (message: string) => void;
  onSave: (next: AccountSnapshot) => Promise<void>;
}) {
  const [form, setForm] = useState(SAMPLE_STUB);
  const draft = draftMatch(form, snapshot.tipshare);

  function setField(key: keyof typeof SAMPLE_STUB, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function saveStub(event: FormEvent) {
    event.preventDefault();
    onError("");
    try {
      const week = payWeekForDate(form.date);
      const stub: PayStub = {
        id: crypto.randomUUID(),
        confirmed: true,
        periodStart: week.start,
        periodEnd: week.end,
        documentDate: null,
        regularHoursHundredths: hoursToHundredths(Number(form.hours || 0)),
        regularRateCents: 1500,
        regularWagesCents: 0,
        attireAllowanceCents: 0,
        nonCashTipsCents: dollarsToCents(Number(form.nonCash || 0)),
        tipShareContributionCents: dollarsToCents(Number(form.tipShare || 0)),
        transferTipContributionCents: dollarsToCents(Number(form.transfer || 0)),
        grossCents: 0,
        healthInsuranceCents: dollarsToCents(Number(form.health || 0)),
        federalCents: 0,
        medicareCents: 0,
        socialSecurityCents: 0,
        netCents: dollarsToCents(Number(form.net || 0)),
        ytd: null,
        sourceFileName: "sample",
      };
      const stubs = snapshot.stubs.filter((item) => item.periodStart !== stub.periodStart);
      const hours = hoursToHundredths(Number(form.hours || 0));
      const shifts = hours > 0
        ? replaceWeekHoursFromStub(snapshot.shifts, week.start, hours)
        : snapshot.shifts;
      const weekStub: WeekStubRecord = {
        id: `stub-${week.start}`,
        periodStart: week.start,
        periodEnd: week.end,
        source: "stub",
        regularHoursHundredths: hours,
        overtimeHoursHundredths: 0,
        totalHoursHundredths: hours,
        nonCashTipsCents: dollarsToCents(Number(form.nonCash || 0)),
        tipShareContributionCents: dollarsToCents(Number(form.tipShare || 0)),
        transferTipContributionCents: dollarsToCents(Number(form.transfer || 0)),
        healthInsuranceCents: dollarsToCents(Number(form.health || 0)),
        netCents: dollarsToCents(Number(form.net || 0)),
        adviceDate: null,
      };
      await onSave({
        ...snapshot,
        shifts,
        stubs: [...stubs, stub],
        weekStubs: upsertWeekStub(snapshot.weekStubs, weekStub),
      });
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Could not save the stub");
    }
  }

  return (
    <section className="card">
      <h2>Stub match</h2>
      <p className="hint">
        Sample stub. The week shows the stub amount and the 13.5% estimate side by side. The stub wins for that week.
      </p>
      <form onSubmit={saveStub}>
        <label>A date in the pay week<input type="date" value={form.date} onChange={(event) => setField("date", event.target.value)} required /></label>
        <div className="row">
          <label>Non-cash tips<input value={form.nonCash} onChange={(event) => setField("nonCash", event.target.value)} /></label>
          <label>Transfer tip<input value={form.transfer} onChange={(event) => setField("transfer", event.target.value)} /></label>
        </div>
        <div className="row">
          <label>Tip share on the stub<input value={form.tipShare} onChange={(event) => setField("tipShare", event.target.value)} /></label>
          <label>Hours on the stub<input value={form.hours} onChange={(event) => setField("hours", event.target.value)} /></label>
        </div>
        <div className="row">
          <label>Healthcare<input value={form.health} onChange={(event) => setField("health", event.target.value)} /></label>
          <label>Net pay<input value={form.net} onChange={(event) => setField("net", event.target.value)} /></label>
        </div>
        <p className="gap">
          Calculated {formatCents(draft.calculatedCents)} · Stub {formatCents(draft.stubTipshareCents)} · Difference {formatCents(draft.differenceCents)}
        </p>
        <div className="row">
          <button type="button" className="ghost" onClick={() => setForm(SAMPLE_STUB)}>Fill sample stub</button>
          <button type="submit">Save stub</button>
        </div>
      </form>
    </section>
  );
}

function draftMatch(form: typeof SAMPLE_STUB, config: TipshareConfig) {
  return matchStubTipshare({
    nonCashTipsCents: dollarsToCents(Number(form.nonCash || 0)),
    transferTipContributionCents: dollarsToCents(Number(form.transfer || 0)),
    tipShareContributionCents: dollarsToCents(Number(form.tipShare || 0)),
  }, config);
}

function ImportPanel({
  snapshot,
  onError,
  onSave,
}: {
  snapshot: AccountSnapshot;
  onError: (message: string) => void;
  onSave: (next: AccountSnapshot) => Promise<void>;
}) {
  const [raw, setRaw] = useState("");
  const [preview, setPreview] = useState<MigrationPreview | null>(null);

  function buildPreview() {
    onError("");
    try {
      setPreview(previewMigration(raw, {
        today: civilToday("America/Chicago"),
        hoursPerPeriodHundredths: snapshot.weeklyHoursTargetHundredths,
      }));
    } catch (reason) {
      setPreview(null);
      onError(reason instanceof Error ? reason.message : "Could not read that export");
    }
  }

  async function approve() {
    if (!preview) return;
    onError("");
    try {
      const saved = await commitMigration(accountStore, PREVIEW_USER, preview, new Date().toISOString());
      setPreview(null);
      setRaw("");
      await onSave(saved);
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Import failed");
    }
  }

  return (
    <section className="card">
      <h2>Import the live export</h2>
      <p className="hint">
        Each shift keeps its id and date. Periods whose imported hours are all zero get one placeholder split of the weekly hours setting, marked estimated. Tipshare is recomputed with {describeTipshare(snapshot.tipshare)}. Transfer tip is a field on each shift because the formula runs per shift; a stub's transfer line is separate and is only used when matching that stub.
      </p>
      {snapshot.migrationAppliedAt ? <p>Imported {snapshot.migrationAppliedAt}.</p> : null}
      <textarea value={raw} onChange={(event) => setRaw(event.target.value)} rows={8} placeholder="[]" />
      <div className="row">
        <button type="button" onClick={() => { setRaw(JSON.stringify(sampleExport)); setPreview(previewMigration(sampleExport, { today: civilToday("America/Chicago"), hoursPerPeriodHundredths: snapshot.weeklyHoursTargetHundredths })); }}>Load sample data</button>
        <button type="button" onClick={buildPreview}>Preview import</button>
        <button type="button" disabled={!preview} onClick={approve}>Approve import</button>
      </div>
      {preview ? <MigrationTables preview={preview} /> : null}
    </section>
  );
}

function MigrationTables({ preview }: { preview: MigrationPreview }) {
  return (
    <div>
      <h3>Removed duplicates</h3>
      <ul className="list">
        {preview.excluded.map((shift) => (
          <li key={shift.id}>
            {shift.id} · {shift.date} · card {formatCents(shift.cardTipsCents)} · cash {formatCents(shift.cashTipsCents)}. {shift.reason}
          </li>
        ))}
      </ul>
      <h3>Hours backfill</h3>
      <p className="hint">Before is the imported zero. After is the one-time placeholder. It does not run again.</p>
      <ul className="list">
        {preview.backfill.map((row) => (
          <li key={row.id}>
            {row.date} · {row.weekLabel} · {formatHours(row.beforeHundredths)} → {formatHours(row.afterHundredths)} estimated
          </li>
        ))}
      </ul>
      <h3>Flags</h3>
      <ul className="list">
        {preview.flags.map((flag) => <li key={flag.code + flag.shiftIds.join("-")}>{flag.message}</li>)}
      </ul>
      <h3>Before, Friday–Thursday</h3>
      <WeekTable weeks={preview.before} />
      <h3>After, Wednesday–Tuesday</h3>
      <WeekTable weeks={preview.after} showNew />
      <h3>Each shift</h3>
      <ul className="list">
        {preview.moves.map((move) => (
          <li key={move.id}>{move.date} · {move.id} · {move.fromLabel} → {move.toLabel}</li>
        ))}
      </ul>
    </div>
  );
}

function WeekTable({ weeks, showNew = false }: { weeks: MigrationPreview["before"]; showNew?: boolean }) {
  return (
    <ul className="list">
      {weeks.map((week) => (
        <li key={week.start}>
          {week.label}: {week.shiftIds.join(", ") || "no shifts"} · card {formatCents(week.cardTipsCents)}
          {showNew && week.newTotals ? ` · new tipshare ${formatCents(week.newTotals.tipshareCents)}` : ""}
          {week.legacyStub ? " · old stub not confirmed" : ""}
        </li>
      ))}
    </ul>
  );
}

function Settings({
  snapshot,
  onSave,
}: {
  snapshot: AccountSnapshot;
  onSave: (next: AccountSnapshot) => Promise<void>;
}) {
  const percent = (snapshot.tipshare.rateNumerator / snapshot.tipshare.rateDenominator) * 100;
  async function setTarget(value: string) {
    const hours = Number(value);
    if (!Number.isFinite(hours) || hours < 0) return;
    await onSave({ ...snapshot, weeklyHoursTargetHundredths: hoursToHundredths(hours) });
  }
  async function setRate(value: string) {
    const rate = Number(value);
    if (!Number.isFinite(rate) || rate < 0) return;
    await onSave({
      ...snapshot,
      tipshare: {
        ...snapshot.tipshare,
        rateNumerator: Math.round(rate * 10),
        rateDenominator: 1000,
      },
    });
  }
  async function toggle(key: "applyToCash" | "applyToCard" | "applyToTransfer") {
    await onSave({
      ...snapshot,
      tipshare: { ...snapshot.tipshare, [key]: !snapshot.tipshare[key] },
    });
  }
  return (
    <section className="card">
      <h2>Settings</h2>
      <label>
        Weekly hours target
        <input
          type="number"
          min="0"
          step="0.25"
          value={formatHours(snapshot.weeklyHoursTargetHundredths)}
          onChange={(event) => setTarget(event.target.value)}
        />
      </label>
      <label>
        Tipshare percent
        <input type="number" min="0" step="0.1" value={percent.toFixed(1)} onChange={(event) => setRate(event.target.value)} />
      </label>
      <label className="check"><input type="checkbox" checked={snapshot.tipshare.applyToCash} onChange={() => toggle("applyToCash")} /> Cash tips</label>
      <label className="check"><input type="checkbox" checked={snapshot.tipshare.applyToCard} onChange={() => toggle("applyToCard")} /> Card tips</label>
      <label className="check"><input type="checkbox" checked={snapshot.tipshare.applyToTransfer} onChange={() => toggle("applyToTransfer")} /> Transfer tips</label>
      <p className="hint">Every screen uses this. Right now: {describeTipshare(snapshot.tipshare)}.</p>
    </section>
  );
}
