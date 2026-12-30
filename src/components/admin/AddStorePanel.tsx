"use client";

import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { SetupLinkActions, type SetupLink } from "@/components/admin/OwnerSetupLink";
import { dashButton, dashField, Notice, Panel } from "@/components/dashboard/kit/ui";
import { customerPriceCents } from "@/lib/pricing";
import { OWN_SHOP } from "@/lib/own-shop";
import { DEFAULT_PROVINCE, SA_PROVINCES } from "@/lib/provinces";
import { STORE_TYPES } from "@/lib/vendor-readiness";

type ItemRow = {
  key: number;
  name: string;
  price: string;
  description: string;
  photo: File | null;
};

// Day numbers match the opening hours screen: 0 is Sunday.
const DAYS = [
  { day: 1, label: "Mon" },
  { day: 2, label: "Tue" },
  { day: 3, label: "Wed" },
  { day: 4, label: "Thu" },
  { day: 5, label: "Fri" },
  { day: 6, label: "Sat" },
  { day: 0, label: "Sun" },
];

let nextKey = 1;
const emptyRow = (): ItemRow => ({
  key: nextKey++,
  name: "",
  price: "",
  description: "",
  photo: null,
});

function minutes(time: string) {
  const [hours, mins] = time.split(":").map(Number);
  return hours * 60 + mins;
}

async function uploadPhoto(file: File) {
  const form = new FormData();
  form.set("file", file);
  form.set("kind", "product");
  const response = await fetch("/api/upload", { method: "POST", body: form });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || !json.ok) throw new Error(json.error || "A photo could not be uploaded.");
  return String(json.url);
}

