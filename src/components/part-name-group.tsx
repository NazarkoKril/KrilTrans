"use client";

import { useState } from "react";
import { GroupIcon } from "@/components/group-icon";
import { guessGroup, PART_GROUPS } from "@/lib/parts";

/** Що це, який, фірма — і група, яка підставляється сама, поки пишете. Її можна змінити. */
export function PartNameGroup() {
  const [text, setText] = useState({ name: "", spec: "", brand: "" });
  const [manual, setManual] = useState<string | null>(null);
  const group = manual ?? guessGroup(`${text.name} ${text.spec} ${text.brand}`);
  const set = (k: keyof typeof text) => (e: React.ChangeEvent<HTMLInputElement>) => setText({ ...text, [k]: e.target.value });
  return (
    <>
      <div>
        <label className="label">Що це</label>
        <input name="name" required value={text.name} onChange={set("name")} placeholder="Фільтр, фара, шина…" className="field" autoComplete="off" data-guess />
      </div>
      <div>
        <label className="label">Який</label>
        <input name="spec" value={text.spec} onChange={set("spec")} placeholder="паливний, ліва, 315/70 R22.5" className="field" autoComplete="off" data-guess />
      </div>
      <div>
        <label className="label">Фірма</label>
        <input name="brand" value={text.brand} onChange={set("brand")} placeholder="MANN, Hella, Michelin" className="field" autoComplete="off" data-guess />
      </div>
      <div>
        <label className="label">Група <span className="font-normal text-zinc-400">· сама</span></label>
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2" data-group-icon>
            {PART_GROUPS.map((g) => (
              <span key={g.id} data-g={g.id} className={g.id === group ? "block" : "hidden"}>
                <GroupIcon group={g.id} size="sm" />
              </span>
            ))}
          </span>
          <select name="group" value={group} onChange={(e) => setManual(e.target.value)} className="field pl-10" data-part-group>
            {PART_GROUPS.map((g) => (
              <option key={g.id} value={g.id}>{g.id}</option>
            ))}
          </select>
        </div>
      </div>
    </>
  );
}
