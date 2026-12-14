// Entry point of the example package: the only file outsiders may import.
// Copy this package to start a new one, or delete it.
import { greetingFor } from "./lib/impl";

/** A greeting for someone, with the wording decided inside the package. */
export function greet(name: string): string {
  return greetingFor(name);
}
