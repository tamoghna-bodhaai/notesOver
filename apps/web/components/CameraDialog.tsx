"use client";

import { Camera, Loader2, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useImageUrl } from "@/components/AttachmentThumb";

function cameraError(error: unknown) {
  switch (error instanceof DOMException ? error.name : "") {
    case "NotAllowedError": return "Camera access was blocked. Allow it in your browser settings or upload an image.";
    case "NotFoundError": return "No camera was found. Connect a camera or upload an image.";
    case "NotReadableError": return "The camera is unavailable. Close other apps using it or upload an image.";
    default: return "The camera couldn’t start. Try again or upload an image.";
  }
}

export function CameraDialog({ onClose, onAttach, onChooseImage }: {
  onClose: () => void;
  onAttach: (photo: File) => void;
  onChooseImage: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const title = useId();
  const [photo, setPhoto] = useState<File>();
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState("");
  const [captureError, setCaptureError] = useState("");
  const preview = useImageUrl(photo);

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  useEffect(() => {
    const el = video.current;
    if (!el || photo) return;
    let cancelled = false;
    let stream: MediaStream | undefined;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());

    async function start(el: HTMLVideoElement) {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Camera access is unavailable here. You can upload an image instead.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1920 } },
        });
        if (cancelled) {
          stop();
          return;
        }
        el.srcObject = stream;
        await el.play();
      } catch (error) {
        stop();
        if (!cancelled) setError(cameraError(error));
      }
    }

    void start(el);
    return () => {
      cancelled = true;
      stop();
      el.srcObject = null;
    };
  }, [photo]);

  function capture() {
    const source = video.current;
    if (!source?.videoWidth || !source.videoHeight || capturing) return;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 2560 / Math.max(source.videoWidth, source.videoHeight));
    canvas.width = Math.round(source.videoWidth * scale);
    canvas.height = Math.round(source.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setCaptureError("Couldn’t take the photo. Try again or upload an image.");
      return;
    }
    setCaptureError("");
    setCapturing(true);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      setCapturing(false);
      if (blob) setPhoto(new File([blob], `Camera photo ${new Date().toISOString().replace(/[:.]/g, "-")}.jpg`, { type: "image/jpeg" }));
      else setCaptureError("Couldn’t take the photo. Try again or upload an image.");
    }, "image/jpeg", 0.92);
  }

  function finish(action = onClose) {
    dialog.current?.close();
    action();
  }

  const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 py-2 t-small font-medium";
  return (
    <dialog ref={dialog} aria-labelledby={title}
      onCancel={(event) => { event.preventDefault(); finish(); }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-[20px] border border-subtle bg-surface p-4 text-fg elev-2 backdrop:bg-black/60 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id={title} className="text-base font-semibold">{photo ? "Review photo" : "Take a photo"}</h2>
        <button type="button" aria-label="Close camera" onClick={() => finish()}
          className="grid size-10 place-items-center rounded-full text-fg2 hover:bg-raised hover:text-fg">
          <X size={19} aria-hidden />
        </button>
      </div>

      {error ? (
        <p role="alert" className="rounded-xl bg-raised px-4 py-5 t-small text-fg2">{error}</p>
      ) : (
        <div className="relative grid aspect-[4/3] max-h-[55dvh] place-items-center overflow-hidden rounded-xl bg-black">
          {photo ? preview && <img src={preview} alt="Captured photo" className="absolute inset-0 size-full object-contain" /> : (
            <>
              <video ref={video} autoPlay playsInline muted onCanPlay={() => setReady(true)} aria-label="Live camera preview"
                className="absolute inset-0 size-full object-contain" />
              {!ready && <p role="status" className="relative flex items-center gap-2 px-3 t-small text-white"><Loader2 size={16} className="animate-spin" aria-hidden /> Starting camera…</p>}
            </>
          )}
        </div>
      )}
      {captureError && <p role="alert" className="mt-2 t-small text-red">{captureError}</p>}

      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {photo ? (
          <>
            <button type="button" onClick={() => { setReady(false); setPhoto(undefined); }} className={`${button} text-fg2 hover:bg-raised`}>Retake</button>
            <button type="button" onClick={() => finish(() => onAttach(photo))} className={`${button} bg-blue text-on-accent hover:brightness-110`}>Attach photo</button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => finish(onChooseImage)} className={`${button} text-fg2 hover:bg-raised`}>Upload an image</button>
            {!error && (
              <button type="button" onClick={capture} disabled={!ready || capturing}
                className={`${button} bg-blue text-on-accent hover:brightness-110 disabled:bg-raised disabled:text-fg3`}>
                <Camera size={17} aria-hidden /> Capture
              </button>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
