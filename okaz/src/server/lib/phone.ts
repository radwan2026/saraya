/** Normalise Libyan mobile numbers to E.164 (+2189XXXXXXXX). Returns null if invalid. */
export function normalizeLibyanPhone(input: string): string | null {
  const digits = input.replace(/[\s\-()]/g, "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  let n = digits;
  if (n.startsWith("+")) n = n.slice(1);
  if (n.startsWith("00")) n = n.slice(2);
  if (n.startsWith("218")) n = n.slice(3);
  if (n.startsWith("0")) n = n.slice(1);
  if (!/^9[1-6]\d{7}$/.test(n)) return null;
  return "+218" + n;
}

export function maskPhone(e164: string): string {
  return e164.slice(0, 7) + "•••" + e164.slice(-3);
}

/** Display form: 091-234-5678 */
export function displayPhone(e164: string): string {
  const local = "0" + e164.replace("+218", "");
  return `${local.slice(0, 3)}-${local.slice(3, 6)}-${local.slice(6)}`;
}
