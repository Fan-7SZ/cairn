import { pageError } from "../load.server.ts";

export function loader() {
  throw pageError({ kind: "pageNotFound" }, 404);
}

export default function NotFoundPage() {
  return null;
}
