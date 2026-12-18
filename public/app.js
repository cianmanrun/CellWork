import { $, path, site, link, main, error, title } from "./ui.js";
import { identity } from "./identity.js";
import { experiment } from "./experiment.js";
import { archive, replay, verify, methods } from "./research.js";
import { library } from "./records.js";
const nav = [
  ["/", "Experiment"],
  ["/live", "Replays"],
  ["/generations", "Generations"],
  ["/methods", "How it works"],
  ["/verify", "Verify"],
  ["/models", "Models"],
  ["/token", "Token"],
];
const active =
  path === "/shared"
    ? "/"
    : path === "/training"
      ? "/models"
      : path === "/replay" || path.endsWith("/replay")
        ? "/live"
        : path.startsWith("/generations/")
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
  if (path === "/token") return (await import("./token.js")).token();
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
        "Watching the colony needs no wallet. Connecting shares your public address with this site. When you request a fee quote, the service receives your address and the selected region. Pending transaction references stay on this device." +
        "</p><p>" +
        "CellWork pays the network fee for sponsored cuts. If sponsorship is unavailable, the site stops without asking you to pay. A finalized erase records the region, order and signer on Solana. Public transactions are permanent. The service uses a keyed network identifier to limit repeat requests, and hosting providers may keep access logs. Bitcoin verification contacts mempool.space and Blockstream directly. CellWork never asks for your private key or recovery phrase." +
        "</p>",
    );
  main(
    title("404", "No experiment at this address.") +
      link("/", "Return to the experiment"),
  );
}
route()
  .then(() => {
    if (
      path === "/generations" &&
      ["#assay", "#compare-models"].includes(location.hash)
    )
      $(location.hash)?.scrollIntoView();
  })
  .catch(error);
if (path !== "/")
  document.title =
    "CellWork · " +
    (path === "/training"
      ? "Training"
      : path === "/privacy"
        ? "Privacy"
        : nav.find(([p]) => p === active)?.[1] || "Research");
