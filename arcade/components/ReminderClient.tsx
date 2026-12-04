"use client";

import dynamic from "next/dynamic";

export const ReminderClient = dynamic(() => import("./ReminderSetting"), { ssr: false });
