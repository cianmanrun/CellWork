import { $, path, site, link, btn, main, error, title, on } from "./ui.js";
import { identity } from "./identity.js";
import { experiment } from "./experiment.js";
import { archive, replay, verify, methods } from "./research.js";
const nav = [
  ["/", "Experiment"],
  ["/generations", "Generations"],
  ["/methods", "Methods"],
  ["/verify", "Verify"],
];
const active =
  path === "/shared"
    ? "/"
    : path.startsWith("/generations") || path === "/replay"
      ? "/generations"
      : path;
$("header").innerHTML =
  '<a class="brand" href="' +
  site("/") +
  '"><img src="' +
  site("/brand/CellWork.svg") +
  '" alt="">CellWork</a><nav aria-label="Primary">' +
  nav
    .map(
      ([p, n]) =>
        '<a href="' +
        site(p) +
        '" ' +
        (p === active ? 'aria-current="page" class="current"' : "") +
        ">" +
        n +
        "</a>",
    )
    .join("") +
  "</nav>" +
  btn("menu", "☰");
$("header").insertAdjacentHTML(
  "beforeend",
  '<a class="repo" aria-label="GitHub" href="https://github.com/cianmanrun/CellWork" target="_blank" rel="noopener noreferrer"><img src="' +
    site("/brand/github.svg") +
    '" width="16" height="16" alt="">GitHub</a>',
);
$("#menu").ariaLabel = "Navigation";
on("menu", () => {
  $("#menu").ariaExpanded = String($("header").classList.toggle("open"));
});
identity();
main('<p role="status">' + "Loading experiment…" + "</p>");
async function route() {
  const id = Number(path.split("/")[2]);
  if (path === "/" || path === "/shared") return experiment(path === "/shared");
  if (path === "/methods") return methods();
  if (path === "/verify") return verify();
  if (path === "/generations") return archive();
  if (path === "/replay" || (id && path.endsWith("/replay"))) return replay(id);
  if (id && path === "/generations/" + id) return experiment(true, id);
  if (path === "/privacy")
    return main(
      title("Privacy") +
        "<p>" +
        "Local trials run in your browser. Pending transaction references stay on this device. Sharing a local replay discloses its coordinates and steps in the URL fragment." +
        "</p><p>" +
        "The server receives network requests and stores shared events, including public signer addresses. Signed Solana actions are public and permanent. No analytics, private keys or seed phrases are collected." +
        "</p>",
    );
  main(
    title("404", "No experiment at this address.") +
      link("/", "Return to the experiment"),
  );
}
route().catch(error);
if (path !== "/")
  document.title =
    "CellWork · " + (nav.find(([p]) => p === active)?.[1] || "Research");
