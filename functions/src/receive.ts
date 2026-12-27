export type Session = {
  active: boolean;
  consent: boolean;
  start: number;
  end: number;
};

type Fix = {
  measuredAt: number;
  receivedAt: number;
  latitude: number;
  longitude: number;
  accuracy?: number;
  battery?: number;
};

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && value >= min && value <= max;
}

// 時刻は OwnTracks の tst に合わせて Unix 秒で比較する。
export function receive(body: unknown, session: Session, now: number, latest?: number) {
  const { active, consent, start, end } = session;
  if (!active || !consent || now < start || now >= end) {
    return { result: "closed" } as const;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { result: "invalid" } as const;
  }
  const { _type, tst, lat, lon, acc, batt } = body as Record<string, unknown>;
  if (typeof _type !== "string" || !_type) return { result: "invalid" } as const;
  if (_type !== "location") return { result: "ignored" } as const;
  if (!inRange(lat, -90, 90) || !inRange(lon, -180, 180) ||
      typeof tst !== "number" || !Number.isSafeInteger(tst) ||
      (acc !== undefined && !inRange(acc, 0, Number.MAX_VALUE)) ||
      (batt !== undefined && !inRange(batt, 0, 100))) {
    return { result: "invalid" } as const;
  }
  if (tst < start || tst > now) return { result: "outside" } as const;
  if (latest !== undefined && tst <= latest) {
    return { result: tst === latest ? "duplicate" : "older" } as const;
  }
  const fix: Fix = {
    measuredAt: tst, receivedAt: now, latitude: lat, longitude: lon,
    accuracy: acc, battery: batt,
  };
  return { result: "accepted", fix } as const;
}
