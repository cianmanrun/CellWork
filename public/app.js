import { $, path, site, link, main, error, title } from "./ui.js";
import { identity } from "./identity.js";
import { experiment } from "./experiment.js";
import { archive, replay, verify, methods } from "./research.js";
import { library } from "./records.js";
const nav = [
  ["/", "Experiment"],
  ["/live", "Live"],
  ["/generations", "Generations"],
  ["/methods", "Methods"],
  ["/verify", "Verify"],
  ["/models", "Models"],
];
const active =
  path === "/shared"
    ? "/"
    : path === "/training"
      ? "/models"
      : path.startsWith("/generations") || path === "/replay"
        ? "/generations"
        : path;
$("header").innerHTML =
  `<div class="wrap"><a class="brand" href="${site("/")}"><img src="${site("/brand/CellWork.svg")}" width="30" height="30" alt="">CellWork</a></div>`;
$("nav").innerHTML = nav
  .map(
    ([p, n]) =>
      `<a href="${site(p)}" ${p === active ? 'aria-current="page"' : ""}>${n}</a>`,
  )
  .join("");
$(".wrap").append($("nav"));
identity();
main('<p class="loading" role="status">Loading experiment…</p>');
async function route() {
  const id = Number(path.split("/")[2]);
  if (path === "/" || path === "/shared") return experiment(path === "/shared");
  if (path === "/training") return (await import("./training.js")).training();
  if (path === "/live") return (await import("./live.js")).live();
  if (path === "/models") return library();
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
        "Community runs store public cut coordinates, sequence and timing. A keyed network identifier limits repeated cuts for five seconds. Hosting providers may keep request logs. On-chain runs also record public signer addresses. Signed Solana actions are public and permanent. No analytics, private keys or seed phrases are collected." +
        "</p>",
    );
  main(
    title("404", "No experiment at this address.") +
      link("/", "Return to the experiment"),
  );
}
route()
  .then(() => {
    if (path === "/generations" && location.hash === "#assay")
      $("#assay")?.scrollIntoView();
  })
  .catch(error);
if (path !== "/")
  document.title =
    "CellWork · " +
    (path === "/training"
      ? "Training"
      : nav.find(([p]) => p === active)?.[1] || "Research");
