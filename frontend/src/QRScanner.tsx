import { useEffect, useRef, useState } from "react";
import { X, ImagePlus } from "lucide-react";
import jsQR from "jsqr";
import { codeSchema } from "../../shared/rules";
import { Button, t } from "./common";

// Scans supply only a certificate ID. Never navigate to an embedded URL.
function certificateId(raw: string) {
  let value = raw.trim();
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      value = url.pathname.match(/^\/verify\/([^/]+)\/?$/i)?.[1] ?? "";
    } catch {
      return null;
    }
  }
  const code = codeSchema.safeParse(value);
  return code.success ? code.data : null;
}

function readFrame(
  source: CanvasImageSource,
  width: number,
  height: number,
  limit: number,
) {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, limit / Math.max(width, height));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(pixels.data, pixels.width, pixels.height, {
    inversionAttempts: "dontInvert",
  })?.data;
}

export default function QRScanner({
  onClose,
  onCode,
}: {
  onClose: () => void;
  onCode: (code: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    video = useRef<HTMLVideoElement>(null);
  const [cameraError, fail] = useState(""),
    [hint, setHint] = useState("");
  const callback = useRef(onCode);
  callback.current = onCode;
  const invalid = t(
    "No certificate code found. Try a closer view.",
    "لم نعثر على رمز شهادة. قرّب الكاميرا من الرمز وحاول مجدداً.",
  );
  useEffect(() => {
    const modal = dialog.current!,
      player = video.current!;
    modal.showModal();
    let disposed = false,
      stream: MediaStream | undefined,
      timer: number | undefined;
    const stop = () => {
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      player.srcObject = null;
    };
    const frame = () => {
      if (disposed) return;
      if (player.readyState >= 2 && player.videoWidth && player.videoHeight) {
        const raw = readFrame(
          player,
          player.videoWidth,
          player.videoHeight,
          900,
        );
        if (raw) {
          const id = certificateId(raw);
          if (id) {
            stop();
            callback.current(id);
            return;
          }
          setHint(invalid);
        }
      }
      timer = window.setTimeout(frame, 200);
    };
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
          },
          audio: false,
        });
        if (disposed) {
          stop();
          return;
        }
        player.srcObject = stream;
        await player.play();
        frame();
      } catch {
        stop();
        if (!disposed)
          fail(
            t(
              "Camera unavailable. Allow camera access or choose a photo.",
              "تعذّر فتح الكاميرا. اسمح للموقع باستخدامها أو اختر صورة للرمز.",
            ),
          );
      }
    }
    void start();
    return () => {
      disposed = true;
      stop();
      modal.close();
    };
  }, [invalid]);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="scanner-heading"
      onCancel={onClose}
      className="scanner"
    >
      <div className="flex items-center justify-between">
        <h2 id="scanner-heading">
          {t("Scan certificate QR", "مسح رمز الشهادة")}
        </h2>
        <Button
          variant="ghost"
          aria-label={t("Close", "إغلاق")}
          onClick={onClose}
        >
          <X size={22} />
        </Button>
      </div>
      <p>
        {t(
          "Point the camera at the QR code. Images stay on this device.",
          "وجّه الكاميرا نحو رمز QR على الشهادة. تبقى الصور على جهازك.",
        )}
      </p>
      {!cameraError && <video ref={video} muted playsInline autoPlay />}
      {cameraError && <p role="alert">{cameraError}</p>}
      {hint && <p role="status">{hint}</p>}
      <label className="scan-file">
        <ImagePlus size={20} />
        {t("Choose QR image", "اختر صورة الرمز")}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              if (file.size > 15 * 1024 * 1024) throw Error();
              const img = await createImageBitmap(file);
              try {
                const code = certificateId(
                  readFrame(img, img.width, img.height, 2000) || "",
                );
                if (!dialog.current?.open) return;
                if (code) callback.current(code);
                else setHint(invalid);
              } finally {
                img.close();
              }
            } catch {
              setHint(
                t(
                  "Choose a JPG, PNG or WebP under 15 MB.",
                  "اختر صورة JPG أو PNG أو WebP بحجم أقل من 15 ميغابايت.",
                ),
              );
            }
          }}
        />
      </label>
    </dialog>
  );
}
