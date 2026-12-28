"use client";

import { useState } from "react";

function toSlug(value: string, max: number) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}

export function NameAndSlug({
  nameLabel,
  nameMax = 50,
  namePlaceholder,
  defaultName = "",
  slugLabel,
  slugPattern,
  slugMax = 30,
  slugPlaceholder,
}: {
  nameLabel: string;
  nameMax?: number;
  namePlaceholder?: string;
  defaultName?: string;
  slugLabel: string;
  slugPattern: string;
  slugMax?: number;
  slugPlaceholder?: string;
}) {
  const [slug, setSlug] = useState(() => toSlug(defaultName, slugMax));
  const [customSlug, setCustomSlug] = useState(false);

  return (
    <div className="grid2">
      <label>
        {nameLabel}
        <input
          name="name"
          type="text"
          defaultValue={defaultName}
          required
          maxLength={nameMax}
          placeholder={namePlaceholder}
          onChange={(e) => {
            if (!customSlug) {
              setSlug(toSlug(e.target.value, slugMax));
            }
          }}
        />
      </label>
      <label>
        {slugLabel}
        <input
          name="slug"
          type="text"
          value={slug}
          required
          pattern={slugPattern}
          maxLength={slugMax}
          placeholder={slugPlaceholder}
          onChange={(e) => {
            setSlug(e.target.value);
            setCustomSlug(e.target.value !== "");
          }}
        />
      </label>
    </div>
  );
}
