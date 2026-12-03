export const assessmentCompanies = ["MSC", "HIS", "MCC", "MPP"];

export function validateAssessmentIdentity(input) {
  const email = typeof input.email === "string" ? input.email.trim() : "";
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const company = input.company;
  if (email.length > 254 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/u.test(email)) return "email";
  if (!name || name.length > 120 || /[\x00-\x1f\x7f]/u.test(name)) return "name";
  if (!assessmentCompanies.includes(company)) return "company";
  return { email, name, company };
}
