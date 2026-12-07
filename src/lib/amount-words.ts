const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const SCALES = ["", "Thousand", "Million", "Billion"];

function belowThousand(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
    n %= 100;
  }
  if (n >= 20) {
    const ten = TENS[Math.floor(n / 10)];
    const one = ONES[n % 10];
    parts.push(one ? `${ten} ${one}` : ten);
  } else if (n > 0) {
    parts.push(ONES[n]);
  }
  return parts.join(" ");
}

function integerToWords(n: number): string {
  if (n === 0) return "Zero";
  const parts: string[] = [];
  let remaining = Math.floor(Math.abs(n));
  let scale = 0;
  while (remaining > 0 && scale < SCALES.length) {
    const chunk = remaining % 1000;
    if (chunk > 0) {
      const words = belowThousand(chunk);
      parts.unshift(SCALES[scale] ? `${words} ${SCALES[scale]}` : words);
    }
    remaining = Math.floor(remaining / 1000);
    scale += 1;
  }
  return parts.join(" ");
}

export function amountToWords(value: number, currencyName = "Euro", subunitName = "Cents"): string {
  const safe = Number.isFinite(value) && value >= 0 ? Math.round(value * 100) / 100 : 0;
  const whole = Math.floor(safe);
  const cents = Math.round((safe - whole) * 100);
  const major = `${integerToWords(whole)} ${currencyName}`;
  if (cents > 0) {
    return `${major} and ${integerToWords(cents)} ${subunitName} Only`;
  }
  return `${major} Only`;
}