// Lets Lethela set up a store and its menu for an owner who agreed to join, then hand it over.
// With `ownShop` it sets up Lethela's own shop instead, which has no other owner to hand over to.
export default function AddStorePanel({
  onCreated,
  ownShop = false,
}: {
  onCreated: () => void;
  ownShop?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ItemRow[]>(() => [emptyRow()]);
  const [days, setDays] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<(SetupLink & { name: string; items: number }) | null>(
    null,
  );

  const editRow = (key: number, change: Partial<ItemRow>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) || "").trim();
    setSaving(true);
    setError(null);
    try {
      const items = [];
      for (const row of rows) {
        if (!row.name.trim() && !row.price.trim()) continue;
        const priceCents = Math.round(Number(row.price.replace(",", ".")) * 100);
        if (!row.name.trim() || !Number.isFinite(priceCents) || priceCents < 100) {
          throw new Error(`Add a name and price for ${row.name.trim() || "every item"}.`);
        }
        items.push({
          name: row.name.trim(),
          description: row.description.trim(),
          priceCents,
          image: row.photo ? await uploadPhoto(row.photo) : null,
        });
      }
      const response = await fetch(ownShop ? "/api/admin/own-shop" : "/api/admin/vendors/create", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...(ownShop
            ? {}
            : { storeName: text("storeName"), ownerName: text("ownerName"), email: text("email") }),
          phone: text("phone"),
          storeType: text("storeType"),
          address: text("address"),
          suburb: text("suburb"),
          city: text("city"),
          province: text("province"),
          openDays: days,
          openMin: minutes(text("opens")),
          closeMin: minutes(text("closes")),
          items,
        }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok || !json.ok) throw new Error(json.error || "Could not create the store.");
      if (ownShop) {
        onCreated();
        return;
      }
      setCreated({
        name: json.vendor.name,
        items: json.itemCount,
        setupUrl: json.setupUrl,
        whatsappUrl: json.whatsappUrl,
      });
      setRows([emptyRow()]);
      setDays([]);
      onCreated();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not create the store.");
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <button type="button" className={dashButton.primary} onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        {ownShop ? `Set up ${OWN_SHOP.name}` : "Add a store"}
      </button>
    );
  }

  const close = () => {
    setOpen(false);
    setCreated(null);
    setError(null);
  };

  return (
    <Panel
      title={ownShop ? `Set up ${OWN_SHOP.name}` : "Add a store for an owner"}
      description={
        ownShop
          ? "Lethela's own shop. You run it from your own account, so there is no extra password."
          : "Only for an owner who agreed to join. They choose their own password at the end."
      }
      action={
        <button type="button" className={dashButton.quiet} onClick={close}>
          Close
        </button>
      }
    >
      {created ? (
        <div className="space-y-3">
          <Notice tone="success">
            {created.name} is set up with {created.items} {created.items === 1 ? "item" : "items"}.
            It goes live once the owner has chosen a password and the store details are complete.
          </Notice>
          <SetupLinkActions link={created} />
        </div>
      ) : (
        <form className="space-y-5" onSubmit={(event) => void submit(event)}>
          <div className="grid gap-4 sm:grid-cols-2">
            {ownShop ? null : (
              <>
                <Field label="Store name" name="storeName" required minLength={2} />
                <Field label="Owner's name" name="ownerName" />
                <Field label="Owner's email" name="email" type="email" required />
              </>
            )}
            <Field
              label={ownShop ? "Shop phone number" : "Owner's WhatsApp number"}
              name="phone"
              type="tel"
              required
            />
            <Field label="Street address" name="address" required={ownShop} />
            <Field label="Township or suburb" name="suburb" required={ownShop} />
            <Field label="City or town" name="city" required={ownShop} />
            <label className="grid gap-1.5">
              <span className={dashField.label}>Province</span>
              <select className={dashField.input} name="province" defaultValue={DEFAULT_PROVINCE}>
                {SA_PROVINCES.map((province) => (
                  <option key={province}>{province}</option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5">
              <span className={dashField.label}>Store type</span>
              <select className={dashField.input} name="storeType" defaultValue="">
                <option value="">Choose later</option>
                {STORE_TYPES.map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </select>
            </label>
          </div>

          <fieldset className="space-y-2">
            <legend className={dashField.label}>Open days</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {DAYS.map(({ day, label }) => (
                <label key={day} className="inline-flex min-h-10 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-lethela-primary"
                    checked={days.includes(day)}
                    onChange={(event) =>
                      setDays((current) =>
                        event.target.checked
                          ? [...current, day]
                          : current.filter((value) => value !== day),
                      )
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
            <div className="grid max-w-sm grid-cols-2 gap-4">
              <Field label="Opens" name="opens" type="time" defaultValue="09:00" required />
              <Field label="Closes" name="closes" type="time" defaultValue="18:00" required />
            </div>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className={dashField.label}>
              {ownShop ? "What the shop sells" : "Menu, at the store's own prices"}
            </legend>
            {rows.map((row, index) => (
              <div
                key={row.key}
                className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1fr_8rem]"
              >
                <input
                  className={dashField.input}
                  aria-label={`Item ${index + 1} name`}
                  placeholder="Item name"
                  maxLength={120}
                  value={row.name}
                  onChange={(event) => editRow(row.key, { name: event.target.value })}
                />
                <input
                  className={dashField.input}
                  aria-label={`Item ${index + 1} price in rand`}
                  placeholder="Price (R)"
                  inputMode="decimal"
                  value={row.price}
                  onChange={(event) => editRow(row.key, { price: event.target.value })}
                />
                <input
                  className={`${dashField.input} sm:col-span-2`}
                  aria-label={`Item ${index + 1} description`}
                  placeholder="Description (optional)"
                  maxLength={1000}
                  value={row.description}
                  onChange={(event) => editRow(row.key, { description: event.target.value })}
                />
                <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
                  <input
                    type="file"
                    className="min-w-0 max-w-full text-sm text-slate-600"
                    aria-label={`Item ${index + 1} photo`}
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    onChange={(event) =>
                      editRow(row.key, { photo: event.target.files?.[0] ?? null })
                    }
                  />
                  <button
                    type="button"
                    className={dashButton.quiet}
                    aria-label={`Remove item ${index + 1}`}
                    onClick={() =>
                      setRows((current) => current.filter((item) => item.key !== row.key))
                    }
                  >
                    <Trash2 aria-hidden="true" />
                    Remove
                  </button>
                </div>
                <PriceHint price={row.price} />
              </div>
            ))}
            <button
              type="button"
              className={dashButton.secondary}
              onClick={() => setRows((current) => [...current, emptyRow()])}
            >
              <Plus aria-hidden="true" />
              Add another item
            </button>
          </fieldset>

          {error ? <Notice tone="danger">{error}</Notice> : null}
          <button type="submit" className={dashButton.primary} disabled={saving}>
            {saving ? "Creating the store…" : "Create store"}
          </button>
        </form>
      )}
    </Panel>
  );
}

function PriceHint({ price }: { price: string }) {
  const cents = Math.round(Number(price.replace(",", ".")) * 100);
  if (!Number.isFinite(cents) || cents < 100) return null;
  return (
    <p className={`${dashField.hint} sm:col-span-2`}>
      The store receives R{(cents / 100).toFixed(2)}. Customers see R
      {(customerPriceCents(cents) / 100).toFixed(2)}.
    </p>
  );
}

function Field({
  label,
  ...input
}: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="grid gap-1.5">
      <span className={dashField.label}>{label}</span>
      <input className={dashField.input} maxLength={240} {...input} />
    </label>
  );
}
