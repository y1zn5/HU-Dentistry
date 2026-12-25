import { useEffect, useRef, useState } from "react";
import {
  Stage,
  Layer,
  Image as Picture,
  Text,
  Rect,
  Line,
  Transformer,
} from "react-konva";
import type Konva from "konva";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import regular from "pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf?url";
import bold from "pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf?url";
import {
  initial,
  boxes,
  compatible,
  warning,
  type Dimensions,
  type Layout,
} from "../../shared/rules";
import {
  api,
  base,
  t,
  Button,
  useAction,
  useData,
  Notice,
  message,
} from "./common";
GlobalWorkerOptions.workerSrc = worker;
export type Preset = {
  reference?: string;
  name: string;
  version: number;
  key: string;
  dimensions: Dimensions;
  placement: Layout;
};
export type RecordData = {
  reference?: string;
  code: string;
  dimensions: Dimensions;
  status: string;
  revision: number;
  placement?: Layout;
  preset?: string;
  batch?: string;
  url: string;
  events: { action: string; created: string }[];
} & Record<string, unknown>;
async function background(url: string, d: Dimensions) {
  if (d.format !== "pdf") {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  }
  const task = getDocument({
    url,
    enableXfa: false,
    disableFontFace: false,
    useSystemFonts: true,
    stopAtErrors: true,
  });
  try {
    const page = await (await task.promise).getPage(1);
    const viewport = page.getViewport({
      scale: Math.min(3, 2600 / Math.max(d.w, d.h)),
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    return canvas;
  } finally {
    await task.destroy();
  }
}
export default function Stamp({
  c,
  edit,
  final = false,
}: {
  c: RecordData;
  edit: boolean;
  final?: boolean;
}) {
  const d = c.dimensions,
    path = "/certificates/" + c.code,
    file = c.reference
      ? base + "/references/" + c.reference + "/"
      : base + path + "/file/";
  const [bg, setBg] = useState<HTMLCanvasElement | HTMLImageElement>(),
    [qr, setQr] = useState<HTMLImageElement>(),
    [err, fail] = useState("");
  const [p, change] = useState(
      c.placement || {
        ...initial,
        qy: Math.max(0, Math.min(initial.qy, 1 - (initial.size * d.w) / d.h)),
      },
    ),
    [preset, choose] = useState(""),
    [zoom, scale] = useState(1),
    [width, measure] = useState(600),
    [snap, setSnap] = useState(true),
    [selected, select] = useState("qr"),
    [preview, show] = useState(!edit),
    [confirmed, confirmMeta] = useState(false);
  const viewer = useRef<HTMLDivElement>(null),
    tr = useRef<Konva.Transformer>(null),
    node = useRef<Konva.Image>(null);
  const presets = useData<Preset[]>(edit ? "/presets" : ""),
    action = useAction();
  useEffect(() => {
    let active = true;
    const obs = new ResizeObserver(([e]) => measure(e.contentRect.width));
    obs.observe(viewer.current!);
    const image = new Image();
    if (edit) image.src = file + "png";
    Promise.all([
      background(file + (final ? "final" : "original"), d),
      ...(edit
        ? [
            image.decode(),
            ...[
              [regular, "Sans"],
              [bold, "Bold"],
            ].map(async ([url, name]) => {
              const face = await new FontFace(
                "HU" + name,
                "url(" + url + ")",
              ).load();
              document.fonts.add(face);
            }),
          ]
        : []),
    ])
      .then(([b]) => {
        if (active) {
          setBg(b);
          setQr(image);
        }
      })
      .catch((e) => fail(message(e)));
    return () => {
      active = false;
      obs.disconnect();
    };
  }, [file, final, edit, d.format, d.w, d.h]);
  useEffect(() => {
    if (tr.current && node.current) tr.current.nodes([node.current]);
  }, [selected, preview, bg]);
  const w = width * zoom,
    h = (w * d.h) / d.w,
    { id, qr: b } = boxes(p, d),
    error = warning(p, d);
  function update(v: Partial<Layout>) {
    const next = { ...p, ...v },
      box = boxes(next, d);
    if ([box.id, box.qr].some((i) => i.w > 1 || i.h > 1)) return;
    const clamp = (n: number, size: number) =>
      Math.min(1 - size, Math.max(0, n));
    change({
      ...next,
      x: clamp(next.x, box.id.w),
      y: clamp(next.y, box.id.h),
      qx: clamp(next.qx, box.qr.w),
      qy: clamp(next.qy, box.qr.h),
    });
    confirmMeta(false);
  }
  function drag(which: string) {
    const rect = which === "qr" ? b : id;
    return {
      draggable: !preview,
      onPointerDown: () => select(which),
      onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => {
        const coord = (n: number, size: number) =>
          Math.min(1 - size, Math.max(0, snap ? Math.round(n * 100) / 100 : n));
        const x = coord(e.target.x() / w, rect.w),
          y = coord(e.target.y() / h, rect.h);
        e.target.position({ x: x * w, y: y * h });
        update(which === "qr" ? { qx: x, qy: y } : { x, y });
      },
    };
  }
  const controls = {
    qx: "QR X",
    qy: "QR Y",
    size: t("QR size", "حجم الرمز"),
    x: "ID X",
    y: "ID Y",
    font: t("Font size", "حجم الخط"),
  };
  return (
    <div className="panel">
      <h2>
        {edit
          ? t("Certificate Stamping Tool", "أداة ختم الشهادة")
          : final
            ? t("Stamped document", "المستند المختوم")
            : t("Original document", "المستند الأصلي")}
      </h2>
      <small dir="ltr">
        {d.format.toUpperCase()} · {d.w.toFixed(1)} × {d.h.toFixed(1)} ·{" "}
        {(d.w / d.h).toFixed(3)} · {d.rotation}° · 1 {t("page", "صفحة")}
      </small>
      <div className="row">
        <Button
          variant="outline"
          onClick={() => scale(Math.max(0.5, zoom - 0.25))}
        >
          −
        </Button>
        {Math.round(zoom * 100)}%
        <Button
          variant="outline"
          onClick={() => scale(Math.min(4, zoom + 0.25))}
        >
          +
        </Button>
        {edit && (
          <>
            <Button variant="outline" onClick={() => show(!preview)}>
              {preview
                ? t("Edit position", "تعديل الموضع")
                : t("Preview", "معاينة")}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                choose("");
                update(initial);
                scale(1);
              }}
            >
              {t("Reset", "إعادة ضبط")}
            </Button>
            <label>
              <input
                type="checkbox"
                checked={snap}
                onChange={() => setSnap(!snap)}
              />
              {t("Snap to 1%", "محاذاة بنسبة ١٪")}
            </label>
          </>
        )}
      </div>
      <div dir="ltr" ref={viewer} className="viewer" tabIndex={0}>
        <Notice error={err} busy={!bg} />
        {bg && (
          <Stage width={w} height={h}>
            <Layer>
              <Picture image={bg} width={w} height={h} listening={false} />
              {edit && (
                <>
                  {!preview &&
                    [0.25, 0.5, 0.75].map((n) => (
                      <Line
                        key={n}
                        points={[w * n, 0, w * n, h]}
                        stroke="#0080a0"
                        opacity={0.5}
                        dash={[4, 5]}
                        listening={false}
                      />
                    ))}
                  {!preview && (
                    <Line
                      points={[0, h / 2, w, h / 2]}
                      stroke="#0080a0"
                      dash={[4, 5]}
                      listening={false}
                    />
                  )}
                  <Rect
                    x={id.x * w}
                    y={id.y * h}
                    width={id.w * w}
                    height={id.h * h}
                    listening={false}
                    fill={p.white ? "white" : undefined}
                    stroke={
                      !preview && selected === "id" ? "#007aad" : undefined
                    }
                  />
                  <Text
                    text={c.code}
                    fontFamily={"HU" + p.family}
                    fill={p.color}
                    fontSize={p.font * w}
                    x={id.x * w}
                    y={id.y * h}
                    width={id.w * w}
                    height={id.h * h}
                    verticalAlign="middle"
                    align={p.align}
                    wrap="none"
                    {...drag("id")}
                  />
                  <Picture
                    ref={node}
                    image={qr}
                    x={b.x * w}
                    y={b.y * h}
                    width={b.w * w}
                    height={b.w * w}
                    {...drag("qr")}
                    onTransformEnd={() => {
                      const n = node.current!;
                      const size = Math.min(
                        0.6,
                        Math.max(0.04, (n.width() * n.scaleX()) / w),
                      );
                      n.scale({ x: 1, y: 1 });
                      update({ size, qx: n.x() / w, qy: n.y() / h });
                    }}
                  />
                  {!preview && selected === "qr" && (
                    <Transformer
                      ref={tr}
                      flipEnabled={false}
                      rotateEnabled={false}
                      enabledAnchors={["bottom-right"]}
                      keepRatio
                      boundBoxFunc={(old, next) =>
                        next.width < 0.04 * w ||
                        next.width > 0.6 * w ||
                        next.x + next.width > w ||
                        next.y + next.height > h
                          ? old
                          : next
                      }
                    />
                  )}
                </>
              )}
            </Layer>
          </Stage>
        )}
      </div>
      {edit && (
        <>
          {!preview && (
            <>
              <div className="row">
                <select
                  aria-label="Preset"
                  value={preset}
                  onChange={(e) => {
                    const v = presets.data?.find(
                      (i) => i.key === e.target.value,
                    );
                    if (!v) return choose("");
                    if (!compatible(d, v.dimensions) || warning(v.placement, d))
                      return alert(
                        t("Incompatible preset", "إعداد غير متوافق"),
                      );
                    if (
                      confirm(
                        t(
                          "Does this match the actual layout?",
                          "هل يتطابق مع التخطيط الفعلي؟",
                        ),
                      )
                    ) {
                      choose(v.key);
                      update(v.placement);
                    }
                  }}
                >
                  <option value="">{t("Manual placement", "موضع يدوي")}</option>
                  {presets.data?.map((v) => (
                    <option key={v.key} value={v.key}>
                      {v.name} v{v.version}
                    </option>
                  ))}
                </select>
                <Button
                  variant="outline"
                  disabled={!!error || action.busy}
                  onClick={() => {
                    const name = prompt(
                      t(
                        "Preset name. Reuse name for a new version.",
                        "اسم الإعداد. استخدم نفس الاسم لإنشاء إصدار جديد.",
                      ),
                    );
                    if (name)
                      action.run(async () =>
                        choose(
                          (
                            await api.post("/presets", {
                              name,
                              code: c.reference ? undefined : c.code,
                              reference: c.reference,
                              placement: p,
                            })
                          ).data.key,
                        ),
                      );
                  }}
                >
                  {t("Save preset", "حفظ الإعداد")}
                </Button>
              </div>
              <div className="gridFields">
                {(Object.keys(controls) as (keyof typeof controls)[]).map(
                  (k) => (
                    <label key={k}>
                      {controls[k]} %
                      <input
                        type="number"
                        step=".1"
                        min="0"
                        max="100"
                        value={Number((p[k] * 100).toFixed(3))}
                        onChange={(e) => update({ [k]: +e.target.value / 100 })}
                      />
                    </label>
                  ),
                )}
                <label>
                  {t("Typeface", "الخط")}
                  <select
                    value={p.family}
                    onChange={(e) =>
                      update({ family: e.target.value as Layout["family"] })
                    }
                  >
                    <option>Sans</option>
                    <option>Bold</option>
                  </select>
                </label>
                <label>
                  {t("Alignment", "المحاذاة")}
                  <select
                    value={p.align}
                    onChange={(e) =>
                      update({ align: e.target.value as Layout["align"] })
                    }
                  >
                    {["left", "center", "right"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {t("Text color", "لون النص")}
                  <input
                    type="color"
                    value={p.color}
                    onChange={(e) => update({ color: e.target.value })}
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={p.white}
                    onChange={() => update({ white: !p.white })}
                  />
                  {t("White ID background", "خلفية بيضاء للرقم")}
                </label>
              </div>
            </>
          )}
          <Notice error={error} />
          {action.notice}
          {preset && (
            <p role="status">
              {t("Selected version", "الإصدار المحدد")} · {preset}
            </p>
          )}
          {!c.reference && preview && (
            <div className="row">
              <label>
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={() => confirmMeta(!confirmed)}
                />
                {t(
                  "I checked the layout and all metadata against the original.",
                  "راجعت المواضع وجميع البيانات مع الأصل.",
                )}
              </label>
              <Button
                disabled={!bg || !!error || !confirmed || action.busy}
                onClick={() =>
                  action.run(() =>
                    api.post(path + "/stamp", {
                      revision: c.revision,
                      confirmed,
                      placement: p,
                      preset: preset || undefined,
                    }),
                  )
                }
              >
                {t("Submit for activation", "إرسال للتفعيل")}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
