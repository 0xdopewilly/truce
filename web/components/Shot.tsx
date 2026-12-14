"use client";
import { useEffect } from "react";
import { goShot } from "@/lib/stage/store";
import type { ShotName } from "@/lib/stage/shots";
/** Sets the stadium's camera for a page that doesn't scroll-drive it. */
export default function Shot({ name }: { name: ShotName }) {
  useEffect(() => { goShot(name); }, [name]);
  return null;
}
