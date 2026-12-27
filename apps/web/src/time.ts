export function clock(ms: number) {
  const s = Math.ceil(ms/1000);
  return [Math.floor(s/3600), Math.floor(s/60)%60, s%60].map(v=>String(v).padStart(2,"0")).join(":");
}
