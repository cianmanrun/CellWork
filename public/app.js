import {
  $,
  all,
  t,
  zh,
  path,
  site,
  link,
  btn,
  main,
  error,
  title,
  on,
} from "./ui.js";
import { identity } from "./identity.js";
import { experiment } from "./experiment.js";
import { archive, replay, verify, methods } from "./research.js";
document.documentElement.lang = zh ? "zh-CN" : "en";
const nav = [
  ["/", t("Experiment", "实验")],
  ["/generations", t("Generations", "世代")],
  ["/methods", t("Methods", "方法")],
  ["/verify", t("Verify", "核验")],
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
  '" alt="">CellWork</a><nav>' +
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
  '</nav><div class="langs"><a href="#" class="' +
  (!zh ? "current" : "") +
  '">EN</a><span>/</span><a href="#" class="' +
  (zh ? "current" : "") +
  '">中文</a></div>' +
  btn("menu", "☰");
$("header").insertAdjacentHTML(
  "beforeend",
  '<a class="repo" aria-label="GitHub" href="https://github.com/cianmanrun/CellWork" target="_blank" rel="noopener noreferrer"><img src="' +
    site("/brand/github.svg") +
    '" width="19" height="19" alt="GitHub"></a>',
);
$("#menu").ariaLabel = t("Navigation", "导航");
on("menu", () => {
  $("#menu").ariaExpanded = String($("header").classList.toggle("open"));
});
all(".langs a").forEach(
  (a, i) =>
    (a.onclick = (e) => {
      e.preventDefault();
      localStorage.setItem("language", i ? "zh" : "en");
      location.reload();
    }),
);
identity();
main('<p role="status">' + t("Loading experiment…", "正在加载实验…") + "</p>");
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
      title(t("Privacy", "隐私")) +
        "<p>" +
        t(
          "Local trials run in your browser. Language preference and pending transaction references stay on this device. Sharing a local replay discloses its coordinates and steps in the URL fragment.",
          "本地计算在浏览器中进行。语言偏好与待确认的交易标识保存在设备上。分享本地回放会在链接片段中公开坐标和步数。",
        ) +
        "</p><p>" +
        t(
          "The server receives network requests and stores shared events, including public signer addresses. Signed Solana actions are public and permanent. No analytics, private keys or seed phrases are collected.",
          "服务端接收网络请求，保存公共事件和公开签名地址。Solana 上的签名操作永久公开。本站不收集分析数据、私钥或助记词。",
        ) +
        "</p>",
    );
  main(
    title("404", t("No experiment at this address.", "此地址没有实验。")) +
      link("/", t("Return to the experiment", "返回实验")),
  );
}
route().catch(error);
if (path !== "/")
  document.title =
    "CellWork · " +
    (nav.find(([p]) => p === active)?.[1] || t("Research", "研究"));
