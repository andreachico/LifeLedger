export function passwordProblem(password: string): string | null {
  if (password.length < 8) {
    return "Password must be at least 8 characters long";
  }
  if (new TextEncoder().encode(password).length > 72) {
    return "Password must be at most 72 bytes long";
  }
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /[0-9]/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  if (!hasUpper || !hasLower || !hasDigit || !hasSymbol) {
    return "Password must include an uppercase letter, a lowercase letter, a number, and a symbol";
  }
  return null;
}
