import { useState } from "react";
import { DEFAULTS, validate, type Settings as S } from "../ux/settings";

export function Settings({ settings, save, canEdit }: { settings: S; save: (s: S) => void; canEdit: boolean }) {
  const [draft, setDraft] = useState(settings);
  const [saved, setSaved] = useState(false);
  const errors = validate(draft);
  const edit = (change: (d: S) => void) => { const d = structuredClone(draft); change(d); setDraft(d); setSaved(false); };
  const num = (v: string) => (v === "" ? NaN : Number(v));
  const val = (n: number) => (Number.isNaN(n) ? "" : n);
  return (
    <form onSubmit={e => { e.preventDefault(); if (canEdit && !errors.length) { save(draft); setSaved(true); } }} noValidate>
      {!canEdit && <p className="notice">Only an administrator can change settings. You are viewing them read-only.</p>}
      <fieldset disabled={!canEdit}>
        <section className="panel">
          <h2>Tariffs (€ per kWh)</h2>
          <div className="fields">
            {(["off_peak", "peak", "weekend"] as const).map(k => (
              <label key={k}>{{ off_peak: "Off-peak", peak: "Peak", weekend: "Weekend" }[k]}
                <input type="number" step="0.01" min="0" value={val(draft.tariffs[k])} onChange={e => edit(d => { d.tariffs[k] = num(e.target.value); })} />
              </label>
            ))}
            <label>Peak starts (weekdays)<input type="time" value={draft.tariffs.peakStart} onChange={e => edit(d => { d.tariffs.peakStart = e.target.value; })} /></label>
            <label>Peak ends<input type="time" value={draft.tariffs.peakEnd} onChange={e => edit(d => { d.tariffs.peakEnd = e.target.value; })} /></label>
          </div>
        </section>
        {(["Home", "Office"] as const).map(b => (
          <section className="panel" key={b}>
            <h2>{b}s: operating hours and alert limits</h2>
            <div className="fields">
              <label>Opens<input type="time" value={draft.schedules[b].start} onChange={e => edit(d => { d.schedules[b].start = e.target.value; })} /></label>
              <label>Closes<input type="time" value={draft.schedules[b].end} onChange={e => edit(d => { d.schedules[b].end = e.target.value; })} /></label>
              <label>Power limit (W)<input type="number" step="100" min="0" value={val(draft.thresholds[b].maxW)} onChange={e => edit(d => { d.thresholds[b].maxW = num(e.target.value); })} /></label>
              <label>Off-hours limit (W)<input type="number" step="100" min="0" value={val(draft.thresholds[b].offHoursW)} onChange={e => edit(d => { d.thresholds[b].offHoursW = num(e.target.value); })} /></label>
              <label className="check"><input type="checkbox" checked={draft.schedules[b].weekdaysOnly} onChange={e => edit(d => { d.schedules[b].weekdaysOnly = e.target.checked; })} /> Weekdays only</label>
            </div>
          </section>
        ))}
        <section className="panel">
          <h2>Notifications</h2>
          <label className="check"><input type="checkbox" checked={draft.useMeterFlags} onChange={e => edit(d => { d.useMeterFlags = e.target.checked; })} /> Also alert on readings flagged as anomalies</label>
        </section>
        {errors.length > 0 && <ul className="errors" role="alert">{errors.map(e => <li key={e}>{e}</li>)}</ul>}
        <div className="toolbar">
          <button type="submit" disabled={errors.length > 0}>Save settings</button>
          <button type="button" onClick={() => { setDraft(DEFAULTS); setSaved(false); }}>Load defaults</button>
          {saved && <span role="status">Saved. New limits apply to readings from now on.</span>}
        </div>
      </fieldset>
    </form>
  );
}
