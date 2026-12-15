"use client";

import { useState } from "react";
import { guessGroup, groupIcon, PART_GROUPS } from "@/lib/parts";

/** Назва запчастини і група: поки пишете назву, група підставляється сама. Її можна змінити. */
export function PartNameGroup() {
  const [name, setName] = useState("");
  const [manual, setManual] = useState<string | null>(null);
  const group = manual ?? guessGroup(name);
  return (
    <>
      <div className="sm:col-span-2">
        <label className="label">Що це</label>
        <input
          name="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Фільтр паливний MANN, Michelin 315/70 R22.5, фара ліва…"
          className="field"
          autoComplete="off"
        />
      </div>
      <div>
        <label className="label">Група {manual ? "" : <span className="font-normal text-zinc-400">· визначається сама</span>}</label>
        <select
          name="group"
          value={group}
          onChange={(e) => setManual(e.target.value)}
          className="field"
          data-part-group
        >
          {PART_GROUPS.map((g) => (
            <option key={g.id} value={g.id}>{groupIcon(g.id)} {g.id}</option>
          ))}
        </select>
      </div>
    </>
  );
}
