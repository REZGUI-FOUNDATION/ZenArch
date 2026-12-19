// What the page knows about the emergency stop and godmode (P6-123). The open stream is the only source that can say
// "not stopped": without it the state is not known, and the screen says so. A slow read while the stream is down can
// only add "stopped". Pure, no DOM.

export interface Control {
  /** Absent: not known. */
  halted?: boolean;
  /** Absent: not known, or a paired phone, which is never told. */
  godmode?: boolean;
  /** This page is on a paired phone: resuming is done on the PC (P6-018). */
  resumeOnPc?: true;
}

/** The state from an event or an answer; every field that is not sound is left out, so it counts as not known. */
export function parseControl(v: unknown): Control {
  const o = typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
  return {
    ...(typeof o["halted"] === "boolean" ? { halted: o["halted"] } : {}),
    ...(typeof o["godmode"] === "boolean" ? { godmode: o["godmode"] } : {}),
    ...(o["resumeOnPc"] === true ? { resumeOnPc: true as const } : {}),
  };
}

/** The same from the text of a stream event. */
export function parseControlText(text: string): Control {
  try {
    return parseControl(JSON.parse(text));
  } catch {
    return {};
  }
}

/**
 * What the top bar may say about the stop state (audit 18/12/2026, section 3). While the first connection of the page is
 * still opening (a busy server takes 5 to 8 s), nothing is known yet and nothing was lost: a neutral placeholder, never
 * "not known". "Not known" is for a page that had the stream and lost it, or a server that answered without the state.
 */
export function controlShown(c: Control | undefined, firstLoad: boolean, field: "halted" | "godmode"): "loading" | "unknown" | "known" {
  if (c?.[field] !== undefined) return "known";
  return firstLoad ? "loading" : "unknown";
}

/** Without the stream: "stopped" is kept, "not stopped" and the mode become not known. */
export function offStream(c: Control, before?: Control): Control {
  const phone = c.resumeOnPc === true || before?.resumeOnPc === true;
  return { ...(c.halted === true ? { halted: true } : {}), ...(phone ? { resumeOnPc: true as const } : {}) };
}
