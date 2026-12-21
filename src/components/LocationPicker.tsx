// /components/LocationPicker.tsx
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { OUTSIDE_AREA_MESSAGE } from "@/lib/device-location";
import { persistPreferredLocation, readPreferredSuburb } from "@/lib/location-preference";
import { insideServiceArea } from "@/lib/service-area";

type LocationPickerProps = {
  className?: string;
  onSaved?: (suburb: string, message: string) => void;
};

export default function LocationPicker({ className, onSaved }: LocationPickerProps) {
  const [suburb, setSuburb] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const saved = readPreferredSuburb();
    if (saved) setSuburb(saved);
  }, []);

  const save = async () => {
    const query = suburb.trim();
    if (!query) return;

    setSaving(true);
    setMessage(null);

    try {
      const pointResponse = await fetch(`/api/maps/geocode?q=${encodeURIComponent(query)}`, {
        cache: "no-store",
      });

      const pointJson = await pointResponse.json().catch(() => ({}));
      // Keep the area as the customer typed it ("Klipfontein View"): map lookups sometimes name
      // a position by its ward, which nobody recognises. Only the city is taken from the lookup.
      const typedRaw = query.replace(/\s+/g, " ");
      // "tembisa" reads better as "Tembisa"; anything already capitalised is left as typed.
      const typed =
        typedRaw === typedRaw.toLowerCase()
          ? typedRaw.replace(/\b\p{L}/gu, (letter) => letter.toUpperCase())
          : typedRaw;
      let suburbName = typed;
      let cityName = "";

      if (pointResponse.ok && pointJson?.ok && pointJson?.point) {
        const reverseResponse = await fetch(
          `/api/maps/reverse-geocode?lat=${pointJson.point.lat}&lng=${pointJson.point.lng}`,
          { cache: "no-store" },
        );
        const reverseJson = await reverseResponse.json().catch(() => ({}));
        if (reverseResponse.ok && reverseJson?.ok) {
          const known = String(reverseJson.suburb || "").trim();
          if (known && known.toLowerCase() === typed.toLowerCase()) suburbName = known;
          const city = String(reverseJson.city || "").trim();
          if (city && city.toLowerCase() !== suburbName.toLowerCase()) cityName = city;
        }
        const label = [suburbName, cityName].filter(Boolean).join(", ");

        const saved = persistPreferredLocation({
          label,
          suburb: suburbName,
          city: cityName,
          lat: Number(pointJson.point.lat),
          lng: Number(pointJson.point.lng),
          source: "manual",
        });
        if (!saved) {
          setMessage("We could not save that area. Please try again.");
          return;
        }

        setSuburb(saved.label);
        const inArea = insideServiceArea({
          lat: Number(pointJson.point.lat),
          lng: Number(pointJson.point.lng),
        });
        const note = inArea ? `Showing options for ${saved.label}.` : OUTSIDE_AREA_MESSAGE;
        setMessage(note);
        onSaved?.(saved.label, note);
        router.refresh();
        return;
      }

      if (pointResponse.status === 404) {
        setMessage(
          `We could not find "${query}". Check the spelling, or try a nearby suburb or landmark.`,
        );
        return;
      }
      const saved = persistPreferredLocation({ label: query, suburb: query, source: "manual" });
      if (!saved) return;
      setSuburb(saved.label);
      const note = `Showing options for ${saved.label}.`;
      setMessage(note);
      onSaved?.(saved.label, note);
      router.refresh();
    } catch {
      setMessage("We could not verify that area right now. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={cn("w-full max-w-md", className)}>
      <div className="flex items-center gap-2">
        <Input
          aria-label="Your suburb or area"
          placeholder="Your suburb or area, e.g. Klipfontein View"
          value={suburb}
          onChange={(e) => setSuburb(e.target.value)}
          className="bg-white text-black"
          onKeyDown={(event) => {
            if (event.key === "Enter") void save();
          }}
        />
        <Button
          onClick={() => void save()}
          className="bg-lethela-primary hover:opacity-90"
          disabled={!suburb.trim() || saving}
        >
          {saving ? "Saving..." : "Save"}
        </Button>
      </div>
      {message ? (
        <p role="status" className="mt-2 text-sm text-slate-600">
          {message}
        </p>
      ) : null}
    </div>
  );
}
