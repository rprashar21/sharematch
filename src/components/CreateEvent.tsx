import { useState, type FormEvent } from "react";
import { ArrowRight, Info } from "lucide-react";
import {
  money,
  splitShares,
  type EventInput,
  type EventRecord,
  type Repository,
} from "../domain";
import Modal from "./Modal";
export default function CreateEvent({
  repo,
  onClose,
  onCreated,
}: {
  repo: Repository;
  onClose: () => void;
  onCreated: (e: EventRecord) => void;
}) {
  const [form, setForm] = useState<EventInput>({
      title: "",
      sport: "Football",
      location: "",
      date: "",
      total: "",
      capacity: "10",
      description: "",
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const set = (key: keyof EventInput, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));
  let shares: number[] = [];
  try {
    shares = splitShares(
      Math.round(Number(form.total) * 100),
      Number(form.capacity),
    );
  } catch {
    /* Show the split once input is valid. */
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onCreated(await repo.create(form));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Event could not be created.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Make a plan" onClose={onClose}>
      <p className="muted modal-intro">
        You bring the people. We’ll sort the shares.
      </p>
      <form onSubmit={submit} className="form-stack">
        <label>
          Event name
          <input
            required
            maxLength={100}
            placeholder="e.g. Friday night football"
            value={form.title}
            onChange={(e) => set("title", e.target.value)}
          />
        </label>
        <div className="form-grid">
          <label>
            Event type
            <select
              value={form.sport}
              onChange={(e) => set("sport", e.target.value)}
            >
              {["Football", "Padel", "Tennis", "Dinner", "Trip", "Other"].map(
                (s) => (
                  <option key={s}>{s}</option>
                ),
              )}
            </select>
          </label>
          <label>
            Date and time
            <input
              type="datetime-local"
              required
              value={form.date}
              onChange={(e) => set("date", e.target.value)}
            />
          </label>
        </div>
        <label>
          Location
          <input
            required
            maxLength={200}
            placeholder="Venue or meeting point"
            value={form.location}
            onChange={(e) => set("location", e.target.value)}
          />
        </label>
        <div className="form-grid">
          <label>
            Total cost (£)
            <input
              type="number"
              min="0.01"
              max="100000"
              step="0.01"
              placeholder="100.00"
              required
              value={form.total}
              onChange={(e) => set("total", e.target.value)}
            />
          </label>
          <label>
            Number of people
            <input
              type="number"
              min="1"
              max="100"
              step="1"
              required
              value={form.capacity}
              onChange={(e) => set("capacity", e.target.value)}
            />
          </label>
        </div>
        <label>
          A note for your friends <span className="optional">(optional)</span>
          <textarea
            rows={3}
            maxLength={1000}
            placeholder="What should everyone know?"
            value={form.description}
            onChange={(e) => set("description", e.target.value)}
          />
        </label>
        <div className="split-preview">
          <Info size={19} />
          <div>
            {shares.length ? (
              <>
                <strong>
                  {money(shares[0])}
                  {shares.at(-1) !== shares[0]
                    ? `–${money(shares.at(-1)!)}`
                    : ""}{" "}
                  per person
                </strong>
                <span>
                  {form.capacity} equal shares. Any spare pennies are shared
                  fairly.
                </span>
              </>
            ) : (
              <span>Add the cost and group size to see everyone’s share.</span>
            )}
          </div>
        </div>
        <p className="fine-print">
          The cost and number of places are fixed once you create the event.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="button primary full" disabled={busy}>
          {busy ? "Creating…" : "Create event and invitation"}
          <ArrowRight size={17} />
        </button>
      </form>
    </Modal>
  );
}
