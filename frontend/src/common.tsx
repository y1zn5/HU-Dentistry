import axios from "axios";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ComponentProps } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva } from "class-variance-authority";
export const ar = localStorage.lang === "ar";
document.documentElement.lang = ar ? "ar" : "en";
document.documentElement.dir = ar ? "rtl" : "ltr";
export const t = (en: string, arabic: string) => (ar ? arabic : en);
export const labels: Record<string, string> = {
  preset: "إعداد المواضع",
  successor: "الشهادة البديلة",
  write: "تحرير",
  files: "الملفات",
  reports: "التقارير",
  approve: "اعتماد",
  audit: "تدقيق",
  Officer: "موظف شهادات",
  Approver: "مسؤول اعتماد",
  Super: "مدير عام",
  Auditor: "مدقق",
  name: "الاسم بالإنجليزية",
  arabic: "الاسم بالعربية",
  title: "عنوان الشهادة",
  type: "نوع الشهادة",
  issued: "تاريخ الإصدار",
  expires: "تاريخ الانتهاء",
  program: "البرنامج",
  qualification: "المؤهل",
  graduation: "سنة التخرج",
  completion: "سنة الإتمام",
  hours: "الساعات",
  credits: "الساعات المعتمدة",
  institution: "الجامعة",
  faculty: "الكلية",
  student: "الرقم الجامعي",
  reference: "المرجع",
  notes: "ملاحظات",
  code: "رقم الشهادة",
  status: "الحالة",
  batch: "الدفعة",
  Draft: "مسودة",
  Pending: "بانتظار التفعيل",
  Active: "نشطة",
  Expired: "منتهية",
  Replaced: "مستبدلة",
  Revoked: "ملغاة",
  Total: "المجموع",
  "This month": "هذا الشهر",
  Valid: "صالحة",
  "Not Found": "غير موجودة",
  login: "المستخدم",
  password: "كلمة المرور",
  token: "رمز المصادقة",
  state: "الحالة",
  q: "الاسم أو الرقم",
  Training: "تدريب",
  Graduation: "تخرج",
  Attendance: "حضور",
  Workshop: "ورشة عمل",
  Other: "أخرى",
  "Course Completion": "إتمام دورة",
  "Academic Qualification": "مؤهل أكاديمي",
  "Micro-Credential": "شهادة مصغرة",
  "Professional Development": "تطوير مهني",
};
export const label = (k: string) =>
  ar
    ? labels[k] || k
    : (
        {
          q: "Name or ID",
          name: "Full name (English)",
          arabic: "Full name (Arabic)",
          issued: "Issue date",
          expires: "Expiration date",
          code: "Certificate ID",
          student: "Student number",
          token: "Authenticator code",
          graduation: "Graduation year",
          completion: "Completion year",
          Pending: "Pending activation",
        } as Record<string, string>
      )[k] || k.charAt(0).toUpperCase() + k.slice(1);
export const base = "/api/v1";
export const api = axios.create({ baseURL: base, headers: { "X-HU": "1" } });
const errors: Record<string, string> = {
  "Invalid credentials": "بيانات الدخول غير صحيحة",
  "Session expired": "انتهت الجلسة",
  "Too many requests": "طلبات كثيرة. حاول لاحقاً",
  "Requires another approver": "يجب أن يعتمد الشهادة موظف آخر",
  "Invalid placement": "موضع غير صالح",
  "Outside document": "خارج حدود المستند",
  "Overlapping stamps": "الرقم والرمز متداخلان",
  "QR too small": "الرمز صغير جداً",
  "Invalid, encrypted or unsupported document":
    "المستند غير صالح أو مشفر أو غير مدعوم",
  "Unsafe PDF": "ملف غير آمن",
  "One page required": "يجب أن يتكون الملف من صفحة واحدة",
  "Signed PDF — stamping may invalidate the signature":
    "ملف موقع رقمياً. قد يؤدي الختم إلى إبطال التوقيع",
  Forbidden: "لا تملك صلاحية",
  "Request failed": "تعذر تنفيذ الطلب",
  Conflict: "تعارض مع سجل موجود",
};
const describe = (e: unknown) =>
  typeof e === "string"
    ? e
    : axios.isAxiosError(e)
      ? String(
          e.response?.data?.error ||
            t("Service unavailable", "الخدمة غير متاحة"),
        )
      : String(e instanceof Error ? e.message : e);
export function message(e: unknown) {
  const text = describe(e);
  return ar ? errors[text] || text : text;
}
export function useData<T>(path: string, interval?: number) {
  return useQuery<T>({
    queryKey: [path],
    queryFn: async () => (await api.get(path)).data,
    retry: false,
    refetchInterval: interval ?? false,
    enabled: !!path,
  });
}
export function useAction() {
  const client = useQueryClient(),
    [busy, set] = useState(false),
    [error, fail] = useState("");
  async function run(fn: () => Promise<unknown>) {
    if (busy) return;
    set(true);
    fail("");
    try {
      await fn();
      await client.invalidateQueries();
    } catch (e) {
      fail(message(e));
    } finally {
      set(false);
    }
  }
  return { run, busy, error, notice: <Notice busy={busy} error={error} /> };
}
export function Notice({ busy, error }: { busy?: boolean; error?: unknown }) {
  return error ? (
    <p role="alert">{message(error)}</p>
  ) : busy ? (
    <p role="status">{t("Working…", "جارٍ العمل…")}</p>
  ) : null;
}
const variants = cva(
  "inline-flex items-center justify-center gap-2 rounded-md font-semibold transition-colors focus-visible:outline-2 disabled:opacity-50",
  {
    variants: {
      variant: { default: "primary", outline: "secondary", ghost: "ghost" },
    },
    defaultVariants: { variant: "default" },
  },
);
export function Button({
  asChild,
  variant,
  className,
  ...props
}: ComponentProps<"button"> & {
  asChild?: boolean;
  variant?: "default" | "outline" | "ghost";
}) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={variants({ variant, className })} {...props} />;
}
export type User = {
  login: string;
  grants: string[];
  kinds: string[];
  settings: { separate: boolean; zone: string };
};
export function Facts({ data }: { data: Record<string, unknown> }) {
  return (
    <dl>
      {Object.entries(data).map(([k, v]) =>
        v && typeof v === "string" ? (
          <div key={k}>
            <dt>{label(k)}</dt>
            <dd dir="auto">{k === "type" || k === "status" ? label(v) : v}</dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}
