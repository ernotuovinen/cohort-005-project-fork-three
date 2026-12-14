// Implementation. Lives in a subfolder, so nothing outside the package may
// import it: the entry point at the package root is the only way in.
export function greetingFor(name: string): string {
  const trimmed = name.trim();
  return trimmed === "" ? "Hello, stranger." : `Hello, ${trimmed}.`;
}
