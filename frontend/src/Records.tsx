import { lazy, Suspense, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { fields, metadata } from "../../shared/rules";
import {
  api,
  base,
  Button,
  label,
  Facts,
  Notice,
  t,
  useAction,
  useData,
  type User,
} from "./common";
import type { RecordData, Preset } from "./Stamp";
const Stamp = lazy(() => import("./Stamp"));
export const keys = Object.keys(fields);
export function Registration({ user, c }: { user: User; c?: RecordData }) {
  const nav = useNavigate(),
    action = useAction(),
    [file, set] = useState<File>(),
    [progress, report] = useState(0);
  const { register, handleSubmit, watch } = useForm<Record<string, string>>({
    defaultValues: c
      ? Object.fromEntries(keys.map((k) => [k, String(c[k] || "")]))
      : {
          institution: "The Hashemite University",
          faculty: "Faculty of Dentistry",
          type: user.kinds[0],
        },
  });
  const type = watch("type");
  return (
    <form
      className="panel"
      onSubmit={handleSubmit((values) =>
        action.run(async () => {
          const m = metadata.safeParse(
            Object.fromEntries(
              keys.filter((k) => values[k]).map((k) => [k, values[k]]),
            ),
          );
          if (!m.success)
            throw Error(
              m.error.issues
                .map((i) => label(String(i.path[0])) + " " + i.message)
                .join(" · "),
            );
          if (c)
            return api.patch("/certificates/" + c.code, {
              metadata: m.data,
              revision: c.revision,
            });
          if (!file) throw Error(t("Choose a document", "اختر مستنداً"));
          const body = new FormData();
          body.append("file", file);
          body.append("metadata", JSON.stringify(m.data));
          const result = await api.post("/certificates", body, {
            onUploadProgress: (e) =>
              report(Math.round((e.progress || 0) * 100)),
          });
          nav("/admin/records/" + result.data.code);
        }),
      )}
    >
      {!c && (
        <div
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            set(e.dataTransfer.files[0]);
          }}
        >
          <label>
            {t(
              "Drop a finished certificate here or choose a file",
              "اسحب الشهادة المكتملة هنا أو اختر ملفاً",
            )}{" "}
            · PDF / PNG / JPEG
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg"
              onChange={(e) => set(e.target.files?.[0])}
            />
          </label>
          {file && (
            <small>
              {file.name} · {(file.size / 1048576).toFixed(2)} MB
            </small>
          )}
          {action.busy && <progress max={100} value={progress} />}
        </div>
      )}
      <div className="gridFields">
        {keys.map((k) => {
          const required =
            [
              "name",
              "title",
              "type",
              "issued",
              "institution",
              "faculty",
            ].includes(k) ||
            (k === "qualification" &&
              ["Graduation", "Academic Qualification"].includes(type)) ||
            (k === "graduation" && type === "Graduation") ||
            (k === "program" &&
              [
                "Training",
                "Workshop",
                "Attendance",
                "Course Completion",
              ].includes(type)) ||
            (k === "hours" && type === "Training");
          return (
            <label key={k}>
              {label(k)}
              {required ? " *" : ""}
              {["notes", "student", "reference"].includes(k) &&
                t(" · Private", " · خاص")}
              {k === "type" ? (
                <select {...register(k)}>
                  {user.kinds.map((v) => (
                    <option key={v} value={v}>
                      {label(v)}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  required={required}
                  type={["issued", "expires"].includes(k) ? "date" : "text"}
                  {...register(k)}
                />
              )}
            </label>
          );
        })}
      </div>
      {action.notice}
      <Button disabled={action.busy}>
        {c
          ? t("Save changes", "حفظ التغييرات")
          : t("Register & position stamps", "تسجيل وتحديد المواضع")}
      </Button>
    </form>
  );
}
export function Records({
  user,
  state = "",
  recent = false,
}: {
  user: User;
  state?: string;
  recent?: boolean;
}) {
  const [page, set] = useState(1),
    [filters, filter] = useState("");
  const path =
    "/certificates?page=" + page + (state ? "&state=" + state : "") + filters;
  const q = useData<{ items: RecordData[]; count: number }>(path);
  return (
    <>
      {!recent && (
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            set(1);
            filter(
              "&" +
                new URLSearchParams(
                  Array.from(new FormData(e.currentTarget)).filter(
                    ([, v]) => v,
                  ) as string[][],
                ).toString(),
            );
          }}
        >
          <div className="gridFields">
            {[
              "q",
              "type",
              "qualification",
              "graduation",
              "issued",
              "batch",
              ...(state ? [] : ["state"]),
            ].map((k) => (
              <label key={k}>
                {label(k)}
                {["type", "state"].includes(k) ? (
                  <select name={k}>
                    <option value="">—</option>
                    {(k === "type"
                      ? user.kinds
                      : [
                          "Draft",
                          "Pending",
                          "Active",
                          "Expired",
                          "Revoked",
                          "Replaced",
                        ]
                    ).map((v) => (
                      <option key={v} value={v}>
                        {label(v)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input type={k === "issued" ? "date" : "text"} name={k} />
                )}
              </label>
            ))}
          </div>
          <div className="row">
            <Button>{t("Search", "بحث")}</Button>
            {user.grants.includes("reports") &&
              ["csv", "xlsx"].map((v) => (
                <a key={v} href={base + path + "&format=" + v}>
                  {t("Export page", "تصدير الصفحة")} {v.toUpperCase()}
                </a>
              ))}
          </div>
        </form>
      )}
      <Notice busy={q.isLoading} error={q.error} />
      {q.data && (
        <>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {["code", "name", "title", "issued", "status"].map((k) => (
                    <th key={k}>{label(k)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {q.data.items.slice(0, recent ? 5 : 20).map((c) => (
                  <tr key={c.code}>
                    <td>
                      <Link dir="ltr" to={"/admin/records/" + c.code}>
                        {c.code}
                      </Link>
                    </td>
                    <td>{String(c.name)}</td>
                    <td>{String(c.title)}</td>
                    <td>{String(c.issued)}</td>
                    <td>{label(c.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!q.data.count && (
            <p className="panel">{t("No records found", "لا توجد سجلات")}</p>
          )}
          {!recent && (
            <div className="row">
              <Button disabled={page === 1} onClick={() => set(page - 1)}>
                ‹
              </Button>
              {page} / {Math.max(1, Math.ceil(q.data.count / 20))}
              <Button
                disabled={page * 20 >= q.data.count}
                onClick={() => set(page + 1)}
              >
                ›
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
}
export function Detail({ user }: { user: User }) {
  const { code } = useParams(),
    path = "/certificates/" + code,
    q = useData<RecordData>(path),
    c = q.data,
    a = useAction();
  const files = user.grants.includes("files"),
    approve = user.grants.includes("approve"),
    edit = user.grants.includes("write") && c?.status === "Draft" && !c.batch;
  if (!c) return <Notice error={q.error} busy />;
  const asset = base + path + "/file/",
    final = c.status !== "Draft" && (c.status !== "Pending" || approve);
  function operate(op: string) {
    const detail =
      op === "activate"
        ? undefined
        : prompt(
            op === "replace"
              ? t("New active certificate ID", "رقم الشهادة البديلة النشطة")
              : t("Private reason for revocation", "سبب الإلغاء الخاص"),
          );
    if (
      detail === null ||
      !confirm(
        t(
          "Confirm this action after reviewing the certificate and metadata?",
          "تأكيد الإجراء بعد مراجعة الشهادة والبيانات؟",
        ),
      )
    )
      return;
    a.run(() =>
      api.post(path + "/" + op, {
        revision: c!.revision,
        confirmed: true,
        detail,
      }),
    );
  }
  return (
    <>
      <div className="panel">
        <h2 dir="ltr" className="break-all">
          {c.code}
        </h2>
        {files && (
          <img src={asset + "png"} className="float-end w-28" alt="QR" />
        )}
        <Facts
          data={Object.fromEntries(
            ["status", ...keys, "preset", "batch", "successor"].map((k) => [
              k,
              c[k],
            ]),
          )}
        />
        <div className="row">
          <Button
            variant="outline"
            onClick={() => navigator.clipboard.writeText(c.code)}
          >
            {t("Copy ID", "نسخ الرقم")}
          </Button>
          <Button
            variant="outline"
            onClick={() => navigator.clipboard.writeText(c.url)}
          >
            {t("Copy link", "نسخ الرابط")}
          </Button>
          {files &&
            [
              "original",
              "png",
              "svg",
              ...(final
                ? ["final", ...(c.dimensions.format === "pdf" ? [] : ["pdf"])]
                : []),
            ].map((k) => (
              <a
                key={k}
                download={
                  c.code +
                  "-" +
                  k +
                  "." +
                  (k === "original"
                    ? c.dimensions.format
                    : k === "final"
                      ? c.dimensions.format === "pdf"
                        ? "pdf"
                        : "png"
                      : k)
                }
                href={asset + k}
              >
                {k === "png" || k === "svg"
                  ? "QR " + k.toUpperCase()
                  : k === "original"
                    ? t("Original", "الأصل")
                    : k === "final"
                      ? t("Stamped", "المختومة")
                      : "PDF"}
              </a>
            ))}
        </div>
        {edit && (
          <details>
            <summary>{t("Edit metadata", "تحرير البيانات")}</summary>
            <Registration c={c} user={user} />
          </details>
        )}
      </div>
      <Suspense fallback={<Notice busy />}>
        {files && <Stamp key={c.revision} c={c} edit={edit} />}
        {files && final && <Stamp c={c} edit={false} final />}
      </Suspense>
      {approve && (
        <div className="row">
          {c.status === "Pending" && (
            <Button disabled={a.busy} onClick={() => operate("activate")}>
              {t("Activate", "تفعيل")}
            </Button>
          )}
          {["Active", "Expired"].includes(c.status) && (
            <>
              <Button onClick={() => operate("revoke")}>
                {t("Revoke", "إلغاء")}
              </Button>
              <Button variant="outline" onClick={() => operate("replace")}>
                {t("Replace", "استبدال")}
              </Button>
            </>
          )}
        </div>
      )}
      {a.notice}
      <details className="panel">
        <summary>
          {t("History & stamp settings", "السجل وإعدادات الختم")}
        </summary>
        <pre className="scroll">{JSON.stringify(c.placement, null, 2)}</pre>
        {c.events.map((e, i) => (
          <p key={i}>
            {new Date(e.created).toLocaleString(undefined, {
              timeZone: user.settings.zone,
            })}{" "}
            · {e.action}
          </p>
        ))}
      </details>
    </>
  );
}
export function Presets() {
  const q = useData<Preset[]>("/presets"),
    a = useAction(),
    [ref, set] = useState<RecordData>();
  function open(
    reference: string,
    dimensions: RecordData["dimensions"],
    placement?: RecordData["placement"],
  ) {
    set({
      reference,
      dimensions,
      placement,
      status: "Reference",
      revision: 0,
      code: "HU-DENT-2026-0000000000000000",
      url: "",
      events: [],
    });
  }
  return (
    <>
      <p>
        {t(
          "Open a draft to save a placement. Use the same name to version it, or a different name to duplicate it.",
          "افتح مسودة لحفظ المواضع. استخدم الاسم نفسه لإصدار جديد أو اسماً آخر للنسخ.",
        )}
      </p>
      <Notice busy={q.isLoading} error={q.error} />
      {a.notice}
      <div className="panel">
        <label>
          {t(
            "Optional layout reference only · sample ID and QR",
            "مرجع اختياري للتخطيط فقط · رقم ورمز تجريبيان",
          )}
          <input
            type="file"
            accept=".pdf,.jpeg,.jpg,.png"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              a.run(async () => {
                const data = new FormData();
                data.append("file", file);
                const result = await api.post("/references", data);
                open(result.data.key, result.data.dimensions);
              });
            }}
          />
        </label>
      </div>
      {ref && (
        <Suspense fallback={<Notice busy />}>
          <Stamp
            c={ref}
            edit
            key={ref.reference + JSON.stringify(ref.placement)}
          />
        </Suspense>
      )}
      {q.data?.map((p) => (
        <div className="row panel" key={p.key}>
          <b>
            {p.name} v{p.version}
          </b>{" "}
          {p.dimensions.w} × {p.dimensions.h}
          {p.reference && (
            <Button
              onClick={() => open(p.reference!, p.dimensions, p.placement)}
            >
              {t("Open", "فتح")}
            </Button>
          )}
          <Button
            variant="outline"
            onClick={() =>
              confirm(t("Archive preset?", "أرشفة الإعداد؟")) &&
              a.run(() => api.post("/presets/" + p.key + "/archive"))
            }
          >
            {t("Archive", "أرشفة")}
          </Button>
        </div>
      ))}
    </>
  );
}
