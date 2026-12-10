/* lifeTable.js — Last Meal
   Remaining life expectancy from the U.S. Social Security Administration
   2023 period life table (used in the 2026 Trustees Report):
   https://www.ssa.gov/oact/STATS/table4c6.html
   Index = exact age (0–119). Values = average remaining years of life.

   The game's time compression: 1 remaining YEAR of life = 1 DAY of freedom
   before the player must report to prison. A 23-year-old woman (58.8 years left)
   gets 59 days; a 23-year-old man (53.9) gets 54 days.
*/
(function () {
  'use strict';

  const MALE = [75.79,75.25,74.28,73.31,72.33,71.34,70.35,69.36,68.37,67.38,66.39,65.39,64.40,63.41,62.43,61.45,60.48,59.51,58.56,57.62,56.69,55.76,54.83,53.90,52.98,52.06,51.14,50.23,49.32,48.41,47.50,46.60,45.70,44.81,43.91,43.02,42.13,41.24,40.36,39.47,38.59,37.71,36.83,35.95,35.08,34.21,33.34,32.48,31.62,30.76,29.90,29.05,28.21,27.38,26.55,25.73,24.92,24.12,23.34,22.56,21.79,21.04,20.29,19.56,18.83,18.12,17.41,16.71,16.02,15.34,14.66,14.00,13.34,12.69,12.05,11.42,10.80,10.19,9.61,9.04,8.50,7.97,7.46,6.97,6.50,6.04,5.61,5.20,4.81,4.45,4.11,3.80,3.50,3.23,2.99,2.77,2.58,2.41,2.27,2.15,2.04,1.93,1.83,1.72,1.63,1.54,1.45,1.36,1.28,1.20,1.13,1.05,0.98,0.92,0.85,0.79,0.74,0.68,0.63,0.58];
  const FEMALE = [81.06,80.48,79.51,78.53,77.54,76.55,75.56,74.57,73.58,72.59,71.59,70.60,69.61,68.62,67.63,66.64,65.66,64.67,63.69,62.72,61.74,60.77,59.80,58.83,57.86,56.90,55.93,54.97,54.00,53.04,52.08,51.13,50.18,49.23,48.28,47.34,46.39,45.45,44.51,43.58,42.64,41.71,40.78,39.86,38.93,38.01,37.10,36.18,35.27,34.36,33.45,32.55,31.66,30.77,29.89,29.01,28.14,27.28,26.42,25.57,24.73,23.90,23.08,22.27,21.46,20.66,19.87,19.08,18.30,17.53,16.76,16.01,15.26,14.53,13.81,13.10,12.41,11.73,11.08,10.44,9.82,9.22,8.64,8.08,7.54,7.02,6.53,6.05,5.61,5.19,4.80,4.44,4.10,3.79,3.50,3.23,2.99,2.77,2.57,2.39,2.23,2.08,1.94,1.82,1.70,1.59,1.48,1.38,1.29,1.20,1.13,1.05,0.98,0.92,0.85,0.79,0.74,0.68,0.63,0.58];

  // Parse "YYYY-MM-DD" as a LOCAL date (new Date("2003-05-01") would be UTC).
  function parseDate(str) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || '').trim());
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return isNaN(d) ? null : d;
  }

  const DAY_MS = 86400000;
  function daysBetween(a, b) { return Math.floor((b - a) / DAY_MS); }

  function ageFromBirthday(birthday, today = new Date()) {
    const b = birthday instanceof Date ? birthday : parseDate(birthday);
    if (!b) return null;
    return daysBetween(b, today) / 365.2425;
  }

  // Linear interpolation between whole ages. sex: 'female' | 'male' | anything else = unisex.
  function remainingYears(age, sex) {
    const a = Math.max(0, Math.min(119, age));
    const i = Math.floor(a), f = a - i, j = Math.min(119, i + 1);
    const lerp = (t) => t[i] + (t[j] - t[i]) * f;
    if (sex === 'female') return lerp(FEMALE);
    if (sex === 'male') return lerp(MALE);
    // Unisex weighting SSA uses (≈105 boys born per 100 girls). Approximate above age 0.
    return (1.05 * lerp(MALE) + lerp(FEMALE)) / 2.05;
  }

  // Everything the intro screens need, from one birthday.
  function sentence(birthday, sex, today = new Date()) {
    const b = birthday instanceof Date ? birthday : parseDate(birthday);
    if (!b) return null;
    const age = ageFromBirthday(b, today);
    const yearsLeft = remainingYears(age, sex);
    const days = Math.max(1, Math.round(yearsLeft));          // 1 year of life = 1 day of freedom
    const report = new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);
    const lived = daysBetween(b, today);
    return {
      age,                                   // e.g. 23.6
      yearsLeft,                             // e.g. 56.3
      expectedDeathAge: age + yearsLeft,
      days,                                  // days of freedom in the game
      reportDate: report,
      sunrisesSeen: lived,                   // one per day lived
      seasonsSeen: Math.floor(lived / 91.31),
      weeksLeft: Math.round(yearsLeft * 52.18),
      summersLeft: Math.floor(yearsLeft),
      fractionLived: age / (age + yearsLeft) // for the "life in boxes" grid
    };
  }

  window.LifeTable = { MALE, FEMALE, parseDate, ageFromBirthday, remainingYears, sentence, source: 'SSA 2023 period life table (2026 Trustees Report)' };
})();
