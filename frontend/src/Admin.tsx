import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Plus,
  Files,
  Stamp,
  FileStack,
  PanelsTopLeft,
  ListChecks,
  ChartColumn,
  ScrollText,
  Users,
  Settings,
  LogOut,
} from "lucide-react";
import {
  Button,
  t,
  api,
  useData,
  useAction,
  Notice,
  label,
  type User,
} from "./common";
import { Registration, Records, Detail, Presets } from "./Records";
import { Bulk, BatchList } from "./Bulk";
import axios from "axios";
function Login() {
  const a = useAction();
  const policy = useData<{ localAdmin: boolean }>("/auth/options");
  const [name, setName] = useState<string>();
  if (!policy.data)
    return <Notice busy={policy.isLoading} error={policy.error} />;
  const login = name ?? (policy.data.localAdmin ? "admin" : "");
  const local =
    policy.data.localAdmin &&
    (!login.trim() || login.trim().toLowerCase() === "admin");
  return (
    <main className="staff-background">
      <form
        className="login panel"
        onSubmit={(e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.currentTarget));
          a.run(() => api.post("/auth/login", data));
        }}
      >
        <h2>{t("Staff login", "دخول الموظفين")}</h2>
        {(local ? ["login", "password"] : ["login", "password", "token"]).map(
          (k) => (
            <label key={k}>
              {label(k)}
              <input
                required
                name={k}
                {...(k === "login"
                  ? {
                      value: login,
                      onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                        setName(e.target.value),
                    }
                  : {})}
                autoComplete={
                  k === "token"
                    ? "one-time-code"
                    : k === "login"
                      ? "username"
                      : "current-password"
                }
                type={k === "password" ? "password" : "text"}
              />
            </label>
          ),
        )}
        {a.notice}
        <Button disabled={a.busy}>{t("Sign in", "دخول")}</Button>
      </form>
    </main>
  );
}
function Audit({ user }: { user: User }) {
  const [page, set] = useState(1),
    q = useData<
      {
        action: string;
        created: string;
        target: string;
        detail: string;
        user?: { login: string };
      }[]
    >("/audit?page=" + page);
  return (
    <div className="panel">
      <h2>{t("Activity", "النشاط")}</h2>
      <Notice busy={q.isLoading} error={q.error} />
      <div className="scroll">
        <table>
          <tbody>
            {q.data?.map((v, i) => (
              <tr key={i}>
                <td>
                  {new Date(v.created).toLocaleString(undefined, {
                    timeZone: user.settings.zone,
                  })}
                </td>
                <td>{v.user?.login}</td>
                <td>{v.action}</td>
                <td>
                  {v.target} {v.detail}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row">
        <Button disabled={page === 1} onClick={() => set(page - 1)}>
          ‹
        </Button>
        {page}
        <Button disabled={q.data?.length !== 30} onClick={() => set(page + 1)}>
          ›
        </Button>
      </div>
    </div>
  );
}
function Dashboard({
  user,
  reports = false,
}: {
  user: User;
  reports?: boolean;
}) {
  const q = useData<{
    counts: Record<string, number>;
    statistics: { day: string; status: string; count: number }[];
  }>("/reports");
  return (
    <>
      <Notice busy={q.isLoading} error={q.error} />
      <div className="stats">
        {Object.entries(q.data?.counts || {}).map(([k, v]) => (
          <div key={k}>
            {label(k)}
            <b>{v}</b>
          </div>
        ))}
      </div>
      <h2>
        {reports
          ? t("Export records", "تصدير السجلات")
          : t("Recent registrations", "التسجيلات الأخيرة")}
      </h2>
      <Records user={user} recent={!reports} />
      {user.grants.includes("reports") && (
        <div className="panel mt-6">
          <h2>{t("Verification activity", "نشاط التحقق")}</h2>
          {q.data?.statistics.map((v) => (
            <p key={v.day + v.status}>
              {v.day} · {label(v.status)} · {v.count}
            </p>
          ))}
        </div>
      )}
      {!reports && (
        <>
          <BatchList />
          {user.grants.includes("audit") && <Audit user={user} />}
        </>
      )}
    </>
  );
}
function Accounts({ user }: { user: User }) {
  const q = useData<{
      users: { login: string; enabled: boolean; role: string }[];
      roles: { name: string; grants: string[] }[];
    }>("/employees"),
    a = useAction(),
    [uri, show] = useState("");
  const options = q.data?.roles.map((r) => (
    <option key={r.name} value={r.name}>
      {label(r.name)}
    </option>
  ));
  return (
    <>
      <Notice busy={q.isLoading} error={q.error} />
      {a.notice}
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget,
            data = Object.fromEntries(new FormData(f));
          a.run(async () => {
            show((await api.post("/employees", data)).data.enrollment);
            f.reset();
          });
        }}
      >
        <h2>{t("Add employee", "إضافة موظف")}</h2>
        <div className="gridFields">
          <label>
            {label("login")}
            <input name="login" required />
          </label>
          <label>
            {label("password")}
            <input
              name="password"
              minLength={14}
              type="password"
              required
              autoComplete="new-password"
            />
          </label>
          <label>
            {t("Role", "الدور")}
            <select
              name="role"
              key={q.data?.roles.length}
              defaultValue="Auditor"
            >
              {options}
            </select>
          </label>
        </div>
        <Button disabled={a.busy}>{t("Create account", "إنشاء حساب")}</Button>
      </form>
      {uri && (
        <div className="panel break-all">
          {t(
            "Enroll privately using the authenticator secret",
            "أدخل المفتاح في تطبيق المصادقة بشكل خاص",
          )}{" "}
          <code>{new URL(uri).searchParams.get("secret")}</code>
          <Button onClick={() => show("")}>{t("Dismiss", "إخفاء")}</Button>
        </div>
      )}
      <div className="panel">
        {q.data?.users.map((u) => (
          <form
            className="row"
            key={u.login}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (confirm(t("Update access?", "تعديل الصلاحيات؟")))
                a.run(() =>
                  api.patch("/employees", {
                    login: u.login,
                    role: f.get("role"),
                    enabled: f.has("enabled"),
                  }),
                );
            }}
          >
            <b>{u.login}</b>
            <select aria-label="Role" defaultValue={u.role} name="role">
              {options}
            </select>
            <label>
              <input
                type="checkbox"
                name="enabled"
                defaultChecked={u.enabled}
              />
              {t("Enabled", "مفعل")}
            </label>
            <Button disabled={user.login === u.login || a.busy}>
              {t("Update", "تحديث")}
            </Button>
          </form>
        ))}
      </div>
      {q.data?.roles
        .filter((r) => r.name !== "Super")
        .map((r) => (
          <form
            key={r.name}
            className="row panel"
            onSubmit={(e) => {
              e.preventDefault();
              const grants = new FormData(e.currentTarget).getAll("grant");
              if (confirm(t("Change role permissions?", "تغيير الصلاحيات؟")))
                a.run(() => api.patch("/roles", { role: r.name, grants }));
            }}
          >
            <b>{label(r.name)}</b>
            {["write", "files", "approve", "audit", "reports"].map((g) => (
              <label key={g}>
                <input
                  type="checkbox"
                  name="grant"
                  value={g}
                  defaultChecked={r.grants.includes(g)}
                />
                {label(g)}
              </label>
            ))}
            <Button>{t("Save", "حفظ")}</Button>
          </form>
        ))}
    </>
  );
}
function Config({ user }: { user: User }) {
  const a = useAction();
  return (
    <>
      {a.notice}
      <form
        className="panel row"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          if (confirm(t("Save approval policy?", "حفظ سياسة الموافقة؟")))
            a.run(() =>
              api.patch("/settings", {
                separate: f.has("separate"),
                zone: f.get("zone"),
              }),
            );
        }}
      >
        <label>
          <input
            type="checkbox"
            name="separate"
            defaultChecked={user.settings.separate}
          />
          {t("Require a different approver", "اشتراط موظف آخر للتفعيل")}
        </label>
        <label>
          {t("Time zone", "المنطقة الزمنية")}
          <input name="zone" defaultValue={user.settings.zone} />
        </label>
        <Button>{t("Save", "حفظ")}</Button>
      </form>
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          const name = new FormData(e.currentTarget).get("name");
          a.run(() => api.post("/types", { name }));
        }}
      >
        <p>{user.kinds.map(label).join(" · ")}</p>
        <div className="row">
          <label>
            {t("New type", "نوع جديد")}
            <input name="name" required />
          </label>
          <Button>{t("Add", "إضافة")}</Button>
        </div>
      </form>
    </>
  );
}
export default function Admin() {
  const q = useData<User>("/auth/me"),
    user = q.data,
    nav = useNavigate(),
    client = useQueryClient(),
    a = useAction();
  if (axios.isAxiosError(q.error) && q.error.response?.status === 401)
    return <Login />;
  if (!user) return <Notice busy error={q.error} />;
  const pages = [
    [
      "",
      t("Dashboard", "لوحة التحكم"),
      LayoutDashboard,
      "",
      <Dashboard user={user} />,
    ],
    [
      "new",
      t("Add Certificate", "إضافة شهادة"),
      Plus,
      "write",
      <Registration user={user} />,
    ],
    [
      "records",
      t("All Certificates", "جميع الشهادات"),
      Files,
      "",
      <Records user={user} />,
    ],
    [
      "stamp",
      t("Certificate Stamping Tool", "ختم الشهادات"),
      Stamp,
      "write",
      <Records state="Draft" user={user} />,
    ],
    [
      "bulk",
      t("Bulk Processing", "المعالجة الجماعية"),
      FileStack,
      "",
      <Bulk user={user} />,
    ],
    [
      "presets",
      t("Placement Presets", "إعدادات المواضع"),
      PanelsTopLeft,
      "write",
      <Presets />,
    ],
    [
      "pending",
      t("Pending Activations", "بانتظار التفعيل"),
      ListChecks,
      "approve",
      <Records state="Pending" user={user} />,
    ],
    [
      "reports",
      t("Reports", "التقارير"),
      ChartColumn,
      "reports",
      <Dashboard user={user} reports />,
    ],
    [
      "audit",
      t("Audit Logs", "سجل التدقيق"),
      ScrollText,
      "audit",
      <Audit user={user} />,
    ],
    [
      "accounts",
      t("Users & Permissions", "المستخدمون والصلاحيات"),
      Users,
      "manage",
      <Accounts user={user} />,
    ],
    [
      "settings",
      t("Settings", "الإعدادات"),
      Settings,
      "manage",
      <Config user={user} />,
    ],
  ] as const;
  const visible = pages.filter((p) => !p[3] || user.grants.includes(p[3]));
  return (
    <main className="admin">
      <aside>
        {visible.map(([path, title, Icon]) => (
          <NavLink end key={path} to={"/admin" + (path ? "/" + path : "")}>
            <Icon />
            {title}
          </NavLink>
        ))}
        <Button
          variant="ghost"
          onClick={() =>
            a.run(async () => {
              await api.post("/auth/logout");
              client.clear();
              nav("/");
            })
          }
        >
          <LogOut />
          {user.login}
        </Button>
      </aside>
      <section>
        {a.notice}
        <Routes>
          {visible.map(([path, title, , , element]) => (
            <Route
              key={path}
              path={path || "/"}
              element={
                <>
                  <h1>{title}</h1>
                  {element}
                </>
              }
            />
          ))}
          <Route path="records/:code" element={<Detail user={user} />} />
          <Route path="bulk/:id" element={<Bulk user={user} />} />
          <Route
            path="*"
            element={<Link to="/admin">{t("Dashboard", "لوحة التحكم")}</Link>}
          />
        </Routes>
      </section>
    </main>
  );
}
