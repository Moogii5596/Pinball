"use client";

import { useState } from "react";
import { loadSettings, saveSettings } from "@/lib/settings";

const OPTIONS = [0, 15, 30, 60];

export default function ReminderSetting() {
  const [minutes, setMinutes] = useState(() => loadSettings().reminderMin);
  return (
    <label className="reminder">
      Амрах сануулга
      <select
        value={minutes}
        onChange={(e) => {
          const v = Number(e.target.value);
          setMinutes(v);
          saveSettings({ ...loadSettings(), reminderMin: v });
        }}
      >
        {OPTIONS.map((m) => (
          <option key={m} value={m}>
            {m === 0 ? "унтраах" : `${m} минут тутам`}
          </option>
        ))}
      </select>
    </label>
  );
}
