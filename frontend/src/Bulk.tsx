import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { isAxiosError } from "axios";
import {
  message,
  Button,
  api,
  base,
  t,
  useAction,
  useData,
  label,
  Notice,
  type User,
} from "./common";
import type { Preset } from "./Stamp";
import type { Meta } from "../../shared/rules";
type Batch = { key: string; created: string; _count: { records: number } };
type Item = {
  filename: string;
  metadata: Meta;
  code?: string;
  state?: string;
  error?: string;
};
export function BatchList() {
  const q = useData<Batch[]>("/batches");
  return (
    <div className="panel">
      <h2>{t("Recent batches", "الدفعات الأخيرة")}</h2>
      <Notice busy={q.isLoading} error={q.error} />
      {!q.data?.length && "—"}
      {q.data?.map((b) => (
        <div className="row" key={b.key}>
          <Link to={"/admin/bulk/" + b.key}>{b.key}</Link>
          {b.created.slice(0, 10)} · {b._count.records}
        </div>
      ))}
    </div>
  );
}
export function Bulk({ user }: { user: User }) {
  const { id } = useParams(),
    nav = useNavigate(),
    a = useAction(),
    write = user.grants.includes("write"),
    [done, count] = useState(0);
  const presets = useData<Preset[]>("/presets"),
    path = "/batches/" + id,
    q = useData<{ confirmed: boolean; items: Item[]; preset: string }>(
      id ? path : "",
      id ? 4000 : undefined,
    );
  if (!id)
    return (
      <>
        {write && (
          <form
            className="panel"
            onSubmit={(e) => {
              e.preventDefault();
              const body = new FormData(e.currentTarget);
              const common = Object.fromEntries(
                ["title", "type", "issued"]
                  .filter((k) => body.get(k))
                  .map((k) => [k, body.get(k)]),
              );
              body.set("common", JSON.stringify(common));
              a.run(async () =>
                nav(
                  "/admin/bulk/" + (await api.post("/batches", body)).data.key,
                ),
              );
            }}
          >
            <a href={base + "/template"}>
              {t("Download CSV template", "تحميل نموذج CSV")}
            </a>
            <div className="gridFields">
              <label>
                CSV / XLSX
                <input name="file" type="file" accept=".csv,.xlsx" required />
              </label>
              <label>
                {t("Preset", "الإعداد")}
                <select name="preset" required>
                  <option value="">—</option>
                  {presets.data?.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.name} v{p.version}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <details>
              <summary>
                {t(
                  "Shared defaults for blank cells",
                  "القيم المشتركة للخلايا الفارغة",
                )}
              </summary>
              <div className="gridFields">
                {["title", "type", "issued"].map((k) => (
                  <label key={k}>
                    {label(k)}
                    <input name={k} type={k === "issued" ? "date" : "text"} />
                  </label>
                ))}
              </div>
            </details>
            {a.notice}
            <Button disabled={a.busy}>
              {t("Review matches", "مراجعة التطابق")}
            </Button>
          </form>
        )}
        <BatchList />
      </>
    );
  if (!q.data) return <Notice busy error={q.error} />;
  const { items, confirmed } = q.data,
    missing = items.filter((i) => !i.code),
    finished = items.filter((i) => i.state && i.state !== "Draft").length;
  function submit(action: string) {
    if (
      confirm(
        t(
          "Have you reviewed every document, filename, recipient and preset?",
          "هل راجعت جميع المستندات والأسماء والبيانات والمواضع؟",
        ),
      )
    )
      a.run(() => api.post(path + "/" + action, { confirmed: true }));
  }
  return (
    <div className="panel">
      <p>
        {t("Preset", "الإعداد")} ·{" "}
        {presets.data?.find((p) => p.key === q.data?.preset)?.name}{" "}
        {q.data.preset}
      </p>
      <p>
        {finished}/{items.length} {t("processed", "معالجة")} · {missing.length}{" "}
        {t("missing", "مفقود")} · {items.filter((i) => i.error).length}{" "}
        {t("failed", "فشل")}
      </p>
      {write && !confirmed && (
        <label>
          {t("Upload matching files", "رفع الملفات المطابقة")} ({done})
          <input
            disabled={a.busy}
            type="file"
            multiple
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              a.run(async () => {
                if (
                  new Set(files.map((f) => f.name)).size !== files.length ||
                  files.some((f) => !missing.some((i) => i.filename === f.name))
                )
                  throw Error(
                    t(
                      "Duplicate or unmatched filename",
                      "اسم مكرر أو غير مطابق",
                    ),
                  );
                count(0);
                for (const file of files) {
                  const body = new FormData();
                  body.append("file", file);
                  for (let attempt = 0; ; attempt++) {
                    try {
                      await api.post(path + "/upload", body);
                      break;
                    } catch (error) {
                      if (
                        !isAxiosError(error) ||
                        error.response?.status !== 429 ||
                        attempt > 1
                      )
                        throw Error(file.name + " · " + message(error));
                      await new Promise((resolve) =>
                        setTimeout(resolve, 61000),
                      );
                    }
                  }
                  count((n) => n + 1);
                }
              });
            }}
          />
        </label>
      )}
      <div className="scroll">
        <table>
          <tbody>
            {items.map((i) => (
              <tr key={i.filename}>
                <td>{i.filename}</td>
                <td>{i.metadata.name}</td>
                <td>{i.metadata.title}</td>
                <td>
                  {i.code ? (
                    <Link to={"/admin/records/" + i.code}>{i.code}</Link>
                  ) : (
                    "—"
                  )}
                </td>
                <td>{i.error || label(i.state || "")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {a.notice}
      <div className="row">
        {write && finished < items.length && (
          <Button
            disabled={a.busy || !!missing.length}
            onClick={() => submit("process")}
          >
            {confirmed
              ? t("Retry unfinished", "إعادة المحاولة")
              : t("Confirm & process", "تأكيد ومعالجة")}
          </Button>
        )}
        {user.grants.includes("approve") &&
          finished === items.length &&
          items.some((i) => i.state === "Pending") && (
            <Button disabled={a.busy} onClick={() => submit("activate")}>
              {t("Activate batch", "تفعيل الدفعة")}
            </Button>
          )}
        {user.grants.includes("files") &&
          items.every((i) => i.state === "Active") && (
            <>
              <a href={base + path + "/export"}>ZIP</a>
              <a href={base + path + "/export?format=csv"}>CSV</a>
            </>
          )}
      </div>
    </div>
  );
}
