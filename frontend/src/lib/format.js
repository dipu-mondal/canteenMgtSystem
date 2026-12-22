export function money(value) {
  const amount = Number(value ?? 0);
  return `৳ ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function today() {
  return new Date().toISOString().slice(0, 10);
}

export function monthOfNow() {
  return today().slice(0, 7);
}

export function shortDate(value) {
  if (!value) return '—';
  return String(value).slice(0, 10);
}

export function mealCost(row) {
  return row?.meal_cost ?? 0;
}
