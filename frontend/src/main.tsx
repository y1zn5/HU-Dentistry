import { lazy, Suspense, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  useNavigate,
  useParams,
  useLocation,
} from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Landmark,
  Globe2,
  LockKeyhole,
  Search,
  ArrowRight,
  ShieldCheck,
  QrCode,
  ScanLine,
  FileCheck2,
  CircleAlert,
} from "lucide-react";
import { t, ar, useData, Facts, label, Button, Notice } from "./common";
import { codeSchema } from "../../shared/rules";
import "./style.css";
const Admin = lazy(() => import("./Admin"));
const client = new QueryClient({
  defaultOptions: { queries: { gcTime: 0, retry: false } },
});
function Header() {
  const admin = useLocation().pathname.startsWith("/admin");
  return (
    <header>
      <div className="wrap flex items-center justify-between gap-3">
        <Link to="/" className="brand">
          <Landmark aria-hidden size={37} />
          <div>
            {t("The Hashemite University", "الجامعة الهاشمية")}
            <small>{t("Faculty of Dentistry", "كلية طب الأسنان")}</small>
          </div>
        </Link>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            onClick={() => {
              localStorage.lang = ar ? "en" : "ar";
              location.reload();
            }}
          >
            <Globe2 size={17} />
            {t("العربية", "English")}
          </Button>
          <Button asChild variant="outline">
            <Link to={admin ? "/" : "/admin"}>
              {admin ? <ShieldCheck size={16} /> : <LockKeyhole size={16} />}{" "}
              {admin
                ? t("Verification", "التحقق")
                : t("Staff login", "دخول الموظفين")}
            </Link>
          </Button>
        </div>
      </div>
    </header>
  );
}
function Portal() {
  const nav = useNavigate(),
    { code } = useParams(),
    [error, set] = useState("");
  return (
    <main className="portal">
      <div className="hero">
        <div className="wrap">
          <span className="eyebrow">
            {t("Faculty of Dentistry", "كلية طب الأسنان")}
          </span>
          <h1>{t("Certificate Verification", "التحقق من الشهادات")}</h1>
          <p>
            {t(
              "Check the validity of a certificate issued by the Faculty of Dentistry at The Hashemite University.",
              "تحقق من صلاحية شهادة صادرة عن كلية طب الأسنان في الجامعة الهاشمية.",
            )}
          </p>
        </div>
      </div>
      <div className="wrap content">
        <form
          className="panel verify"
          onSubmit={(e) => {
            e.preventDefault();
            const v = codeSchema.safeParse(
              new FormData(e.currentTarget).get("code"),
            );
            set(
              v.success
                ? ""
                : t(
                    "Enter the complete ID including HU-DENT, the year and the 16-character suffix.",
                    "أدخل رقم الشهادة كاملاً شاملاً السنة والرمز المكون من 16 خانة.",
                  ),
            );
            if (v.success) {
              client.removeQueries({ queryKey: ["/public/verify/" + v.data] });
              nav("/verify/" + v.data);
            }
          }}
        >
          <label htmlFor="code">{label("code")}</label>
          <div className="entry">
            <div className="search">
              <Search size={21} />
              <input
                id="code"
                name="code"
                dir="ltr"
                key={code}
                defaultValue={code}
                placeholder="HU-DENT-YYYY-XXXXXXXXXXXXXXXX"
                autoComplete="off"
                required
                maxLength={60}
              />
            </div>
            <Button>
              {t("Verify Certificate", "تحقق من الشهادة")}
              <ArrowRight size={19} className="rtl:rotate-180" />
            </Button>
          </div>
          {error ? (
            <p role="alert">{error}</p>
          ) : (
            <small>
              {t(
                "Enter the full ID exactly as printed on the certificate.",
                "أدخل رقم الشهادة كاملاً كما يظهر على الشهادة.",
              )}
            </small>
          )}
        </form>
        {code ? (
          <Result code={code} />
        ) : (
          <section className="guide">
            <h2>
              {t("How to verify a certificate", "طريقة التحقق من الشهادة")}
            </h2>
            <div className="steps">
              {(
                [
                  [
                    ScanLine,
                    t("Find the ID", "ابحث عن الرقم"),
                    t(
                      "Locate the certificate ID printed near the QR code on your document.",
                      "ابحث عن رقم الشهادة بجوار رمز الاستجابة السريعة.",
                    ),
                  ],
                  [
                    QrCode,
                    t("Enter or scan", "أدخل الرقم أو امسح الرمز"),
                    t(
                      "Type the ID above or scan the QR code with your phone to open the record directly.",
                      "أدخل الرقم أعلاه أو امسح الرمز باستخدام هاتفك لفتح السجل مباشرة.",
                    ),
                  ],
                  [
                    FileCheck2,
                    t("Compare the details", "قارن التفاصيل"),
                    t(
                      "Match the name, certificate title and dates in the result with the document presented.",
                      "طابق الاسم وعنوان الشهادة والتواريخ مع المستند المقدم.",
                    ),
                  ],
                ] as const
              ).map(([Icon, title, text]) => (
                <article key={String(title)}>
                  <div className="tile">
                    <Icon size={24} />
                  </div>
                  <h3>{String(title)}</h3>
                  <p>{String(text)}</p>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
function Result({ code }: { code: string }) {
  const valid = codeSchema.safeParse(code);
  const q = useData<Record<string, string>>(
    valid.success ? "/public/verify/" + valid.data : "",
  );
  const { status, ...rest } = q.data || { status: "Not Found" };
  const ok = status === "Valid";
  return (
    <section aria-live="polite" className="panel result">
      {q.isLoading || q.error ? (
        <Notice busy={q.isLoading} error={q.error} />
      ) : (
        <>
          <h2 className={ok ? "success" : ""}>
            {ok ? <ShieldCheck /> : <CircleAlert />}
            {ok
              ? t(
                  "Certificate Successfully Verified",
                  "تم التحقق من الشهادة بنجاح",
                )
              : label(status)}
          </h2>
          {ok ? (
            <>
              <p>
                {t(
                  "This certificate has been verified against the official records of the Faculty of Dentistry at The Hashemite University.",
                  "تم التحقق من هذه الشهادة بمطابقتها مع السجلات الرسمية لكلية طب الأسنان في الجامعة الهاشمية.",
                )}
              </p>
              <Facts data={rest} />
              <strong>
                {t(
                  "Please compare the certificate holder's name, certificate title, and relevant dates displayed here with the presented certificate.",
                  "يرجى مقارنة اسم حامل الشهادة وعنوان الشهادة والتواريخ المعروضة هنا بالشهادة المقدمة.",
                )}
              </strong>
              <p>
                {t(
                  "A valid ID alone cannot authenticate every detail on a document.",
                  "الرقم الصحيح وحده لا يثبت صحة كل تفاصيل المستند.",
                )}
              </p>
            </>
          ) : (
            <p>
              {status === "Not Found"
                ? t(
                    "No matching certificate was found. Please check the Certificate ID or contact the issuing faculty.",
                    "لم يتم العثور على شهادة مطابقة. تحقق من الرقم أو تواصل مع الكلية المصدرة.",
                  )
                : t(
                    "This certificate is not currently valid.",
                    "هذه الشهادة غير صالحة حالياً.",
                  )}
            </p>
          )}
        </>
      )}
    </section>
  );
}
function App() {
  return (
    <>
      <Header />
      <Suspense fallback={<Notice busy />}>
        <Routes>
          <Route path="/" element={<Portal />} />
          <Route path="/verify/:code" element={<Portal />} />
          <Route path="/admin/*" element={<Admin />} />
          <Route path="*" element={<Link to="/">HU-Dentistry</Link>} />
        </Routes>
      </Suspense>
      <footer>
        <div className="wrap flex justify-between">
          <span>
            {t(
              "The Hashemite University · Faculty of Dentistry",
              "الجامعة الهاشمية · كلية طب الأسنان",
            )}
          </span>
          <span>HU-Dentistry</span>
        </div>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </QueryClientProvider>,
);
